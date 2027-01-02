import prisma from "../../config/prisma.js";
import { SUPPLIER_CATEGORY, takeDomainLock } from "../../lib/locks.js";

// BR18 held-lock helpers: a test holds SUPPLIER_CATEGORY, starts a writer, and checks that the
// writer waits on the advisory lock before it holds any row lock or write.

type Holder = { release: () => Promise<void> };

/** Hold SUPPLIER_CATEGORY exclusive in a test transaction until `release`. */
export async function holdSupplierCategoryLock(): Promise<Holder> {
    let release!: () => void;
    const released = new Promise<void>((resolve) => { release = resolve; });
    let taken!: () => void;
    const lockTaken = new Promise<void>((resolve) => { taken = resolve; });
    const holder = prisma.$transaction(async (tx) => {
        await takeDomainLock(tx, SUPPLIER_CATEGORY);
        taken();
        await released;
    }, { timeout: 30_000 });
    await lockTaken;
    return { release: async () => { release(); await holder; } };
}

/**
 * Backends that wait for SUPPLIER_CATEGORY, with the number of row-level locks each already holds:
 * a transaction id (any write or `FOR UPDATE`) or a row-lock-mode table lock.
 */
export async function supplierCategoryWaiters(): Promise<Array<{ pid: number; row_locks: number }>> {
    return prisma.$queryRaw<Array<{ pid: number; row_locks: number }>>`
        SELECT w.pid, (
            SELECT COUNT(*)::int FROM pg_locks l
            WHERE l.pid = w.pid AND l.granted
              AND (l.locktype = 'transactionid' OR (l.locktype = 'relation' AND l.mode IN ('RowShareLock', 'RowExclusiveLock')))
        ) AS row_locks
        FROM pg_locks w JOIN pg_stat_activity a ON a.pid = w.pid
        WHERE a.datname = current_database() AND w.locktype = 'advisory' AND NOT w.granted
          AND w.classid = 0 AND w.objid = ${SUPPLIER_CATEGORY}::oid AND w.objsubid = 1`;
}

export async function waitUntil(done: () => Promise<boolean>): Promise<void> {
    for (let attempt = 0; attempt < 150; attempt += 1) {
        if (await done()) return;
        await Bun.sleep(20);
    }
    throw new Error("race setup timed out: the writer never waited for SUPPLIER_CATEGORY");
}

/**
 * Run `writer` while SUPPLIER_CATEGORY is held. Asserts through the return value that the writer
 * waited on the lock with no row lock taken, then releases and returns the writer result.
 */
export async function runBehindSupplierCategoryLock<T>(writer: () => Promise<T>): Promise<{ rowLocksWhileWaiting: number; result: T }> {
    const holder = await holdSupplierCategoryLock();
    const settled = writer().then(
        (value) => ({ ok: true as const, value }),
        (error: unknown) => ({ ok: false as const, error }),
    );
    let rowLocksWhileWaiting = -1;
    let barrierError: unknown = null;
    try {
        await waitUntil(async () => {
            const waiters = await supplierCategoryWaiters();
            if (waiters.length === 0) return false;
            rowLocksWhileWaiting = Math.max(...waiters.map((row) => row.row_locks));
            return true;
        });
    } catch (error) {
        barrierError = error;
    }
    // CODE branch w5 F1 (T06, T07): release the holder and await the writer before the barrier error leaves, so the
    // writer cannot outlive the test and race the cleanup.
    await holder.release();
    const outcome = await settled;
    if (barrierError !== null) throw barrierError;
    if (!outcome.ok) throw outcome.error;
    return { rowLocksWhileWaiting, result: outcome.value };
}

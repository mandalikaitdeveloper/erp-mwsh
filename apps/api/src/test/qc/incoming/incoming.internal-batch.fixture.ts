import type { Prisma } from "@prisma/client";
import prisma from "../../../config/prisma.js";
import { holdLock } from "../../fixtures/race.js";

// Held-lock races of the internal batch number (backend-testing → integrity.md, Pattern B; L036, L042, L153). Used by the receive
// tests of "Tidak ada batch" (incoming.internal-batch) and of "Tidak ada nomor SJ" (incoming.internal-sj.receive).

/**
 * Sessions that wait now on the number lock of flow.md step 2 (`advisory`), or on the transaction of another writer, as a write at
 * the unique index of I18 does (`transactionid`).
 */
export async function waitersOn(event: "advisory" | "transactionid"): Promise<number> {
    const [row] = await prisma.$queryRaw<Array<{ waiting: number }>>`
        SELECT COUNT(*)::int AS waiting FROM pg_stat_activity
        WHERE datname = current_database() AND wait_event_type = 'Lock' AND wait_event = ${event}`;
    return row?.waiting ?? 0;
}

/** The number lock of flow.md step 2, taken by a test transaction. */
export const takeNumberLock = async (tx: Prisma.TransactionClient, number: string): Promise<void> => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`qc-internal-batch:${number}`}))`;
};

/**
 * Starts the calls while a test transaction holds a lock, waits until `ready`, then releases the lock. The release and the settle
 * of every call run in `finally`, so a setup timeout never leaves a call running into the fixture cleanup (T06).
 */
export async function settleUnderHeldLock(
    take: (tx: Prisma.TransactionClient) => Promise<void>, start: () => Array<Promise<unknown>>, ready: () => Promise<void>,
): Promise<Array<PromiseSettledResult<unknown>>> {
    const holder = await holdLock(take);
    let settled: Promise<Array<PromiseSettledResult<unknown>>> = Promise.resolve([]);
    try {
        settled = Promise.allSettled(start());
        await ready();
    } finally {
        // A failed holder commit rejects release(); the nested finally still settles every call and keeps the release error.
        try {
            await holder.release();
        } finally {
            await settled;
        }
    }
    return settled;
}

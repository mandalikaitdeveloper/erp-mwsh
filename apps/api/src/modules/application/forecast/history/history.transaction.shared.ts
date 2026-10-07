import { Prisma } from "@prisma/client";
import type { ForecastArchiveScopeDTO } from "@erp/shared/forecast/history/history.schema";
import { ConflictError } from "../../../../lib/errors.js";
import type { ForecastHistoryDb } from "./history.db.shared.js";

/**
 * A scope/anchor period that shares one serialization gate. Keys are always
 * deduplicated and sorted before any gate is acquired so concurrent finalize
 * and mutation paths take locks in one global order and cannot deadlock.
 */
export type HistoryPeriodKey = {
    scope: ForecastArchiveScopeDTO;
    year: number;
    month: number;
};

const MAX_ATTEMPTS = 3;

const keyId = (key: HistoryPeriodKey): string => `${key.scope}|${key.year}|${key.month}`;

/** Deduplicate and sort keys by scope/year/month. */
export const sortHistoryKeys = (keys: HistoryPeriodKey[]): HistoryPeriodKey[] => {
    const seen = new Set<string>();
    const unique: HistoryPeriodKey[] = [];
    for (const key of keys) {
        const id = keyId(key);
        if (seen.has(id)) continue;
        seen.add(id);
        unique.push(key);
    }
    return unique.sort((left, right) =>
        left.scope < right.scope
            ? -1
            : left.scope > right.scope
              ? 1
              : left.year - right.year || left.month - right.month,
    );
};

const isSerializationFailure = (err: unknown): boolean => {
    if (typeof err !== "object" || err === null) return false;
    const code = "code" in err ? (err as { code: unknown }).code : undefined;
    if (code === "P2034") return true;
    // Prisma 7 + @prisma/adapter-pg reports a Postgres 40001 serialization
    // failure from a connection-level write as a driver adapter error. Treat
    // that SQLSTATE as the same retryable condition.
    const message = err instanceof Error ? err.message : "";
    return message.includes("could not serialize access") || message.includes("40001");
};

/**
 * Acquire the persistent period gate for each key. The write-based bump is the
 * actual serialization primitive: a transaction that waits on the gate gets a
 * P2034 serialization failure and must retry with a fresh snapshot, so it can
 * never publish against a stale read.
 */
export const acquireHistoryGates = async (
    tx: Prisma.TransactionClient,
    keys: HistoryPeriodKey[],
): Promise<void> => {
    const sorted = sortHistoryKeys(keys);
    if (sorted.length === 0) return;
    // ORDER BY fixes acquisition order; one statement avoids a query per period.
    await tx.$executeRaw(Prisma.sql`
        INSERT INTO forecast_period_gates (scope, year, month, revision)
        SELECT scope, year, month, 1 FROM (VALUES ${Prisma.join(sorted.map(key =>
            Prisma.sql`(${key.scope}::varchar, ${key.year}::smallint, ${key.month}::smallint)`
        ))}) AS requested(scope, year, month)
        ORDER BY scope, year, month
        ON CONFLICT (scope, year, month) DO UPDATE
        SET revision = forecast_period_gates.revision + 1
    `);
};

/**
 * Reject a write when any matching complete or legacy archive header already
 * exists for the supplied keys. Callers invoke this inside the gated
 * transaction before publishing a new archive.
 */
export const assertHistoryWritable = async (
    tx: Prisma.TransactionClient,
    keys: HistoryPeriodKey[],
): Promise<void> => {
    if (keys.length === 0) return;
    const existing = await tx.forecastArchive.findFirst({
        where: {
            OR: keys.map((key) => ({ scope: key.scope, year: key.year, month: key.month })),
        },
        select: { id: true },
    });
    if (existing) {
        throw new ConflictError("Periode sudah difinalisasi", "FORECAST_PERIOD_FINALIZED");
    }
};

/**
 * Acquire the sorted period gates, then reject when any matching archive
 * header already exists. Call this at the very start of an existing mutation
 * transaction — before its row locks — so a finalized anchor cannot receive a
 * late write even when the entity had no engine row.
 */
export const guardHistoryPeriods = async (
    tx: Prisma.TransactionClient,
    keys: HistoryPeriodKey[],
): Promise<void> => {
    await acquireHistoryGates(tx, keys);
    await assertHistoryWritable(tx, keys);
};

/**
 * Run `work` inside one Serializable transaction after acquiring the sorted
 * period gates. Retries the entire callback (including source reads) on a
 * Prisma P2034 serialization failure, up to three attempts. Non-serialization
 * errors propagate unchanged. External side effects such as activity logs must
 * stay outside `work`.
 */
export const withHistoryTransaction = async <T>(
    db: Pick<ForecastHistoryDb, "$transaction">,
    keys: HistoryPeriodKey[],
    work: (tx: Prisma.TransactionClient) => Promise<T>,
): Promise<T> => {
    let attempt = 0;
    for (;;) {
        attempt += 1;
        try {
            return await db.$transaction(
                async (tx) => {
                    await acquireHistoryGates(tx, keys);
                    return work(tx);
                },
                {
                    isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
                    maxWait: 15_000,
                    timeout: 120_000,
                },
            );
        } catch (err) {
            if (isSerializationFailure(err)) {
                if (attempt < MAX_ATTEMPTS) continue;
                throw new ConflictError(
                    "Data berubah bersamaan, silakan ulangi",
                    "FORECAST_CAPTURE_CONFLICT",
                );
            }
            throw err;
        }
    }
};

/**
 * Run persistence locks the entire requested window, then skips immutable
 * anchors without shifting model/percentage projections. Unlike a manual
 * mutation, a mixed run may still publish its remaining writable months.
 */
export const writableHistoryRunPeriods = async (
    tx: Prisma.TransactionClient,
    keys: HistoryPeriodKey[],
): Promise<Set<string>> => {
    const sorted = sortHistoryKeys(keys);
    await acquireHistoryGates(tx, sorted);
    const archived = await tx.forecastArchive.findMany({
        where: { OR: sorted.map(key => ({ scope: key.scope, year: key.year, month: key.month })) },
        select: { scope: true, year: true, month: true },
    });
    const archivedKeys = new Set(archived.map(key => `${key.scope}|${key.year}|${key.month}`));
    const writable = new Set(sorted.filter(key => !archivedKeys.has(keyId(key))).map(keyId));
    if (writable.size === 0) throw new ConflictError("Periode sudah difinalisasi", "FORECAST_PERIOD_FINALIZED");
    return writable;
};

import { Prisma, type PrismaClient } from "@prisma/client";
import type { ForecastRmReadDb } from "./rm-forecast.db.shared.js";

/** Keep mode, projection, stock, overrides and pagination in one bounded snapshot. */
export function withRmPlanningSnapshot<T>(
    db: Pick<PrismaClient, "$transaction">,
    read: (snapshot: ForecastRmReadDb) => Promise<T>,
    timeout = 30_000,
): Promise<T> {
    return db.$transaction(read, {
        isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead,
        maxWait: 5_000,
        timeout,
    });
}

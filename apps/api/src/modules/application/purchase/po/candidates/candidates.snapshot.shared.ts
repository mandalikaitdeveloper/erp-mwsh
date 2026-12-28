import { Prisma, type PrismaClient } from "@prisma/client";

/**
 * One read-only `RepeatableRead` transaction for a read of Kandidat WO that needs more than one statement (L1-R1-F4, F5).
 * Every statement of `read` sees the same snapshot, so a writer that commits between two statements never shows a state
 * that never existed (a status with the allocations of a later commit, an approver without the boxes of the same unit).
 * The be-basis reader `computeRecommendationStatesSnapshot` does the same for the unit stages; a read that needs stages
 * and more passes this transaction to `computeRecommendationStates`. A caller that holds the unit locks does not use it.
 * The interactive time limit is 30 seconds: the totals read of a new-flow unit has no row cap (A19).
 */
export const readInSnapshot = <T>(
    db: Pick<PrismaClient, "$transaction">,
    read: (tx: Prisma.TransactionClient) => Promise<T>,
): Promise<T> =>
    db.$transaction(async (tx) => {
        await tx.$executeRaw`SET TRANSACTION READ ONLY`;
        return read(tx);
    }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead, maxWait: 10_000, timeout: 30_000 });

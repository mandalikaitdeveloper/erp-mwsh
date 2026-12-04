import type { Prisma } from "@prisma/client";
import prisma from "../../../../../config/prisma.js";

// The markers of a recipe import (F1): one row per FG group that a chunk wrote. A retry skips a marked group.
// A successful job deletes its markers. The daily item retention job purges the markers that are older than 7 days,
// for example the markers of an import that failed and was never retried.

type Tx = Prisma.TransactionClient;

export const MARKER_RETENTION_DAYS = 7;
const DAY_MS = 86_400_000;

/** The FG items of this import that an earlier run already wrote. Read under the lock, in the chunk transaction. */
export const markedGroupIds = async (tx: Tx, importId: string, fgIds: string[]): Promise<Set<string>> => {
    const rows = await tx.productionRecipeImportGroup.findMany({
        where: { import_id: importId, fg_item_id: { in: fgIds } },
        select: { fg_item_id: true },
    });
    return new Set(rows.map((row) => row.fg_item_id));
};

/** Deletes the markers of a finished import. The caller logs a failure; the daily purge removes what is left. */
export const deleteImportMarkers = async (importId: string): Promise<void> => {
    await prisma.productionRecipeImportGroup.deleteMany({ where: { import_id: importId } });
};

/** Deletes the markers older than the retention period. Returns the number of rows deleted. */
export const purgeImportMarkers = async (now: Date): Promise<number> => {
    const cutoff = new Date(now.getTime() - MARKER_RETENTION_DAYS * DAY_MS);
    const { count } = await prisma.productionRecipeImportGroup.deleteMany({ where: { created_at: { lt: cutoff } } });
    return count;
};

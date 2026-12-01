import type { Prisma } from "@prisma/client";
import { NotFoundError } from "../../../../../lib/errors.js";
import { fetchBomEligibleRmIds } from "./rm-usage.shared.js";

/**
 * BR11, BE-SEC-04: while FG Forecast is active, an Others RM outside every BOM-eligible recipe is not in
 * Forecast RM. Returns the ids of those RM among `rms`. Regular RM and inactive mode give an empty set. A missing
 * settings row counts as active, as in the detail read.
 *
 * D14: needs the transaction client of the write. The mode is read `FOR SHARE`, so a settings save that turns
 * FG Forecast active waits for the running write, and a write that waits on a save sees the new mode.
 * Lock order: call this after any advisory or row lock the caller takes first (the RM row of planning and Work
 * Order writes). A settings save locks only the settings row, so this shared lock cannot close a cycle.
 */
export const findExcludedOthersRmIds = async (
    tx: Prisma.TransactionClient,
    rms: ReadonlyArray<{ id: string; is_others: boolean }>,
): Promise<Set<string>> => {
    const others = rms.filter((rm) => rm.is_others);
    if (others.length === 0) return new Set();
    const settings = await tx.$queryRaw<Array<{ fg_forecast_active: boolean }>>`
        SELECT fg_forecast_active FROM forecast_settings WHERE id = 1 FOR SHARE
    `;
    if (!(settings[0]?.fg_forecast_active ?? true)) return new Set();
    const eligible = await fetchBomEligibleRmIds(tx, others.map((rm) => rm.id));
    return new Set(others.filter((rm) => !eligible.has(rm.id)).map((rm) => rm.id));
};

/** The detail read answers 404 for an excluded Others RM, and so does every RM-slug write. */
export const assertRmWritable = async (
    tx: Prisma.TransactionClient,
    rms: ReadonlyArray<{ id: string; is_others: boolean }>,
): Promise<void> => {
    if ((await findExcludedOthersRmIds(tx, rms)).size > 0) {
        throw new NotFoundError("RM tidak ditemukan / tidak eligible forecast");
    }
};

/** Same check for a writer that holds only the RM id. An unknown id passes: the writer owns that error. */
export const assertRmIdWritable = async (tx: Prisma.TransactionClient, rmId: string): Promise<void> => {
    const rm = await tx.rawMaterial.findUnique({ where: { id: rmId }, select: { id: true, is_others: true } });
    if (rm) await assertRmWritable(tx, [rm]);
};

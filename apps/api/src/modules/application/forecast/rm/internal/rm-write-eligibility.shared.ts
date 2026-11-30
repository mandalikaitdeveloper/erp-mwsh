import type { PrismaClient } from "@prisma/client";
import { NotFoundError } from "../../../../../lib/errors.js";
import { fetchBomEligibleRmIds } from "./rm-usage.shared.js";

export type RmWriteEligibilityDb = Pick<PrismaClient, "forecastSetting" | "fGRecipeItem">;

/**
 * BR11, BE-SEC-04: while FG Forecast is active, an Others RM outside every BOM-eligible recipe is not in
 * Forecast RM. Returns the ids of those RM among `rms`. Regular RM and inactive mode give an empty set. A missing
 * settings row counts as active, as in the detail read.
 */
export const findExcludedOthersRmIds = async (
    db: RmWriteEligibilityDb,
    rms: ReadonlyArray<{ id: string; is_others: boolean }>,
): Promise<Set<string>> => {
    const others = rms.filter((rm) => rm.is_others);
    if (others.length === 0) return new Set();
    const setting = await db.forecastSetting.findUnique({ where: { id: 1 } });
    if (!(setting?.fg_forecast_active ?? true)) return new Set();
    const eligible = await fetchBomEligibleRmIds(db, others.map((rm) => rm.id));
    return new Set(others.filter((rm) => !eligible.has(rm.id)).map((rm) => rm.id));
};

/** The detail read answers 404 for an excluded Others RM, and so does every RM-slug write. */
export const assertRmWritable = async (
    db: RmWriteEligibilityDb,
    rms: ReadonlyArray<{ id: string; is_others: boolean }>,
): Promise<void> => {
    if ((await findExcludedOthersRmIds(db, rms)).size > 0) {
        throw new NotFoundError("RM tidak ditemukan / tidak eligible forecast");
    }
};

/** Same check for a writer that holds only the RM id. An unknown id passes: the writer owns that error. */
export const assertRmIdWritable = async (
    db: RmWriteEligibilityDb & Pick<PrismaClient, "rawMaterial">,
    rmId: string,
): Promise<void> => {
    const rm = await db.rawMaterial.findUnique({ where: { id: rmId }, select: { id: true, is_others: true } });
    if (rm) await assertRmWritable(db, [rm]);
};

import type { PrismaClient } from "@prisma/client";
import { NotFoundError } from "../../../../../lib/errors.js";
import { fetchBomEligibleRmIds } from "./rm-usage.shared.js";

export type RmWriteEligibilityDb = Pick<PrismaClient, "forecastSetting" | "fGRecipeItem">;

/**
 * BR11, BE-SEC-04: while FG Forecast is active, an Others RM outside every BOM-eligible recipe is not in
 * Forecast RM. The detail read answers 404 for it, and so does every RM-slug write. Regular RM and inactive
 * mode pass. A missing settings row counts as active, as in the detail read.
 */
export const assertRmWritable = async (
    db: RmWriteEligibilityDb,
    rms: ReadonlyArray<{ id: string; is_others: boolean }>,
): Promise<void> => {
    const others = rms.filter((rm) => rm.is_others);
    if (others.length === 0) return;
    const setting = await db.forecastSetting.findUnique({ where: { id: 1 } });
    if (!(setting?.fg_forecast_active ?? true)) return;
    const eligible = await fetchBomEligibleRmIds(db, others.map((rm) => rm.id));
    if (others.some((rm) => !eligible.has(rm.id))) {
        throw new NotFoundError("RM tidak ditemukan / tidak eligible forecast");
    }
};

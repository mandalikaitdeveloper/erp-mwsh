import prisma from "../../../../../config/prisma.js";
import { ConflictError } from "../../../../../lib/errors.js";
import { isPrismaUniqueError } from "../../../../../lib/prisma-errors.js";
import type { RmPlanningGroupDTO } from "@erp/shared/forecast/rm/rm-planning.schema";
import {
    ResponseRmRecommendationSettingSchema,
    type RequestRmRecommendationSettingDTO,
    type ResponseRmRecommendationSettingDTO,
} from "./recommendation-settings.schema.js";
import { RM_RECOMMENDATION_GROUPS } from "../internal/rm-recommendation-settings.shared.js";

/**
 * Every planning group always has a row; missing ones are created with the
 * defaults without touching existing rows (so reads never move `updated_at`).
 * Enum order = declaration order (FFO, FP_IMPORT, FP_LOCAL, TESTER).
 */
export const list = async (): Promise<ResponseRmRecommendationSettingDTO[]> => {
    await prisma.rmRecommendationSetting.createMany({
        data: RM_RECOMMENDATION_GROUPS.map((group) => ({ group })),
        skipDuplicates: true,
    });
    const rows = await prisma.rmRecommendationSetting.findMany({ orderBy: { group: "asc" } });
    return rows.map((row) => ResponseRmRecommendationSettingSchema.parse(row));
};

export const update = async (
    group: RmPlanningGroupDTO,
    data: RequestRmRecommendationSettingDTO,
    actorEmail: string,
): Promise<ResponseRmRecommendationSettingDTO> => {
    const values = { need_horizon: data.need_horizon, open_po_months: data.open_po_months, updated_by: actorEmail };
    try {
        const row = await prisma.rmRecommendationSetting.upsert({
            where: { group },
            create: { group, ...values },
            update: values,
        });
        return ResponseRmRecommendationSettingSchema.parse(row);
    } catch (error) {
        // Only reachable when two first writes for a not-yet-seeded group race
        // on the primary key; the loser retries from the UI.
        if (isPrismaUniqueError(error)) throw new ConflictError("Pengaturan horizon sedang disimpan oleh user lain, coba lagi.");
        throw error;
    }
};

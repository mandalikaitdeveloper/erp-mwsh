import type { PrismaClient } from "@prisma/client";
import type { QueryForecastRmDTO } from "@erp/shared/forecast/rm/rm-forecast.schema";
import { RmPlanningGroupSchema, type RmPlanningGroupDTO } from "@erp/shared/forecast/rm/rm-planning.schema";

export type RmRecommendationSettingDb = Pick<PrismaClient, "rmRecommendationSetting">;

export const RM_RECOMMENDATION_GROUPS: readonly RmPlanningGroupDTO[] = RmPlanningGroupSchema.options;
export const DEFAULT_RECOMMENDATION_NEED_HORIZON = 4;
export const DEFAULT_RECOMMENDATION_OPEN_PO_MONTHS = 3;

/**
 * Recommendation views (group set) always use the horizons stored for that
 * group, so every viewer, export and print sees the same periods. Master RM
 * and Others (no group) keep the request's own horizon.
 */
export const applyRecommendationSettings = async (
    db: RmRecommendationSettingDb,
    query: QueryForecastRmDTO,
): Promise<QueryForecastRmDTO> => {
    if (!query.group) return query;
    const setting = await db.rmRecommendationSetting.findUnique({ where: { group: query.group } });
    return {
        ...query,
        horizon: setting?.need_horizon ?? DEFAULT_RECOMMENDATION_NEED_HORIZON,
        po_months: setting?.open_po_months ?? DEFAULT_RECOMMENDATION_OPEN_PO_MONTHS,
    };
};

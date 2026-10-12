import { apiFetch } from "@/lib/api";
import type { RmPlanningGroupDTO } from "@erp/shared/forecast/rm/rm-planning.schema";
import {
    ResponseRmRecommendationSettingSchema,
    type RequestRmRecommendationSettingDTO,
    type ResponseRmRecommendationSettingDTO,
} from "@erp/shared/forecast/rm/recommendation-settings.schema";

const BASE = "/forecast/rm/settings";

/** Shared horizon filters of the Recommendation page, one row per planning group. */
export const list = (): Promise<ResponseRmRecommendationSettingDTO[]> =>
    apiFetch<unknown>(BASE).then((response) => ResponseRmRecommendationSettingSchema.array().parse(response));

export const update = (
    group: RmPlanningGroupDTO,
    body: RequestRmRecommendationSettingDTO,
): Promise<ResponseRmRecommendationSettingDTO> =>
    apiFetch<unknown>(`${BASE}/${encodeURIComponent(group)}`, { method: "PUT", json: body })
        .then((response) => ResponseRmRecommendationSettingSchema.parse(response));

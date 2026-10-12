import type { Context } from "hono";
import { sendSuccess } from "../../../../../lib/api.response.js";
import { logActivity } from "../../../../../lib/activity-logger.js";
import { getValidated } from "../../../../../lib/validator.js";
import type { RequestUser } from "../../../../../types/index.js";
import type {
    ParamRmRecommendationSettingDTO,
    RequestRmRecommendationSettingDTO,
} from "./recommendation-settings.schema.js";
import * as recommendationSettingsService from "./recommendation-settings.service.js";

export const listHandler = async (c: Context) =>
    sendSuccess(c, await recommendationSettingsService.list(), 200);

export const updateHandler = async (c: Context) => {
    const { group } = getValidated<ParamRmRecommendationSettingDTO>(c, "param");
    const body = getValidated<RequestRmRecommendationSettingDTO>(c, "json");
    const actorEmail = (c.get("user") as RequestUser).email;
    const result = await recommendationSettingsService.update(group, body, actorEmail);
    await logActivity(c, "UPDATE", `Forecast RM horizon settings ${group}: need ${body.need_horizon} bulan, open PO ${body.open_po_months} bulan`);
    return sendSuccess(c, result, 200);
};

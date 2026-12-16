import type { Context } from "hono";
import type { ParamProdevProjectionDTO } from "@erp/shared/prodev/projection.schema";
import { logActivity } from "../../../../lib/activity-logger.js";
import { sendSuccess } from "../../../../lib/api.response.js";
import { getValidated } from "../../../../lib/validator.js";
import type { RequestUser } from "../../../../types/index.js";
import type { QueryProdevRecommendationDTO, RequestProdevCorrectionsDTO } from "./recommendation.schema.js";
import * as recommendationService from "./recommendation.service.js";

type ProdevContext = Context<{ Variables: { user: RequestUser } }>;

export const listHandler = async (c: ProdevContext) => {
    const { id } = getValidated<ParamProdevProjectionDTO>(c, "param");
    const query = getValidated<QueryProdevRecommendationDTO>(c, "query");
    return sendSuccess(c, await recommendationService.list(id, query), 200);
};

export const correctionsHandler = async (c: ProdevContext) => {
    const { id } = getValidated<ParamProdevProjectionDTO>(c, "param");
    const body = getValidated<RequestProdevCorrectionsDTO>(c, "json");
    const result = await recommendationService.setCorrections(id, body, c.get("user").email);
    await logActivity(c, "UPDATE", `Set Prodev recommendation corrections of Projection ${id}: ${result.items.length} items`);
    return sendSuccess(c, result, 200);
};

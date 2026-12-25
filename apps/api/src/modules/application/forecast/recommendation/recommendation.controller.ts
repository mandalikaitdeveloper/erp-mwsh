import type { Context, MiddlewareHandler } from "hono";
import { sendSuccess } from "../../../../lib/api.response.js";
import { getValidated } from "../../../../lib/validator.js";
import type { RequestUser } from "../../../../types/index.js";
import type { QueryRecommendationUnitDTO, QueryRecommendationUnitsDTO } from "./recommendation.schema.js";
import * as recommendationService from "./recommendation.service.js";

/**
 * The 503 guard of every route of this folder (BR20, A20, N9): 503 RECOMMENDATION_NOT_RELEASED until the legacy backfill
 * stores `approval_released_at`. The route puts it after the permission check and before `validate(...)`.
 */
export const requireReleased: MiddlewareHandler = async (_c, next) => {
    await recommendationService.assertReleased();
    await next();
};

export const unitHandler = async (c: Context) => {
    const query = getValidated<QueryRecommendationUnitDTO>(c, "query");
    return sendSuccess(c, await recommendationService.getUnit(c.get("user") as RequestUser, query), 200);
};

export const unitsHandler = async (c: Context) => {
    const query = getValidated<QueryRecommendationUnitsDTO>(c, "query");
    return sendSuccess(c, await recommendationService.listUnits(query), 200);
};

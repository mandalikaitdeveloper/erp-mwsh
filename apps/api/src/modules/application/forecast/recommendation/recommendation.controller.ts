import type { Context, MiddlewareHandler } from "hono";
import { logActivity } from "../../../../lib/activity-logger.js";
import { sendSuccess } from "../../../../lib/api.response.js";
import { getValidated } from "../../../../lib/validator.js";
import type { RequestUser } from "../../../../types/index.js";
import type {
    QueryRecommendationDraftPosDTO,
    QueryRecommendationHistoryDTO,
    QueryRecommendationUnitDTO,
    QueryRecommendationUnitsDTO,
    RequestRecommendationSubmitDTO,
    RequestRecommendationWorkOrderPriorityDTO,
} from "./recommendation.schema.js";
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

export const draftPosHandler = async (c: Context) => {
    const query = getValidated<QueryRecommendationDraftPosDTO>(c, "query");
    return sendSuccess(c, await recommendationService.listUnitDraftPos(c.get("user") as RequestUser, query), 200);
};

export const historyHandler = async (c: Context) => {
    const query = getValidated<QueryRecommendationHistoryDTO>(c, "query");
    return sendSuccess(c, await recommendationService.getUnitHistory(c.get("user") as RequestUser, query), 200);
};

/** PATCH work-orders/priority (BR3, AC32): the activity log row names the actor, the Priority, the count, and the unit. */
export const priorityHandler = async (c: Context) => {
    const body = getValidated<RequestRecommendationWorkOrderPriorityDTO>(c, "json");
    const result = await recommendationService.setWorkOrderPriority(c.get("user") as RequestUser, body);
    const { kind, key, month, year } = body.unit;
    await logActivity(c, "UPDATE", `Set Work Order Priority to ${body.priority}: ${result.updated_count} Work Order of unit ${kind} ${key} ${month}/${year}`);
    return sendSuccess(c, result, 200);
};

/**
 * POST submit (BR6, BR25, AC32): the first success answers 201 and writes one activity log row with the actor, the unit, and the
 * sign-off id. A replay of the same key answers 200 with the stored first result and writes no log row (N10).
 */
export const submitHandler = async (c: Context) => {
    const body = getValidated<RequestRecommendationSubmitDTO>(c, "json");
    const { result, replayed } = await recommendationService.submitUnit(c.get("user") as RequestUser, body);
    if (!replayed) {
        const { kind, key, month, year } = body.unit;
        await logActivity(c, "CREATE", `Submit Recommendation unit ${kind} ${key} ${month}/${year}: sign-off ${result.maker_sign_off_id}`);
    }
    return sendSuccess(c, { ...result, replayed }, replayed ? 200 : 201);
};

export const unitsHandler = async (c: Context) => {
    const query = getValidated<QueryRecommendationUnitsDTO>(c, "query");
    return sendSuccess(c, await recommendationService.listUnits(query), 200);
};

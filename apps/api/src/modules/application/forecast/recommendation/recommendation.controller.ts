import type { Context, MiddlewareHandler } from "hono";
import { logActivities, logActivity } from "../../../../lib/activity-logger.js";
import { sendSuccess } from "../../../../lib/api.response.js";
import { getValidated } from "../../../../lib/validator.js";
import type { RequestUser } from "../../../../types/index.js";
import type {
    QueryRecommendationDraftPosDTO,
    QueryRecommendationHistoryDTO,
    QueryRecommendationPurchaseEstimateDTO,
    QueryRecommendationPurchaseTotalsDTO,
    QueryRecommendationUnitDTO,
    QueryRecommendationUnitsDTO,
    RequestRecommendationConfirmEmptyDTO,
    RequestRecommendationRejectDTO,
    RequestRecommendationReviseDTO,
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

export const purchaseTotalsHandler = async (c: Context) => {
    const query = getValidated<QueryRecommendationPurchaseTotalsDTO>(c, "query");
    return sendSuccess(c, await recommendationService.listUnitPurchaseTotals(c.get("user") as RequestUser, query), 200);
};

// A read: the key scope is every unit (AB4), so the service takes no actor and the handler writes no activity log row.
export const purchaseEstimateHandler = async (c: Context) => {
    const query = getValidated<QueryRecommendationPurchaseEstimateDTO>(c, "query");
    return sendSuccess(c, await recommendationService.getUnitPurchaseEstimate(query), 200);
};

export const historyHandler =async (c: Context) => {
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

/**
 * POST revise (BR16, BR25, AC35): the first success answers 200 and writes one activity log row with the actor and the unit. A
 * replay answers 200 with the stored first result and writes no row (N10). Under act-as the logger records the real actor and the
 * account acted as; the revise is not a signature (BR19).
 */
export const reviseHandler = async (c: Context) => {
    const body = getValidated<RequestRecommendationReviseDTO>(c, "json");
    const { result, replayed } = await recommendationService.reviseUnit(c.get("user") as RequestUser, body);
    if (!replayed) {
        const { kind, key, month, year } = body.unit;
        await logActivity(c, "UPDATE", `Revise Recommendation unit ${kind} ${key} ${month}/${year}: sign-off ${body.approver_sign_off_id}, ${result.reset_work_order_count} Work Order set to DRAFT`);
    }
    return sendSuccess(c, { ...result, replayed }, 200);
};

const unitText =({ kind, key, month, year }: { kind: string; key: string; month: number; year: number }): string => `${kind} ${key} ${month}/${year}`;

/**
 * POST reject (BR13, BR25, AC32): the first success answers 200 and writes one activity log row per rejected unit, in one call,
 * with the unit, the sign-off id, and the reason (the logger cuts the text at 255 characters; the full reason is in `end_note`).
 * A skipped unit and a replay write no row. One entry goes through `logActivity` (rule R002 looks for that call), several entries
 * go through one `logActivities` statement (D09).
 */
export const rejectHandler = async (c: Context) => {
    const body = getValidated<RequestRecommendationRejectDTO>(c, "json");
    const { result, replayed } = await recommendationService.rejectUnits(c.get("user") as RequestUser, body);
    // S26, L139: `getValidated` holds the reason that the shared schema already cleaned of control text, so the log line is safe.
    const { reason } = body;
    // `results[]` keeps the order of `units[]`, so the entry at an index is the unit of that result.
    const entries = replayed ? [] : result.results.flatMap((row, index) => row.result === "REJECTED"
        ? [{ activity: "UPDATE" as const, description: `Reject Recommendation unit ${unitText(row.unit)}: sign-off ${body.units[index]?.maker_sign_off_id}, reason: ${reason}` }]
        : []);
    const [only] = entries;
    if (only && entries.length === 1) await logActivity(c, only.activity, only.description);
    else if (entries.length > 1) await logActivities(c, entries);
    return sendSuccess(c, { ...result, replayed }, 200);
};

/** POST confirm-empty (BR14, BR25, AC32): one activity log row per confirmed unit, in one call, on the first success only. */
export const confirmEmptyHandler = async (c: Context) => {
    const body = getValidated<RequestRecommendationConfirmEmptyDTO>(c, "json");
    const { result, replayed } = await recommendationService.confirmEmptyUnits(c.get("user") as RequestUser, body);
    const entries = replayed ? [] : result.results.flatMap((row) => row.result === "CONFIRMED_EMPTY"
        ? [{ activity: "CREATE" as const, description: `Confirm empty Recommendation unit ${unitText(row.unit)}` }]
        : []);
    const [only] = entries;
    if (only && entries.length === 1) await logActivity(c, only.activity, only.description);
    else if (entries.length > 1) await logActivities(c, entries);
    return sendSuccess(c, { ...result, replayed }, 200);
};

export const unitsHandler = async (c: Context) => {
    const query = getValidated<QueryRecommendationUnitsDTO>(c, "query");
    return sendSuccess(c, await recommendationService.listUnits(query), 200);
};

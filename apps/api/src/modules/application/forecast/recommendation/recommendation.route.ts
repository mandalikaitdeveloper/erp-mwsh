import { Hono } from "hono";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import { validate } from "../../../../lib/validator.js";
import { forbidActAs } from "../../../../middleware/act-as.js";
import { requireAnyPerm, requirePerm } from "../../../../middleware/permission.js";
import type { RequestUser } from "../../../../types/index.js";
import { recommendationBodyLimit } from "./recommendation.limits.shared.js";
import {
    QueryRecommendationDraftPosSchema,
    QueryRecommendationHistorySchema,
    QueryRecommendationPurchaseEstimateSchema,
    QueryRecommendationPurchaseTotalsSchema,
    QueryRecommendationUnitSchema,
    QueryRecommendationUnitsSchema,
    RequestRecommendationConfirmEmptySchema,
    RequestRecommendationRejectSchema,
    RequestRecommendationReviseSchema,
    RequestRecommendationSubmitSchema,
    RequestRecommendationWorkOrderPrioritySchema,
} from "./recommendation.schema.js";
import {
    confirmEmptyHandler, draftPosHandler, historyHandler, priorityHandler, purchaseEstimateHandler, purchaseTotalsHandler, rejectHandler, requireReleased, reviseHandler, submitHandler, unitHandler, unitsHandler,
} from "./recommendation.controller.js";

// Mounted at /recommendation in forecast.route.ts, before /:item_id. Each route runs the key, then the 503 guard (N9), then
// the validation. `GET unit` accepts any key that can read a unit; the service checks the key of the scope from the `kind`
// (S05, api.md → Keys). `GET units` is the month list of Manager SC (`forecast:rm:approve`).
const recommendationRoute = new Hono<{ Variables: { user: RequestUser } }>();

recommendationRoute.get(
    "/unit",
    requireAnyPerm(PERMISSIONS.forecastRm.read, PERMISSIONS.prodev.read, PERMISSIONS.forecastRm.submit, PERMISSIONS.forecastRm.approve),
    requireReleased,
    validate("query", QueryRecommendationUnitSchema, 400),
    unitHandler,
);
// The two paged reads of the unit panel use the key set of `GET unit` and the same scope check in the service (BR22, S05).
const UNIT_READ_KEYS = [PERMISSIONS.forecastRm.read, PERMISSIONS.prodev.read, PERMISSIONS.forecastRm.submit, PERMISSIONS.forecastRm.approve] as const;
recommendationRoute.get(
    "/unit/draft-pos",
    requireAnyPerm(...UNIT_READ_KEYS),
    requireReleased,
    validate("query", QueryRecommendationDraftPosSchema, 400),
    draftPosHandler,
);
// The purchase totals (BR18) need a Purchase-facing key: `forecast:rm:read` alone gets 403. The service checks the scope as `GET unit`.
recommendationRoute.get(
    "/unit/purchase-totals",
    requireAnyPerm(PERMISSIONS.forecastRm.submit, PERMISSIONS.forecastRm.approve),
    requireReleased,
    validate("query", QueryRecommendationPurchaseTotalsSchema, 400),
    purchaseTotalsHandler,
);
// The priced estimate (README BR1, BR10): only the key `forecast:rm:purchase-estimate:read` opens it, for every unit (AB4). No other
// forecast read returns a price (AB1). Order of api.md: the key, then the 503 guard, then the validation.
recommendationRoute.get(
    "/unit/purchase-estimate",
    requirePerm(PERMISSIONS.forecastRm.purchaseEstimateRead),
    requireReleased,
    validate("query", QueryRecommendationPurchaseEstimateSchema, 400),
    purchaseEstimateHandler,
);
recommendationRoute.get(
    "/unit/history",
    requireAnyPerm(...UNIT_READ_KEYS),
    requireReleased,
    validate("query", QueryRecommendationHistorySchema, 400),
    historyHandler,
);
recommendationRoute.get(
    "/units",
    requirePerm(PERMISSIONS.forecastRm.approve),
    requireReleased,
    validate("query", QueryRecommendationUnitsSchema, 400),
    unitsHandler,
);

// The Priority write of every scope uses `forecast:rm:submit` (api.md → Keys, A2). An act-as session that holds the key may write it (no `forbidActAs`).
recommendationRoute.patch(
    "/work-orders/priority",
    requirePerm(PERMISSIONS.forecastRm.submit),
    requireReleased,
    recommendationBodyLimit,
    validate("json", RequestRecommendationWorkOrderPrioritySchema, 400),
    priorityHandler,
);

// The submit signs level 1 (BR6): the key, then the act-as refusal (BR19, AC35), then the 503 guard (N9), then the validation.
recommendationRoute.post(
    "/submit",
    requirePerm(PERMISSIONS.forecastRm.submit),
    forbidActAs,
    requireReleased,
    recommendationBodyLimit,
    validate("json", RequestRecommendationSubmitSchema, 400),
    submitHandler,
);

// The revise is not a signature (BR19, AC35): `forecast:rm:submit` and no `forbidActAs`; an act-as session that holds the key may start it.
recommendationRoute.post(
    "/revise",
    requirePerm(PERMISSIONS.forecastRm.submit),
    requireReleased,
    recommendationBodyLimit,
    validate("json", RequestRecommendationReviseSchema, 400),
    reviseHandler,
);

// Reject and confirm empty are the signed actions of Manager SC (BR13, BR14): `forecast:rm:approve`, then the act-as refusal
// (BR19, AC35), then the 503 guard (N9), then the validation. A holder of `forecast:rm:submit` only answers 403 (PJ4).
recommendationRoute.post(
    "/reject",
    requirePerm(PERMISSIONS.forecastRm.approve),
    forbidActAs,
    requireReleased,
    recommendationBodyLimit,
    validate("json", RequestRecommendationRejectSchema, 400),
    rejectHandler,
);
recommendationRoute.post(
    "/confirm-empty",
    requirePerm(PERMISSIONS.forecastRm.approve),
    forbidActAs,
    requireReleased,
    recommendationBodyLimit,
    validate("json", RequestRecommendationConfirmEmptySchema, 400),
    confirmEmptyHandler,
);

export default recommendationRoute;

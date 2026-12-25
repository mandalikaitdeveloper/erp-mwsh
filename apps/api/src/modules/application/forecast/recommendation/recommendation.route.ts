import { Hono } from "hono";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import { validate } from "../../../../lib/validator.js";
import { requireAnyPerm, requirePerm } from "../../../../middleware/permission.js";
import type { RequestUser } from "../../../../types/index.js";
import { QueryRecommendationUnitSchema, QueryRecommendationUnitsSchema } from "./recommendation.schema.js";
import { requireReleased, unitHandler, unitsHandler } from "./recommendation.controller.js";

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
recommendationRoute.get(
    "/units",
    requirePerm(PERMISSIONS.forecastRm.approve),
    requireReleased,
    validate("query", QueryRecommendationUnitsSchema, 400),
    unitsHandler,
);

export default recommendationRoute;

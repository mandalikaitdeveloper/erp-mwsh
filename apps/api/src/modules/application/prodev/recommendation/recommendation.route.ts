import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import { ParamProdevProjectionSchema } from "@erp/shared/prodev/projection.schema";
import { PayloadTooLargeError } from "../../../../lib/errors.js";
import { validate } from "../../../../lib/validator.js";
import { requirePerm } from "../../../../middleware/permission.js";
import type { RequestUser } from "../../../../types/index.js";
import { correctionsHandler, listHandler } from "./recommendation.controller.js";
import { QueryProdevRecommendationSchema, RequestProdevCorrectionsSchema } from "./recommendation.schema.js";

// Mounted at /projections/:id in prodev.route.ts.
const recommendationRoute = new Hono<{ Variables: { user: RequestUser } }>();

recommendationRoute.get(
    "/recommendation",
    requirePerm(PERMISSIONS.prodev.read),
    validate("param", ParamProdevProjectionSchema),
    validate("query", QueryProdevRecommendationSchema),
    listHandler,
);
recommendationRoute.put(
    "/recommendation/corrections",
    requirePerm(PERMISSIONS.prodev.manage),
    bodyLimit({ maxSize: 256 * 1024, onError: () => { throw new PayloadTooLargeError("Body melebihi 256 KiB"); } }),
    validate("param", ParamProdevProjectionSchema),
    validate("json", RequestProdevCorrectionsSchema),
    correctionsHandler,
);

export default recommendationRoute;

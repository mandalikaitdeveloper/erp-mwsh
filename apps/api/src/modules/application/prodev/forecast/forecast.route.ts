import { Hono } from "hono";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import { validate } from "../../../../lib/validator.js";
import { requirePerm } from "../../../../middleware/permission.js";
import type { RequestUser } from "../../../../types/index.js";
import { ParamProdevProjectionSchema } from "@erp/shared/prodev/projection.schema";
import { adjustHandler, readHandler, runHandler } from "./forecast.controller.js";
import { RequestProdevForecastAdjustSchema, RequestProdevRunSchema } from "./forecast.schema.js";

// Mounted at /projections/:id in prodev.route.ts.
const forecastRoute = new Hono<{ Variables: { user: RequestUser } }>();

forecastRoute.post("/run", requirePerm(PERMISSIONS.prodev.manage), validate("param", ParamProdevProjectionSchema), validate("json", RequestProdevRunSchema), runHandler);
forecastRoute.get("/forecast", requirePerm(PERMISSIONS.prodev.read), validate("param", ParamProdevProjectionSchema), readHandler);
forecastRoute.patch(
    "/forecast",
    requirePerm(PERMISSIONS.prodev.manage),
    validate("param", ParamProdevProjectionSchema),
    validate("json", RequestProdevForecastAdjustSchema),
    adjustHandler,
);

export default forecastRoute;

import { Hono } from "hono";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import { ParamProdevProjectionSchema } from "@erp/shared/prodev/projection.schema";
import { validate } from "../../../../lib/validator.js";
import { requirePerm } from "../../../../middleware/permission.js";
import type { RequestUser } from "../../../../types/index.js";
import { QueryProdevSignOffSchema } from "./sign-off.schema.js";
import { viewHandler } from "./sign-off.controller.js";

// Mounted at /projections/:id in prodev.route.ts. Only the view stays: a finished legacy unit shows it (purchase-estimate BR12, BR14).
const signOffRoute = new Hono<{ Variables: { user: RequestUser } }>();

signOffRoute.get("/sign-off", requirePerm(PERMISSIONS.prodev.read), validate("param", ParamProdevProjectionSchema), validate("query", QueryProdevSignOffSchema), viewHandler);

export default signOffRoute;

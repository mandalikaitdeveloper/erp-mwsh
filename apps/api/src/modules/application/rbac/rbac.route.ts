import { Hono } from "hono";
import { ParamUserSchema } from "@erp/shared/user/user.schema";
import { authenticate } from "../../../middleware/auth.js";
import { requirePerm } from "../../../middleware/permission.js";
import { validate } from "../../../lib/validator.js";
import divisionRoute from "./division/division.route.js";
import positionRoute from "./position/position.route.js";
import permissionRoute from "./permission/permission.route.js";
import { RequestPositionAssignSchema } from "./position/position.schema.js";
import { assignPositionHandler } from "./position/position.controller.js";
import type { RequestUser } from "../../../types/index.js";

const rbacRoute = new Hono<{ Variables: { user: RequestUser } }>();

rbacRoute.use("*", authenticate);

rbacRoute.route("/divisions", divisionRoute);
rbacRoute.route("/positions", positionRoute);
rbacRoute.route("/permissions", permissionRoute);

rbacRoute.patch(
    "/accounts/:id/position",
    requirePerm("system:account:assign"),
    validate("param", ParamUserSchema),
    validate("json", RequestPositionAssignSchema),
    assignPositionHandler,
);

export default rbacRoute;

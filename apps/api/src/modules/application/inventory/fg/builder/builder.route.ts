import { Hono } from "hono";
import { requirePerm } from "../../../../../middleware/permission.js";
import { validate } from "../../../../../lib/validator.js";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import { RequestFGBuilderSchema } from "./builder.schema.js";
import { createHandler } from "./builder.controller.js";
import { rmWriteBodyLimit } from "../../rm/rm-write-body-limit.utils.js";
import type { RequestUser } from "../../../../../types/index.js";

const builderRoute = new Hono<{ Variables: { user: RequestUser } }>();

builderRoute.post(
    "/",
    requirePerm(PERMISSIONS.inventory.fgWrite),
    rmWriteBodyLimit,
    validate("json", RequestFGBuilderSchema),
    createHandler,
);

export default builderRoute;

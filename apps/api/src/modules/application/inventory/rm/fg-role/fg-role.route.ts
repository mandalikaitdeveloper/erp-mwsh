import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import { requirePerm } from "../../../../../middleware/permission.js";
import { validate } from "../../../../../lib/validator.js";
import { PayloadTooLargeError } from "../../../../../lib/errors.js";
import { ParamItemRoleSchema, RequestAddFGRoleSchema } from "./fg-role.schema.js";
import { addFGRoleHandler, removeFGRoleHandler } from "./fg-role.controller.js";
import type { RequestUser } from "../../../../../types/index.js";

// The role body holds three FG fields; the description is at most 2,000 characters (S06).
const ROLE_MAX_BODY_BYTES = 16 * 1024;

const fgRoleRoute = new Hono<{ Variables: { user: RequestUser } }>();

// IM6: adding the FG role needs the FG write key; removing it needs the FG delete key.
fgRoleRoute.post(
    "/:slug/fg-role",
    requirePerm(PERMISSIONS.inventory.fgWrite),
    bodyLimit({ maxSize: ROLE_MAX_BODY_BYTES, onError: () => { throw new PayloadTooLargeError("Body peran melebihi 16 KiB."); } }),
    validate("param", ParamItemRoleSchema),
    validate("json", RequestAddFGRoleSchema),
    addFGRoleHandler,
);

fgRoleRoute.delete(
    "/:slug/fg-role",
    requirePerm(PERMISSIONS.inventory.fgDelete),
    validate("param", ParamItemRoleSchema),
    removeFGRoleHandler,
);

export default fgRoleRoute;

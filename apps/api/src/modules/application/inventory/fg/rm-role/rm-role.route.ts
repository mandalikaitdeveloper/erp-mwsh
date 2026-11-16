import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import { requirePerm } from "../../../../../middleware/permission.js";
import { validate } from "../../../../../lib/validator.js";
import { PayloadTooLargeError } from "../../../../../lib/errors.js";
import { ParamItemRoleSchema, RequestAddRMRoleSchema } from "./rm-role.schema.js";
import { addRMRoleHandler, removeRMRoleHandler } from "./rm-role.controller.js";
import type { RequestUser } from "../../../../../types/index.js";

// The role body holds one RM field (S06).
const ROLE_MAX_BODY_BYTES = 4 * 1024;

const rmRoleRoute = new Hono<{ Variables: { user: RequestUser } }>();

// IM6: adding the RM role needs the RM write key; removing it needs the RM delete key.
rmRoleRoute.post(
    "/:slug/rm-role",
    requirePerm(PERMISSIONS.inventory.rmWrite),
    bodyLimit({ maxSize: ROLE_MAX_BODY_BYTES, onError: () => { throw new PayloadTooLargeError("Body peran melebihi 4 KiB."); } }),
    validate("param", ParamItemRoleSchema),
    validate("json", RequestAddRMRoleSchema),
    addRMRoleHandler,
);

rmRoleRoute.delete(
    "/:slug/rm-role",
    requirePerm(PERMISSIONS.inventory.rmDelete),
    validate("param", ParamItemRoleSchema),
    removeRMRoleHandler,
);

export default rmRoleRoute;

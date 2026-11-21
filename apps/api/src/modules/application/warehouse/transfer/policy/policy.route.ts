import { Hono } from "hono";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import { validate } from "../../../../../lib/validator.js";
import { forbidActAs } from "../../../../../middleware/act-as.js";
import { requirePerm } from "../../../../../middleware/permission.js";
import type { RequestUser } from "../../../../../types/index.js";
import { RequestStockTransferPolicySchema } from "./policy.schema.js";
import { changePolicyHandler, getPolicyHandler } from "./policy.controller.js";

// Mounted by transfer.route.ts under /settings, before /:slug.
const policyRoute = new Hono<{ Variables: { user: RequestUser } }>();

policyRoute.get("/approval-policy", requirePerm(PERMISSIONS.system.settingsManage), getPolicyHandler);
policyRoute.put(
    "/approval-policy",
    requirePerm(PERMISSIONS.system.settingsManage),
    forbidActAs,
    validate("json", RequestStockTransferPolicySchema),
    changePolicyHandler,
);

export default policyRoute;

import { Hono } from "hono";
import { validate } from "../../../../../lib/validator.js";
import { forbidActAs } from "../../../../../middleware/act-as.js";
import { requireAnyPerm, requirePerm } from "../../../../../middleware/permission.js";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import type { RequestUser } from "../../../../../types/index.js";
import { RequestPurchaseApprovalPolicySchema } from "./settings.schema.js";
import { approvalPolicyHandler, settingsHandler, updateApprovalPolicyHandler } from "./settings.controller.js";

const settingsRoute = new Hono<{ Variables: { user: RequestUser } }>();
// Any category read key: every PO screen needs the flag to show or hide the approval step.
const readPermissions = [PERMISSIONS.purchase.fragranceRead, PERMISSIONS.purchase.importRead, PERMISSIONS.purchase.localRead] as const;

settingsRoute.get("/settings", requireAnyPerm(...readPermissions), settingsHandler);
// The policy read also serves the settings page for a manager without a PO read key.
settingsRoute.get("/settings/approval-policy", requireAnyPerm(...readPermissions, PERMISSIONS.system.settingsManage), approvalPolicyHandler);
settingsRoute.put(
    "/settings/approval-policy",
    requirePerm(PERMISSIONS.system.settingsManage),
    forbidActAs,
    validate("json", RequestPurchaseApprovalPolicySchema, 400),
    updateApprovalPolicyHandler,
);

export default settingsRoute;

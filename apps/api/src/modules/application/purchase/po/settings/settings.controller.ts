import type { Context } from "hono";
import { sendSuccess } from "../../../../../lib/api.response.js";
import { getValidated } from "../../../../../lib/validator.js";
import { logActivity } from "../../../../../lib/activity-logger.js";
import type { RequestUser } from "../../../../../types/index.js";
import type { RequestPurchaseApprovalPolicyDTO } from "./settings.schema.js";
import * as settingsService from "./settings.service.js";

type PurchaseContext = Context<{ Variables: { user: RequestUser } }>;

export const settingsHandler = async (c: PurchaseContext) => sendSuccess(c, await settingsService.getPurchaseSettings(), 200);

export const approvalPolicyHandler = async (c: PurchaseContext) => sendSuccess(c, await settingsService.getApprovalPolicy(), 200);

export const updateApprovalPolicyHandler = async (c: PurchaseContext) => {
    const body = getValidated<RequestPurchaseApprovalPolicyDTO>(c, "json");
    const { data, changed } = await settingsService.updateApprovalPolicy(body, c.get("user"));
    // S02: the operational log follows a committed change. The reason stays in the policy history only.
    if (changed) {
        await logActivity(c, "UPDATE", `Persetujuan PO ${data.po_approval_enabled ? "diaktifkan" : "dinonaktifkan"} (${data.revision})`);
    }
    return sendSuccess(c, data, 200);
};

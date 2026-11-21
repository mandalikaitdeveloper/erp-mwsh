import type { Context } from "hono";
import { sendSuccess } from "../../../../../lib/api.response.js";
import { getValidated } from "../../../../../lib/validator.js";
import { logActivity } from "../../../../../lib/activity-logger.js";
import type { RequestUser } from "../../../../../types/index.js";
import type { RequestStockTransferPolicyDTO } from "./policy.schema.js";
import * as policyService from "./policy.service.js";

type PolicyContext = Context<{ Variables: { user: RequestUser } }>;

export const getPolicyHandler = async (c: PolicyContext) => sendSuccess(c, await policyService.getPolicy(), 200);

export const changePolicyHandler = async (c: PolicyContext) => {
    const data = await policyService.changePolicy(getValidated<RequestStockTransferPolicyDTO>(c, "json"), c.get("user"));
    // S02: the reason stays in the policy history only. A replay changed nothing and logs nothing.
    if (!data.replayed) {
        await logActivity(c, "UPDATE", `Approval transfer stok: kirim ${data.send_approval_enabled ? "aktif" : "nonaktif"}, terima ${data.receive_approval_enabled ? "aktif" : "nonaktif"} (rev ${data.revision})`);
    }
    return sendSuccess(c, data, 200);
};

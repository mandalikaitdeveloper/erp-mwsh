import type { Context } from "hono";
import { sendSuccess } from "../../../../../lib/api.response.js";
import { getValidated } from "../../../../../lib/validator.js";
import { logActivity } from "../../../../../lib/activity-logger.js";
import type { RequestUser } from "../../../../../types/index.js";
import type { ParamPurchaseRejectFollowupDTO, RequestPurchaseRejectFollowupDTO } from "./reject-followup.schema.js";
import * as rejectFollowupService from "./reject-followup.service.js";

type PurchaseContext = Context<{ Variables: { user: RequestUser } }>;

export const decideRejectFollowupHandler = async (c: PurchaseContext) => {
    const { slug, followupSlug } = getValidated<ParamPurchaseRejectFollowupDTO>(c, "param");
    const body = getValidated<RequestPurchaseRejectFollowupDTO>(c, "json");
    const { data, activity, replayed } = await rejectFollowupService.decideRejectFollowup(slug, followupSlug, body, c.get("user"));
    // One activity row per effect: a replay changed nothing (S11).
    if (!replayed) await logActivity(c, "UPDATE", activity);
    return sendSuccess(c, data, 200);
};

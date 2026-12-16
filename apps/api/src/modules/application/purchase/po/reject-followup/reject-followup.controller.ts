import type { Context } from "hono";
import type { ParamQCDefectPhotoDTO } from "@erp/shared/qc/incoming/incoming-decision.schema";
import { sendSuccess } from "../../../../../lib/api.response.js";
import { getValidated } from "../../../../../lib/validator.js";
import { logActivity } from "../../../../../lib/activity-logger.js";
import type { RequestUser } from "../../../../../types/index.js";
import type { ParamPurchaseRejectFollowupDTO, RequestPurchaseRejectFollowupDTO } from "./reject-followup.schema.js";
import * as rejectFollowupService from "./reject-followup.service.js";

type PurchaseContext = Context<{ Variables: { user: RequestUser } }>;

/** lot-inspection api.md: the link of one photo of a baris cacat. */
export const rejectFollowupPhotoHandler = async (c: PurchaseContext) => {
    const { slug, photoSlug } = getValidated<ParamQCDefectPhotoDTO>(c, "param");
    return sendSuccess(c, await rejectFollowupService.rejectFollowupPhotoLink(slug, photoSlug, c.get("user")), 200);
};

export const decideRejectFollowupHandler = async (c: PurchaseContext) => {
    const { slug, followupSlug } = getValidated<ParamPurchaseRejectFollowupDTO>(c, "param");
    const body = getValidated<RequestPurchaseRejectFollowupDTO>(c, "json");
    const { data, activity, replayed } = await rejectFollowupService.decideRejectFollowup(slug, followupSlug, body, c.get("user"));
    // One activity row per effect: a replay changed nothing (S11).
    if (!replayed) await logActivity(c, "UPDATE", activity);
    return sendSuccess(c, data, 200);
};

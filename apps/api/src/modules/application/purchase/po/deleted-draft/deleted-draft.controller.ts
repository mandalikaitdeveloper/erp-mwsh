import type { Context } from "hono";
import { sendSuccess } from "../../../../../lib/api.response.js";
import { getValidated } from "../../../../../lib/validator.js";
import { logActivities, logActivity, type ActivityEntry } from "../../../../../lib/activity-logger.js";
import { withoutControlText } from "../recommendation-approval/recommendation-approval.label.shared.js";
import type { RequestUser } from "../../../../../types/index.js";
import type { ParamPurchaseOrderDTO, RequestPurchaseOrderDeleteDTO } from "../po.schema.js";
import type { ParamPurchaseOrderDeletionAuditDTO, QueryPurchaseOrderDeletionAuditDTO } from "./deleted-draft.schema.js";
import * as deletedDraftService from "./deleted-draft.service.js";

type PurchaseContext = Context<{ Variables: { user: RequestUser } }>;

export const listDeletedDraftsHandler = async (c: PurchaseContext) =>
    sendSuccess(c, await deletedDraftService.listDeletedDrafts(getValidated<QueryPurchaseOrderDeletionAuditDTO>(c, "query"), c.get("user")), 200);

export const deletedDraftDetailHandler = async (c: PurchaseContext) => {
    const { id } = getValidated<ParamPurchaseOrderDeletionAuditDTO>(c, "param");
    return sendSuccess(c, await deletedDraftService.deletedDraftDetail(id, c.get("user")), 200);
};

export const deleteDraftHandler = async (c: PurchaseContext) => {
    const { slug } = getValidated<ParamPurchaseOrderDTO>(c, "param");
    const body = getValidated<RequestPurchaseOrderDeleteDTO>(c, "json");
    const actor = c.get("user");
    const { data, units, reason: storedReason } = await deletedDraftService.deleteDraftWithUnits(slug, body, actor, actor.email);
    // An ordinary draft has no unit: it keeps the one row per PO (S02, PW4). A draft with Recommendation lines writes one row per
    // unit with the reason (BR25, AC32): one row uses the single call (the R002 form), several rows use one `logActivities` call.
    // The label and the slug come before the reason, which is a user value (L652): the log text is cut at 255 characters. The reason
    // is the stored one, already without control characters, and the label loses its own (a Projection name can hold a line break, L139, S26).
    const reason = storedReason ?? "";
    const entries: ActivityEntry[] = units.length === 0
        ? [{ activity: "DELETE", description: `Purchase Order draft dihapus ${slug}` }]
        : units.map(({ label }) => ({ activity: "DELETE", description: `Purchase Order draft dihapus ${slug} dari Rekomendasi RM ${withoutControlText(label)}: ${reason}` }));
    const [single] = entries;
    if (entries.length === 1 && single) await logActivity(c, single.activity, single.description);
    else await logActivities(c, entries);
    return sendSuccess(c, data, 200);
};

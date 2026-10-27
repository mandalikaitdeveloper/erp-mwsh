import type { Context } from "hono";
import { sendSuccess } from "../../../../../lib/api.response.js";
import { getValidated } from "../../../../../lib/validator.js";
import { logActivity } from "../../../../../lib/activity-logger.js";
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
    const data = await deletedDraftService.deleteDraft(slug, body, actor, actor.email);
    await logActivity(c, "DELETE", `Purchase Order draft dihapus ${slug}`);
    return sendSuccess(c, data, 200);
};

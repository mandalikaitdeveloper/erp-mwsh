import type { Context } from "hono";
import { sendSuccess } from "../../../../lib/api.response.js";
import { getValidated } from "../../../../lib/validator.js";
import { logActivity } from "../../../../lib/activity-logger.js";
import * as poService from "./po.service.js";
import type { RequestPurchaseOrderCancelSchema, RequestPurchaseOrderFinancialsSchema, RequestPurchaseOrderDraftCreateSchema, RequestPurchaseOrderDraftReplaceSchema } from "./po.schema.js";
import { z } from "zod";
import type {
    ParamPurchaseOrderDTO,
    QueryPurchaseOrderDTO,
    QueryPurchaseOrderLineDTO,
    QueryPurchaseOrderApprovalDTO,
} from "./po.schema.js";
import type { RequestUser } from "../../../../types/index.js";

type PurchaseContext = Context<{ Variables: { user: RequestUser } }>;

export const listHandler = async (c: PurchaseContext) => {
    const query = getValidated<QueryPurchaseOrderDTO>(c, "query");
    return sendSuccess(c, await poService.list(query, c.get("user")), 200);
};

export const listLinesHandler = async (c: PurchaseContext) => {
    const query = getValidated<QueryPurchaseOrderLineDTO>(c, "query");
    return sendSuccess(c, await poService.listLines(query, c.get("user")), 200);
};

export const listApprovalsHandler = async (c: PurchaseContext) => {
    const query = getValidated<QueryPurchaseOrderApprovalDTO>(c, "query");
    return sendSuccess(c, await poService.listApprovals(query, c.get("user")), 200);
};

export const detailHandler = async (c: PurchaseContext) => {
    const { slug } = getValidated<ParamPurchaseOrderDTO>(c, "param");
    return sendSuccess(c, await poService.detail(slug, c.get("user")), 200);
};

export const createDraftHandler = async (c: PurchaseContext) => {
    const body = getValidated<z.output<typeof RequestPurchaseOrderDraftCreateSchema>>(c, "json");
    const actor = c.get("user");
    // po-date-lock BR1, AB1: the server sets the PO date; a client value never reaches the service.
    const { data, replayed } = await poService.createManualDraft({ ...body, po_date: undefined }, actor, actor.email);
    // A replay returns the first draft and writes no second activity log (po-draft-idempotency BR5).
    if (!replayed) await logActivity(c, "CREATE", `Purchase Order draft dibuat ${data.slug}`);
    return sendSuccess(c, data, 201);
};

export const replaceDraftHandler = async (c: PurchaseContext) => {
    const { slug } = getValidated<ParamPurchaseOrderDTO>(c, "param");
    const body = getValidated<z.output<typeof RequestPurchaseOrderDraftReplaceSchema>>(c, "json");
    const actor = c.get("user");
    // po-date-lock BR2, AB1: a draft save keeps the stored PO date.
    const data = await poService.replaceDraft(slug, { ...body, po_date: undefined }, actor, undefined, actor.email);
    await logActivity(c, "UPDATE", `Purchase Order draft diganti ${slug}`);
    return sendSuccess(c, data, 200);
};

export const updateDraftFinancialsHandler = async (c: PurchaseContext) => {
    const { slug } = getValidated<ParamPurchaseOrderDTO>(c, "param");
    const body = getValidated<z.output<typeof RequestPurchaseOrderFinancialsSchema>>(c, "json");
    const actor = c.get("user");
    const data = await poService.updateDraftFinancials(slug, body, actor, actor.email);
    await logActivity(c, "UPDATE", `Biaya/termin Purchase Order draft diubah ${slug}`);
    return sendSuccess(c, data, 200);
};

export const cancelHandler = async (c: PurchaseContext) => {
    const { slug } = getValidated<ParamPurchaseOrderDTO>(c, "param");
    const body = getValidated<z.output<typeof RequestPurchaseOrderCancelSchema>>(c, "json");
    const actor = c.get("user");
    const { data, replayed } = await poService.cancelPurchaseOrder(slug, body, actor);
    // S02: a replay writes no second activity log row.
    if (!replayed) await logActivity(c, "UPDATE", `Pembatalan sisa PO ${slug} diajukan`);
    return sendSuccess(c, data, 200);
};

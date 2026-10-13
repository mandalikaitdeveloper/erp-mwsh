import type { Context } from "hono";
import { sendSuccess } from "../../../../lib/api.response.js";
import { getValidated } from "../../../../lib/validator.js";
import { logActivity } from "../../../../lib/activity-logger.js";
import * as poService from "./po.service.js";
import { RequestPurchaseOrderSchema } from "./po.schema.js";
import type { RequestPurchaseOrderDeleteDTO } from "./po.schema.js";
import { z } from "zod";
import type {
    ParamPurchaseOrderDTO,
    QueryPurchaseOrderDTO,
    QueryPurchaseOrderLineDTO,
    QueryPurchaseOrderApprovalDTO,
    RequestPurchaseOrderDTO,
    ParamPurchaseOrderPaymentTermDTO,
    RequestPurchaseOrderPaymentTermPayDTO,
    RequestPurchaseOrderPaymentTermUnpayDTO,
} from "./po.schema.js";
import type { RequestPurchaseOrderApproveDTO, RequestPurchaseOrderCorrectionDTO, RequestPurchaseOrderSubmitDTO } from "@erp/shared/purchase/approval/approval.schema";
import type { RequestUser } from "../../../../types/index.js";

type PurchaseContext = Context<{ Variables: { user: RequestUser } }>;
import type { QueryPurchaseOrderDeletionAuditDTO, ParamPurchaseOrderDeletionAuditDTO } from "@erp/shared/purchase/po/po-deletion-audit.schema";

export const listDeletedDraftsHandler = async (c: PurchaseContext) =>
    sendSuccess(c, await poService.listDeletedDrafts(getValidated<QueryPurchaseOrderDeletionAuditDTO>(c, "query"), c.get("user")), 200);

export const deletedDraftDetailHandler = async (c: PurchaseContext) => {
    const { id } = getValidated<ParamPurchaseOrderDeletionAuditDTO>(c, "param");
    return sendSuccess(c, await poService.deletedDraftDetail(id, c.get("user")), 200);
};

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
    const body = getValidated<Required<Pick<z.output<typeof RequestPurchaseOrderSchema>, "supplier_slug" | "destination_warehouse_slug" | "po_date" | "items">> & Pick<z.output<typeof RequestPurchaseOrderSchema>, "expected_delivery_date" | "exchange_rate" | "exchange_rate_date" | "notes" | "charges" | "payment_terms">>(c, "json");
    const actor = c.get("user");
    const data = await poService.createDraft(body, actor, undefined, actor.email);
    await logActivity(c, "CREATE", `Purchase Order draft dibuat ${data.slug}`);
    return sendSuccess(c, data, 201);
};

export const replaceDraftHandler = async (c: PurchaseContext) => {
    const { slug } = getValidated<ParamPurchaseOrderDTO>(c, "param");
    const body = getValidated<Required<Pick<z.output<typeof RequestPurchaseOrderSchema>, "supplier_slug" | "destination_warehouse_slug" | "po_date" | "items" | "expected_version">> & Pick<z.output<typeof RequestPurchaseOrderSchema>, "expected_delivery_date" | "exchange_rate" | "exchange_rate_date" | "notes" | "charges" | "payment_terms">>(c, "json");
    const actor = c.get("user");
    const data = await poService.replaceDraft(slug, body, actor, undefined, actor.email);
    await logActivity(c, "UPDATE", `Purchase Order draft diganti ${slug}`);
    return sendSuccess(c, data, 200);
};

export const updateDraftFinancialsHandler = async (c: PurchaseContext) => {
    const { slug } = getValidated<ParamPurchaseOrderDTO>(c, "param");
    const body = getValidated<Required<Pick<z.output<typeof RequestPurchaseOrderSchema>, "expected_version">> & Pick<z.output<typeof RequestPurchaseOrderSchema>, "charges" | "payment_terms">>(c, "json");
    const actor = c.get("user");
    const data = await poService.updateDraftFinancials(slug, body, actor, actor.email);
    await logActivity(c, "UPDATE", `Biaya/termin Purchase Order draft diubah ${slug}`);
    return sendSuccess(c, data, 200);
};

export const deleteDraftHandler = async (c: PurchaseContext) => {
    const { slug } = getValidated<ParamPurchaseOrderDTO>(c, "param");
    const body = getValidated<RequestPurchaseOrderDeleteDTO>(c, "json");
    const actor = c.get("user");
    const data = await poService.deleteDraft(slug, body, actor, actor.email);
    await logActivity(c, "DELETE", `Purchase Order draft dihapus ${slug}`);
    return sendSuccess(c, data, 200);
};

export const submitHandler = async (c: PurchaseContext) => {
    const { slug } = getValidated<ParamPurchaseOrderDTO>(c, "param");
    const body = getValidated<RequestPurchaseOrderSubmitDTO>(c, "json");
    const actor = c.get("user");
    const data = await poService.submitPurchaseOrder(slug, body, actor, actor.email);
    await logActivity(c, "UPDATE", `Purchase Order diajukan untuk approval ${slug}`);
    return sendSuccess(c, data, 200);
};

export const approveHandler = async (c: PurchaseContext) => {
    const { slug } = getValidated<ParamPurchaseOrderDTO>(c, "param");
    const body = getValidated<RequestPurchaseOrderApproveDTO>(c, "json");
    const actor = c.get("user");
    const data = await poService.approvePurchaseOrder(slug, body, actor, actor.email);
    await logActivity(c, "UPDATE", `Purchase Order disetujui ${slug}`);
    return sendSuccess(c, data, 200);
};

export const approvalPreviewHandler = async (c: PurchaseContext) => {
    const { slug } = getValidated<ParamPurchaseOrderDTO>(c, "param");
    const data = await poService.previewPurchaseOrderApproval(slug, c.get("user"));
    return sendSuccess(c, data, 200);
};

export const requestCorrectionHandler = async (c: PurchaseContext) => {
    const { slug } = getValidated<ParamPurchaseOrderDTO>(c, "param");
    const body = getValidated<RequestPurchaseOrderCorrectionDTO>(c, "json");
    const actor = c.get("user");
    const data = await poService.requestPurchaseOrderCorrection(slug, body, actor, actor.email);
    await logActivity(c, "UPDATE", `Purchase Order diminta koreksi ${slug}`);
    return sendSuccess(c, data, 200);
};

export const amendHandler = async (c: PurchaseContext) => {
    const { slug } = getValidated<ParamPurchaseOrderDTO>(c, "param");
    const body = getValidated<
        Required<Pick<RequestPurchaseOrderDTO, "expected_version" | "reason">>
        & Pick<RequestPurchaseOrderDTO, "expected_delivery_date" | "payment_terms">
    >(c, "json");
    const actor = c.get("user");
    const data = await poService.amendPurchaseOrder(slug, body, actor, actor.email);
    await logActivity(c, "UPDATE", `Purchase Order di-amend ${slug}`);
    return sendSuccess(c, data, 200);
};

export const payHandler = async (c: PurchaseContext) => {
    const { slug, term_slug } = getValidated<ParamPurchaseOrderPaymentTermDTO>(c, "param");
    const body = getValidated<RequestPurchaseOrderPaymentTermPayDTO>(c, "json");
    const actor = c.get("user");
    const data = await poService.payPurchaseOrderPaymentTerm(slug, term_slug, body, actor, actor.email);
    await logActivity(c, "UPDATE", `Termin Purchase Order dibayar ${term_slug}`);
    return sendSuccess(c, data, 200);
};

export const unpayHandler = async (c: PurchaseContext) => {
    const { slug, term_slug } = getValidated<ParamPurchaseOrderPaymentTermDTO>(c, "param");
    const body = getValidated<RequestPurchaseOrderPaymentTermUnpayDTO>(c, "json");
    const actor = c.get("user");
    const data = await poService.unpayPurchaseOrderPaymentTerm(slug, term_slug, body, actor, actor.email);
    await logActivity(c, "UPDATE", `Termin Purchase Order pembayaran dibatalkan ${term_slug}`);
    return sendSuccess(c, data, 200);
};

export const cancelHandler = async (c: PurchaseContext) => {
    const { slug } = getValidated<ParamPurchaseOrderDTO>(c, "param");
    const body = getValidated<Required<Pick<z.output<typeof RequestPurchaseOrderSchema>, "expected_version" | "reason" | "cancellations">>>(c, "json");
    const actor = c.get("user");
    const data = await poService.cancelPurchaseOrder(slug, body, actor, actor.email);
    await logActivity(c, "UPDATE", `Purchase Order dibatalkan ${slug}`);
    return sendSuccess(c, data, 200);
};

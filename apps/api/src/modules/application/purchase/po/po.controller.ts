import type { Context } from "hono";
import { sendSuccess } from "../../../../lib/api.response.js";
import { getValidated } from "../../../../lib/validator.js";
import { logActivity } from "../../../../lib/activity-logger.js";
import * as poService from "./po.service.js";
import type {
    CancelInput,
    PurchaseOrderDraftInput,
} from "./po.service.js";
import type {
    ParamPurchaseOrderDTO,
    QueryPurchaseOrderDTO,
    QueryPurchaseOrderSupplierOptionDTO,
    RequestPurchaseOrderDTO,
    ParamPurchaseOrderPaymentTermDTO,
    RequestPurchaseOrderPaymentTermPayDTO,
} from "./po.schema.js";
import type { RequestUser } from "../../../../types/index.js";

type PurchaseContext = Context<{ Variables: { user: RequestUser } }>;

export const listHandler = async (c: PurchaseContext) => {
    const query = getValidated<QueryPurchaseOrderDTO>(c, "query");
    return sendSuccess(c, await poService.list(query, c.get("user")), 200);
};

export const listSupplierOptionsHandler = async (c: PurchaseContext) => {
    const query = getValidated<QueryPurchaseOrderSupplierOptionDTO>(c, "query");
    return sendSuccess(c, await poService.listSupplierOptions(query, c.get("user")), 200);
};

export const detailHandler = async (c: PurchaseContext) => {
    const { slug } = getValidated<ParamPurchaseOrderDTO>(c, "param");
    return sendSuccess(c, await poService.detail(slug, c.get("user")), 200);
};

export const createDraftHandler = async (c: PurchaseContext) => {
    const body = getValidated<PurchaseOrderDraftInput>(c, "json");
    const actor = c.get("user");
    const data = await poService.createDraft(body, actor.email, actor);
    await logActivity(c, "CREATE", `Purchase Order draft dibuat ${data.slug}`);
    return sendSuccess(c, data, 201);
};

export const replaceDraftHandler = async (c: PurchaseContext) => {
    const { slug } = getValidated<ParamPurchaseOrderDTO>(c, "param");
    const body = getValidated<PurchaseOrderDraftInput & { expected_version: number }>(c, "json");
    const actor = c.get("user");
    const data = await poService.replaceDraft(slug, body, actor.email, actor);
    await logActivity(c, "UPDATE", `Purchase Order draft diganti ${slug}`);
    return sendSuccess(c, data, 200);
};

export const updateDraftFinancialsHandler = async (c: PurchaseContext) => {
    const { slug } = getValidated<ParamPurchaseOrderDTO>(c, "param");
    const body = getValidated<{ expected_version: number; charges?: PurchaseOrderDraftInput["charges"]; payment_terms?: PurchaseOrderDraftInput["payment_terms"] }>(c, "json");
    const actor = c.get("user");
    const data = await poService.updateDraftFinancials(slug, body, actor.email, actor);
    await logActivity(c, "UPDATE", `Biaya/termin Purchase Order draft diubah ${slug}`);
    return sendSuccess(c, data, 200);
};

export const deleteDraftHandler = async (c: PurchaseContext) => {
    const { slug } = getValidated<ParamPurchaseOrderDTO>(c, "param");
    const body = getValidated<{ expected_version: number }>(c, "json");
    const actor = c.get("user");
    const data = await poService.deleteDraft(slug, body, actor.email, actor);
    await logActivity(c, "DELETE", `Purchase Order draft dihapus ${slug}`);
    return sendSuccess(c, data, 200);
};

export const orderHandler = async (c: PurchaseContext) => {
    const { slug } = getValidated<ParamPurchaseOrderDTO>(c, "param");
    const body = getValidated<{ expected_version: number }>(c, "json");
    const actor = c.get("user");
    const data = await poService.orderPurchaseOrder(slug, body, actor.email, actor);
    await logActivity(c, "UPDATE", `Purchase Order dipublikasikan ${slug}`);
    return sendSuccess(c, data, 200);
};

export const amendHandler = async (c: PurchaseContext) => {
    const { slug } = getValidated<ParamPurchaseOrderDTO>(c, "param");
    const body = getValidated<
        Required<Pick<RequestPurchaseOrderDTO, "expected_version" | "reason">>
        & Pick<RequestPurchaseOrderDTO, "expected_delivery_date" | "payment_terms">
    >(c, "json");
    const actor = c.get("user");
    const data = await poService.amendPurchaseOrder(slug, body, actor.email, actor);
    await logActivity(c, "UPDATE", `Purchase Order di-amend ${slug}`);
    return sendSuccess(c, data, 200);
};

export const payHandler = async (c: PurchaseContext) => {
    const { slug, term_slug } = getValidated<ParamPurchaseOrderPaymentTermDTO>(c, "param");
    const body = getValidated<RequestPurchaseOrderPaymentTermPayDTO>(c, "json");
    const actor = c.get("user");
    const data = await poService.payPurchaseOrderPaymentTerm(slug, term_slug, body, actor.email, actor);
    await logActivity(c, "UPDATE", `Termin Purchase Order dibayar ${term_slug}`);
    return sendSuccess(c, data, 200);
};

export const cancelHandler = async (c: PurchaseContext) => {
    const { slug } = getValidated<ParamPurchaseOrderDTO>(c, "param");
    const body = getValidated<CancelInput>(c, "json");
    const actor = c.get("user");
    const data = await poService.cancelPurchaseOrder(slug, body, actor.email, actor);
    await logActivity(c, "UPDATE", `Purchase Order dibatalkan ${slug}`);
    return sendSuccess(c, data, 200);
};

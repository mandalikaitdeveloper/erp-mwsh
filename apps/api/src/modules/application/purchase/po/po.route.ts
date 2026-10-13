import { Hono } from "hono";
import { validate } from "../../../../lib/validator.js";
import {
    ParamPurchaseOrderSchema,
    QueryPurchaseOrderSchema,
    QueryPurchaseOrderLineSchema,
    QueryPurchaseOrderApprovalSchema,
    RequestPurchaseOrderSchema,
    ParamPurchaseOrderPaymentTermSchema,
    RequestPurchaseOrderPaymentTermPaySchema,
    RequestPurchaseOrderPaymentTermUnpaySchema,
    RequestPurchaseOrderDeleteSchema,
} from "./po.schema.js";
import {
    amendHandler,
    cancelHandler,
    createDraftHandler,
    deleteDraftHandler,
    detailHandler,
    listHandler,
    listLinesHandler,
    listApprovalsHandler,
    submitHandler,
    approveHandler,
    approvalPreviewHandler,
    requestCorrectionHandler,
    replaceDraftHandler,
    updateDraftFinancialsHandler,
    payHandler,
    unpayHandler,
} from "./po.controller.js";
import receiptRoute from "./receipt/receipt.route.js";
import candidatesRoute from "./candidates/candidates.route.js";
import type { RequestUser } from "../../../../types/index.js";
import { requireAnyPerm } from "../../../../middleware/permission.js";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import { z } from "zod";
import { RequestPurchaseOrderApproveSchema, RequestPurchaseOrderCorrectionSchema } from "@erp/shared/purchase/approval/approval.schema";
import { QueryPurchaseOrderDeletionAuditSchema, ParamPurchaseOrderDeletionAuditSchema } from "@erp/shared/purchase/po/po-deletion-audit.schema";
import { listDeletedDraftsHandler, deletedDraftDetailHandler } from "./po.controller.js";

type PoRouteVariables = {
    user: RequestUser;
};

const poRoute = new Hono<{ Variables: PoRouteVariables }>();

const readPermissions = [PERMISSIONS.purchase.fragranceRead, PERMISSIONS.purchase.importRead, PERMISSIONS.purchase.localRead] as const;
const writePermissions = [PERMISSIONS.purchase.fragranceWrite, PERMISSIONS.purchase.importWrite, PERMISSIONS.purchase.localWrite] as const;
const deletePermissions = [PERMISSIONS.purchase.fragranceDelete, PERMISSIONS.purchase.importDelete, PERMISSIONS.purchase.localDelete] as const;
const orderPermissions = [PERMISSIONS.purchase.fragranceOrder, PERMISSIONS.purchase.importOrder, PERMISSIONS.purchase.localOrder] as const;
const approvePermissions = [PERMISSIONS.purchase.fragranceApprove, PERMISSIONS.purchase.importApprove, PERMISSIONS.purchase.localApprove] as const;
const payPermissions = [PERMISSIONS.purchase.fragrancePay, PERMISSIONS.purchase.importPay, PERMISSIONS.purchase.localPay] as const;

const slugSchema = ParamPurchaseOrderSchema.pick({ slug: true }).required({ slug: true });
const versionSchema = RequestPurchaseOrderSchema.pick({ expected_version: true }).required({ expected_version: true });
const createDraftSchema = RequestPurchaseOrderSchema.pick({
    supplier_slug: true,
    destination_warehouse_slug: true,
    po_date: true,
    items: true,
    expected_delivery_date: true,
    exchange_rate: true,
    exchange_rate_date: true,
    notes: true,
    charges: true,
    payment_terms: true,
}).required({ supplier_slug: true, destination_warehouse_slug: true, po_date: true, items: true });
const replaceDraftSchema = RequestPurchaseOrderSchema.pick({
    supplier_slug: true,
    destination_warehouse_slug: true,
    po_date: true,
    items: true,
    expected_delivery_date: true,
    exchange_rate: true,
    exchange_rate_date: true,
    notes: true,
    charges: true,
    payment_terms: true,
    expected_version: true,
}).required({ supplier_slug: true, destination_warehouse_slug: true, po_date: true, items: true, expected_version: true });
const financialsSchema = z.object({
    expected_version: z.number().int().positive(),
    charges: RequestPurchaseOrderSchema.shape.charges.optional(),
    payment_terms: RequestPurchaseOrderSchema.shape.payment_terms.optional(),
}).strict().refine((value) => value.charges !== undefined || value.payment_terms !== undefined, "Biaya atau termin wajib diisi");
const sharedPaymentTermsSchema = RequestPurchaseOrderSchema.shape.payment_terms.unwrap();
const amendPaymentTermSchema = z.object({ slug: z.string().min(1).optional() }).and(sharedPaymentTermsSchema.element);
const amendPaymentTermsSchema = z.array(amendPaymentTermSchema).max(20).superRefine((terms, ctx) => {
    const parsed = sharedPaymentTermsSchema.safeParse(terms.map(({ percent_of_total, due_date }) => ({ percent_of_total, due_date })));
    if (!parsed.success) for (const issue of parsed.error.issues) ctx.addIssue({ code: "custom", path: issue.path, message: issue.message });
    const seenSlugs = new Set<string>();
    terms.forEach((term, index) => {
        if (term.slug === undefined) return;
        if (seenSlugs.has(term.slug)) {
            ctx.addIssue({ code: "custom", path: [index, "slug"], message: "Identitas termin pembayaran tidak boleh duplikat" });
        }
        seenSlugs.add(term.slug);
    });
});
const amendSchema = RequestPurchaseOrderSchema.pick({
    expected_version: true,
    reason: true,
    expected_delivery_date: true,
    payment_terms: true,
}).extend({
    payment_terms: amendPaymentTermsSchema.optional(),
}).required({ expected_version: true, reason: true }).strict();
const cancelSchema = RequestPurchaseOrderSchema.pick({
    expected_version: true,
    reason: true,
    cancellations: true,
}).required({ expected_version: true, reason: true, cancellations: true });

poRoute.get("/", requireAnyPerm(...readPermissions), validate("query", QueryPurchaseOrderSchema, 400), listHandler);
poRoute.get("/approvals", requireAnyPerm(...approvePermissions), validate("query", QueryPurchaseOrderApprovalSchema, 400), listApprovalsHandler);
poRoute.get("/deleted-drafts", requireAnyPerm(...readPermissions), validate("query", QueryPurchaseOrderDeletionAuditSchema, 400), listDeletedDraftsHandler);
poRoute.get("/deleted-drafts/:id", requireAnyPerm(...readPermissions), validate("param", ParamPurchaseOrderDeletionAuditSchema, 400), deletedDraftDetailHandler);
poRoute.get("/supplier-options", requireAnyPerm(...readPermissions, ...writePermissions), (c) => c.notFound());
poRoute.route("/", receiptRoute);
poRoute.route("/candidates", candidatesRoute);
// Deprecated collection endpoints must not fall through to the dynamic PO route.
poRoute.get("/candidates", requireAnyPerm(...readPermissions), (c) => c.notFound());
poRoute.get("/open-lines", requireAnyPerm(...readPermissions), (c) => c.notFound());
poRoute.get("/open/by-rm/:rm_slug", requireAnyPerm(...readPermissions), (c) => c.notFound());
poRoute.get("/lines", requireAnyPerm(...readPermissions), validate("query", QueryPurchaseOrderLineSchema, 400), listLinesHandler);
poRoute.post("/", requireAnyPerm(...writePermissions), validate("json", createDraftSchema, 400), createDraftHandler);
poRoute.post("/:slug/submit", requireAnyPerm(...orderPermissions), validate("param", slugSchema, 400), validate("json", versionSchema, 400), submitHandler);
poRoute.get("/:slug/approval-preview", requireAnyPerm(...approvePermissions), validate("param", slugSchema, 400), approvalPreviewHandler);
poRoute.post("/:slug/approve", requireAnyPerm(...approvePermissions), validate("param", slugSchema, 400), validate("json", RequestPurchaseOrderApproveSchema, 400), approveHandler);
poRoute.post("/:slug/request-correction", requireAnyPerm(...approvePermissions), validate("param", slugSchema, 400), validate("json", RequestPurchaseOrderCorrectionSchema, 400), requestCorrectionHandler);
poRoute.patch("/:slug/payment-terms/:term_slug/pay", requireAnyPerm(...payPermissions), validate("param", ParamPurchaseOrderPaymentTermSchema, 400), validate("json", RequestPurchaseOrderPaymentTermPaySchema, 400), payHandler);
poRoute.patch("/:slug/payment-terms/:term_slug/unpay", requireAnyPerm(...payPermissions), validate("param", ParamPurchaseOrderPaymentTermSchema, 400), validate("json", RequestPurchaseOrderPaymentTermUnpaySchema, 400), unpayHandler);
poRoute.patch("/:slug/amend", requireAnyPerm(...orderPermissions), validate("param", slugSchema, 400), validate("json", amendSchema, 400), amendHandler);
poRoute.patch("/:slug/cancel", requireAnyPerm(...orderPermissions), validate("param", slugSchema, 400), validate("json", cancelSchema, 400), cancelHandler);
poRoute.get("/:slug", requireAnyPerm(...readPermissions), validate("param", slugSchema, 400), detailHandler);
poRoute.put("/:slug", requireAnyPerm(...writePermissions), validate("param", slugSchema, 400), validate("json", replaceDraftSchema, 400), replaceDraftHandler);
poRoute.patch("/:slug/financials", requireAnyPerm(...writePermissions), validate("param", slugSchema, 400), validate("json", financialsSchema, 400), updateDraftFinancialsHandler);
poRoute.delete("/:slug", requireAnyPerm(...deletePermissions), validate("param", slugSchema, 400), validate("json", RequestPurchaseOrderDeleteSchema, 400), deleteDraftHandler);

export default poRoute;

import { Hono } from "hono";
import { validate } from "../../../../lib/validator.js";
import {
    ParamPurchaseOrderSchema,
    QueryPurchaseOrderSchema,
    QueryPurchaseOrderSupplierOptionSchema,
    RequestPurchaseOrderSchema,
    ParamPurchaseOrderPaymentTermSchema,
    RequestPurchaseOrderPaymentTermPaySchema,
} from "./po.schema.js";
import {
    amendHandler,
    cancelHandler,
    createDraftHandler,
    deleteDraftHandler,
    detailHandler,
    listHandler,
    listSupplierOptionsHandler,
    orderHandler,
    replaceDraftHandler,
    updateDraftFinancialsHandler,
    payHandler,
} from "./po.controller.js";
import receiptRoute from "./receipt/receipt.route.js";
import openByRmRoute from "./open-by-rm/open-by-rm.route.js";
import openLinesRoute from "./open-lines/open-lines.route.js";
import fragranceCandidatesRoute from "./candidates/fragrance/fragrance.route.js";
import generalLocalCandidatesRoute from "./candidates/general-local/general-local.route.js";
import generalImportCandidatesRoute from "./candidates/general-import/general-import.route.js";
import type { RequestUser } from "../../../../types/index.js";
import { requireAnyPerm } from "../../../../middleware/permission.js";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import { z } from "zod";

type PoRouteVariables = {
    user: RequestUser;
};

const poRoute = new Hono<{ Variables: PoRouteVariables }>();

const readPermissions = [PERMISSIONS.purchase.fragranceRead, PERMISSIONS.purchase.importRead, PERMISSIONS.purchase.localRead] as const;
const writePermissions = [PERMISSIONS.purchase.fragranceWrite, PERMISSIONS.purchase.importWrite, PERMISSIONS.purchase.localWrite] as const;
const deletePermissions = [PERMISSIONS.purchase.fragranceDelete, PERMISSIONS.purchase.importDelete, PERMISSIONS.purchase.localDelete] as const;
const orderPermissions = [PERMISSIONS.purchase.fragranceOrder, PERMISSIONS.purchase.importOrder, PERMISSIONS.purchase.localOrder] as const;
const payPermissions = [PERMISSIONS.purchase.fragrancePay, PERMISSIONS.purchase.importPay, PERMISSIONS.purchase.localPay] as const;

const slugSchema = ParamPurchaseOrderSchema.pick({ slug: true }).required({ slug: true });
const versionSchema = RequestPurchaseOrderSchema.pick({ expected_version: true }).required({ expected_version: true });
const createDraftSchema = RequestPurchaseOrderSchema.pick({
    supplier_slug: true,
    po_date: true,
    items: true,
    expected_delivery_date: true,
    exchange_rate: true,
    exchange_rate_date: true,
    notes: true,
    charges: true,
    payment_terms: true,
}).required({ supplier_slug: true, po_date: true, items: true });
const replaceDraftSchema = RequestPurchaseOrderSchema.pick({
    supplier_slug: true,
    po_date: true,
    items: true,
    expected_delivery_date: true,
    exchange_rate: true,
    exchange_rate_date: true,
    notes: true,
    charges: true,
    payment_terms: true,
    expected_version: true,
}).required({ supplier_slug: true, po_date: true, items: true, expected_version: true });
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
poRoute.get("/supplier-options", requireAnyPerm(...writePermissions), validate("query", QueryPurchaseOrderSupplierOptionSchema, 400), listSupplierOptionsHandler);
poRoute.route("/", receiptRoute);
poRoute.route("/candidates/fragrance", fragranceCandidatesRoute);
poRoute.route("/candidates/general/local", generalLocalCandidatesRoute);
poRoute.route("/candidates/general/import", generalImportCandidatesRoute);
// Explicit 404: without this, "/candidates" falls through to GET "/:slug" below,
// which requires PO-read permission and leaks a 403 instead of a clean 404.
poRoute.get("/candidates", (c) => c.notFound());
poRoute.route("/", openLinesRoute);
poRoute.route("/", openByRmRoute);
poRoute.post("/", requireAnyPerm(...writePermissions), validate("json", createDraftSchema, 400), createDraftHandler);
poRoute.patch("/:slug/order", requireAnyPerm(...orderPermissions), validate("param", slugSchema, 400), validate("json", versionSchema, 400), orderHandler);
poRoute.patch("/:slug/payment-terms/:term_slug/pay", requireAnyPerm(...payPermissions), validate("param", ParamPurchaseOrderPaymentTermSchema, 400), validate("json", RequestPurchaseOrderPaymentTermPaySchema, 400), payHandler);
poRoute.patch("/:slug/amend", requireAnyPerm(...orderPermissions), validate("param", slugSchema, 400), validate("json", amendSchema, 400), amendHandler);
poRoute.patch("/:slug/cancel", requireAnyPerm(...orderPermissions), validate("param", slugSchema, 400), validate("json", cancelSchema, 400), cancelHandler);
poRoute.get("/:slug", requireAnyPerm(...readPermissions), validate("param", slugSchema, 400), detailHandler);
poRoute.put("/:slug", requireAnyPerm(...writePermissions), validate("param", slugSchema, 400), validate("json", replaceDraftSchema, 400), replaceDraftHandler);
poRoute.patch("/:slug/financials", requireAnyPerm(...writePermissions), validate("param", slugSchema, 400), validate("json", financialsSchema, 400), updateDraftFinancialsHandler);
poRoute.delete("/:slug", requireAnyPerm(...deletePermissions), validate("param", slugSchema, 400), validate("json", versionSchema, 400), deleteDraftHandler);

export default poRoute;

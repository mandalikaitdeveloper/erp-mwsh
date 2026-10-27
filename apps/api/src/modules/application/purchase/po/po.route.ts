import { Hono } from "hono";
import { validate } from "../../../../lib/validator.js";
import {
    ParamPurchaseOrderSchema,
    QueryPurchaseOrderSchema,
    QueryPurchaseOrderLineSchema,
    QueryPurchaseOrderApprovalSchema,
    RequestPurchaseOrderSchema,
} from "./po.schema.js";
import {
    cancelHandler,
    createDraftHandler,
    detailHandler,
    listHandler,
    listLinesHandler,
    listApprovalsHandler,
    replaceDraftHandler,
    updateDraftFinancialsHandler,
} from "./po.controller.js";
import receiptRoute from "./receipt/receipt.route.js";
import amendRoute from "./amend/amend.route.js";
import termDocumentRoute from "./term-document/term-document.route.js";
import candidatesRoute from "./candidates/candidates.route.js";
import approvalRoute from "./approval/approval.route.js";
import paymentTermRoute from "./payment-term/payment-term.route.js";
import deletedDraftRoute from "./deleted-draft/deleted-draft.route.js";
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
const orderPermissions = [PERMISSIONS.purchase.fragranceOrder, PERMISSIONS.purchase.importOrder, PERMISSIONS.purchase.localOrder] as const;
const approvePermissions = [PERMISSIONS.purchase.fragranceApprove, PERMISSIONS.purchase.importApprove, PERMISSIONS.purchase.localApprove] as const;

const slugSchema = ParamPurchaseOrderSchema.pick({ slug: true }).required({ slug: true });
const createDraftSchema = RequestPurchaseOrderSchema.pick({
    supplier_slug: true,
    currency: true,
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
    currency: true,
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
const cancelSchema = RequestPurchaseOrderSchema.pick({
    expected_version: true,
    reason: true,
    cancellations: true,
}).required({ expected_version: true, reason: true, cancellations: true });

poRoute.get("/", requireAnyPerm(...readPermissions), validate("query", QueryPurchaseOrderSchema, 400), listHandler);
poRoute.get("/approvals", requireAnyPerm(...approvePermissions), validate("query", QueryPurchaseOrderApprovalSchema, 400), listApprovalsHandler);
// Sub-routers mount before "/:slug" so their literal paths win (plan N2).
poRoute.route("/", deletedDraftRoute);
poRoute.get("/supplier-options", requireAnyPerm(...readPermissions, ...writePermissions), (c) => c.notFound());
poRoute.route("/", receiptRoute);
poRoute.route("/", amendRoute);
poRoute.route("/", termDocumentRoute);
poRoute.route("/candidates", candidatesRoute);
// Deprecated collection endpoints must not fall through to the dynamic PO route.
poRoute.get("/candidates", requireAnyPerm(...readPermissions), (c) => c.notFound());
poRoute.get("/open-lines", requireAnyPerm(...readPermissions), (c) => c.notFound());
poRoute.get("/open/by-rm/:rm_slug", requireAnyPerm(...readPermissions), (c) => c.notFound());
poRoute.get("/lines", requireAnyPerm(...readPermissions), validate("query", QueryPurchaseOrderLineSchema, 400), listLinesHandler);
poRoute.post("/", requireAnyPerm(...writePermissions), validate("json", createDraftSchema, 400), createDraftHandler);
poRoute.route("/", approvalRoute);
poRoute.route("/", paymentTermRoute);
poRoute.patch("/:slug/cancel", requireAnyPerm(...orderPermissions), validate("param", slugSchema, 400), validate("json", cancelSchema, 400), cancelHandler);
poRoute.get("/:slug", requireAnyPerm(...readPermissions), validate("param", slugSchema, 400), detailHandler);
poRoute.put("/:slug", requireAnyPerm(...writePermissions), validate("param", slugSchema, 400), validate("json", replaceDraftSchema, 400), replaceDraftHandler);
poRoute.patch("/:slug/financials", requireAnyPerm(...writePermissions), validate("param", slugSchema, 400), validate("json", financialsSchema, 400), updateDraftFinancialsHandler);

export default poRoute;

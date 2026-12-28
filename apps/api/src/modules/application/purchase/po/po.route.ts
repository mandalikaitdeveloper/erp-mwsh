import { Hono } from "hono";
import { validate } from "../../../../lib/validator.js";
import {
    ParamPurchaseOrderSchema,
    QueryPurchaseOrderSchema,
    QueryPurchaseOrderLineSchema,
    QueryPurchaseOrderApprovalSchema,
    RequestPurchaseOrderSchema,
    RequestPurchaseOrderFinancialsSchema,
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
import recommendationApprovalRoute from "./recommendation-approval/recommendation-approval.route.js";
import prodevSourceRoute from "./prodev-source/prodev-source.route.js";
import approvalRoute from "./approval/approval.route.js";
import paymentTermRoute from "./payment-term/payment-term.route.js";
import deletedDraftRoute from "./deleted-draft/deleted-draft.route.js";
import settingsRoute from "./settings/settings.route.js";
import itemOptionsRoute from "./item-options/item-options.route.js";
import historyRoute from "./history/history.route.js";
import type { RequestUser } from "../../../../types/index.js";
import { requireAnyPerm } from "../../../../middleware/permission.js";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";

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
    no_additional_charges: true,
    vat_exempt: true,
    idempotency_key: true,
}).required({ supplier_slug: true, po_date: true, items: true, idempotency_key: true });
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
    no_additional_charges: true,
    vat_exempt: true,
}).required({ supplier_slug: true, po_date: true, items: true, expected_version: true });
// `.required()` would wrap `reason` in a nonoptional check with the Zod default text, so the shared reason is used without its optional wrapper (AC12).
const cancelSchema = RequestPurchaseOrderSchema.pick({
    expected_version: true,
    cancellations: true,
}).required({ expected_version: true, cancellations: true }).extend({
    reason: RequestPurchaseOrderSchema.shape.reason.unwrap(),
});

poRoute.get("/", requireAnyPerm(...readPermissions), validate("query", QueryPurchaseOrderSchema, 400), listHandler);
poRoute.get("/approvals", requireAnyPerm(...approvePermissions), validate("query", QueryPurchaseOrderApprovalSchema, 400), listApprovalsHandler);
// Sub-routers mount before "/:slug" so their literal paths win (plan N2).
poRoute.route("/", settingsRoute);
poRoute.route("/", itemOptionsRoute);
poRoute.route("/", deletedDraftRoute);
poRoute.route("/", receiptRoute);
poRoute.route("/", amendRoute);
poRoute.route("/", termDocumentRoute);
poRoute.route("/candidates", candidatesRoute);
poRoute.route("/recommendation-approval", recommendationApprovalRoute);
poRoute.route("/", prodevSourceRoute);
poRoute.get("/lines", requireAnyPerm(...readPermissions), validate("query", QueryPurchaseOrderLineSchema, 400), listLinesHandler);
poRoute.post("/", requireAnyPerm(...writePermissions), validate("json", createDraftSchema, 400), createDraftHandler);
poRoute.route("/", historyRoute);
poRoute.route("/", approvalRoute);
poRoute.route("/", paymentTermRoute);
poRoute.patch("/:slug/cancel", requireAnyPerm(...orderPermissions), validate("param", slugSchema, 400), validate("json", cancelSchema, 400), cancelHandler);
poRoute.get("/:slug", requireAnyPerm(...readPermissions), validate("param", slugSchema, 400), detailHandler);
poRoute.put("/:slug", requireAnyPerm(...writePermissions), validate("param", slugSchema, 400), validate("json", replaceDraftSchema, 400), replaceDraftHandler);
poRoute.patch("/:slug/financials", requireAnyPerm(...writePermissions), validate("param", slugSchema, 400), validate("json", RequestPurchaseOrderFinancialsSchema, 400), updateDraftFinancialsHandler);

export default poRoute;

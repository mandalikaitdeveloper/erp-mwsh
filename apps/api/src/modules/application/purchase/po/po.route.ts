import { Hono } from "hono";
import { validate } from "../../../../lib/validator.js";
import {
    ParamPurchaseOrderSchema,
    QueryPurchaseOrderSchema,
    QueryPurchaseOrderLineSchema,
    QueryPurchaseOrderApprovalSchema,
    RequestPurchaseOrderSchema,
    RequestPurchaseOrderFinancialsSchema,
    RequestPurchaseOrderDraftCreateFieldsSchema,
    RequestPurchaseOrderDraftReplaceFieldsSchema,
} from "./po.schema.js";
import { z } from "zod";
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
import mergeRoute from "./merge/merge.route.js";
import settingsRoute from "./settings/settings.route.js";
import itemOptionsRoute from "./item-options/item-options.route.js";
import historyRoute from "./history/history.route.js";
import splitRoute from "./split/split.route.js";
import supplierChangeRoute from "./supplier-change/supplier-change.route.js";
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
// BR8, BR13, S10, AB1, AB10: the strict draft requests of `@erp/shared` (an unknown key such as `source`, `before`, `after`, `type`
// or an actor answers 400). Two keys of the deployed web builds stay accepted and are ignored (H06): `destination_warehouse_slug`
// (deprecated, receipt flow BR7) and, on the replace, `idempotency_key` (the replace is guarded by `expected_version`, D12).
// The server-computed values `total_amount`, `supplier_payable_amount`, and `po_number` were always dropped, never stored
// (po.discount.routes.test.ts AB2, amend.number.routes.test.ts AB5), so they stay dropped. Any other unknown key is 400.
const droppedComputedKeys = {
    total_amount: z.unknown().optional(),
    supplier_payable_amount: z.unknown().optional(),
    po_number: z.unknown().optional(),
};
const createDraftSchema = RequestPurchaseOrderDraftCreateFieldsSchema
    .extend({ destination_warehouse_slug: RequestPurchaseOrderSchema.shape.destination_warehouse_slug, ...droppedComputedKeys })
    .strict();
const replaceDraftSchema = RequestPurchaseOrderDraftReplaceFieldsSchema
    .extend({ destination_warehouse_slug: RequestPurchaseOrderSchema.shape.destination_warehouse_slug, idempotency_key: z.unknown().optional(), ...droppedComputedKeys })
    .strict();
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
poRoute.route("/", mergeRoute);
poRoute.route("/", receiptRoute);
poRoute.route("/", amendRoute);
poRoute.route("/", termDocumentRoute);
poRoute.route("/candidates", candidatesRoute);
poRoute.route("/recommendation-approval", recommendationApprovalRoute);
poRoute.route("/", prodevSourceRoute);
poRoute.get("/lines", requireAnyPerm(...readPermissions), validate("query", QueryPurchaseOrderLineSchema, 400), listLinesHandler);
poRoute.post("/", requireAnyPerm(...writePermissions), validate("json", createDraftSchema, 400), createDraftHandler);
poRoute.route("/", historyRoute);
poRoute.route("/", supplierChangeRoute);
poRoute.route("/", approvalRoute);
poRoute.route("/", paymentTermRoute);
poRoute.route("/", splitRoute);
poRoute.patch("/:slug/cancel", requireAnyPerm(...orderPermissions), validate("param", slugSchema, 400), validate("json", cancelSchema, 400), cancelHandler);
poRoute.get("/:slug", requireAnyPerm(...readPermissions), validate("param", slugSchema, 400), detailHandler);
poRoute.put("/:slug", requireAnyPerm(...writePermissions), validate("param", slugSchema, 400), validate("json", replaceDraftSchema, 400), replaceDraftHandler);
poRoute.patch("/:slug/financials", requireAnyPerm(...writePermissions), validate("param", slugSchema, 400), validate("json", RequestPurchaseOrderFinancialsSchema, 400), updateDraftFinancialsHandler);

export default poRoute;

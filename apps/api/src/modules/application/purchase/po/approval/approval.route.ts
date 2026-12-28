import { Hono } from "hono";
import { validate } from "../../../../../lib/validator.js";
import { forbidActAs } from "../../../../../middleware/act-as.js";
import { requireAnyPerm } from "../../../../../middleware/permission.js";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import type { RequestUser } from "../../../../../types/index.js";
import { ParamPurchaseOrderSchema } from "../po.schema.js";
import { RequestPurchaseOrderApproveSchema, RequestPurchaseOrderBulkSubmitSchema, RequestPurchaseOrderCorrectionSchema, RequestPurchaseOrderSubmitSchema } from "./approval.schema.js";
import { approvalPreviewHandler, approveHandler, bulkSubmitHandler, requestCorrectionHandler, submitHandler } from "./approval.controller.js";

const approvalRoute = new Hono<{ Variables: { user: RequestUser } }>();
const orderPermissions = [PERMISSIONS.purchase.fragranceOrder, PERMISSIONS.purchase.importOrder, PERMISSIONS.purchase.localOrder] as const;
const approvePermissions = [PERMISSIONS.purchase.fragranceApprove, PERMISSIONS.purchase.importApprove, PERMISSIONS.purchase.localApprove] as const;
const slugSchema = ParamPurchaseOrderSchema.pick({ slug: true }).required({ slug: true });
// BR13: the route requires the key; the shared schema keeps it optional until T18 (plan N7).
const submitSchema = RequestPurchaseOrderSubmitSchema.required({ idempotency_key: true });
const approveSchema = RequestPurchaseOrderApproveSchema.required({ idempotency_key: true });

// BR12, N8: the literal path mounts before the `/:slug` handlers of po.route.ts. Each draft checks its own category key in the service.
approvalRoute.post("/bulk-submit", requireAnyPerm(...orderPermissions), forbidActAs, validate("json", RequestPurchaseOrderBulkSubmitSchema, 400), bulkSubmitHandler);
approvalRoute.post("/:slug/submit", requireAnyPerm(...orderPermissions), forbidActAs, validate("param", slugSchema, 400), validate("json", submitSchema, 400), submitHandler);
approvalRoute.get("/:slug/approval-preview", requireAnyPerm(...approvePermissions), validate("param", slugSchema, 400), approvalPreviewHandler);
approvalRoute.post("/:slug/approve", requireAnyPerm(...approvePermissions), forbidActAs, validate("param", slugSchema, 400), validate("json", approveSchema, 400), approveHandler);
approvalRoute.post("/:slug/request-correction", requireAnyPerm(...approvePermissions), forbidActAs, validate("param", slugSchema, 400), validate("json", RequestPurchaseOrderCorrectionSchema, 400), requestCorrectionHandler);

export default approvalRoute;

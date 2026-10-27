import { Hono } from "hono";
import { validate } from "../../../../../lib/validator.js";
import { requireAnyPerm } from "../../../../../middleware/permission.js";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import type { RequestUser } from "../../../../../types/index.js";
import { ParamPurchaseOrderSchema, RequestPurchaseOrderSchema } from "../po.schema.js";
import { RequestPurchaseOrderApproveSchema, RequestPurchaseOrderCorrectionSchema } from "./approval.schema.js";
import { approvalPreviewHandler, approveHandler, requestCorrectionHandler, submitHandler } from "./approval.controller.js";

const approvalRoute = new Hono<{ Variables: { user: RequestUser } }>();
const orderPermissions = [PERMISSIONS.purchase.fragranceOrder, PERMISSIONS.purchase.importOrder, PERMISSIONS.purchase.localOrder] as const;
const approvePermissions = [PERMISSIONS.purchase.fragranceApprove, PERMISSIONS.purchase.importApprove, PERMISSIONS.purchase.localApprove] as const;
const slugSchema = ParamPurchaseOrderSchema.pick({ slug: true }).required({ slug: true });
const versionSchema = RequestPurchaseOrderSchema.pick({ expected_version: true }).required({ expected_version: true });

approvalRoute.post("/:slug/submit", requireAnyPerm(...orderPermissions), validate("param", slugSchema, 400), validate("json", versionSchema, 400), submitHandler);
approvalRoute.get("/:slug/approval-preview", requireAnyPerm(...approvePermissions), validate("param", slugSchema, 400), approvalPreviewHandler);
approvalRoute.post("/:slug/approve", requireAnyPerm(...approvePermissions), validate("param", slugSchema, 400), validate("json", RequestPurchaseOrderApproveSchema, 400), approveHandler);
approvalRoute.post("/:slug/request-correction", requireAnyPerm(...approvePermissions), validate("param", slugSchema, 400), validate("json", RequestPurchaseOrderCorrectionSchema, 400), requestCorrectionHandler);

export default approvalRoute;

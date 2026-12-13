import { Hono } from "hono";
import { validate } from "../../../../../lib/validator.js";
import { requireAnyPerm } from "../../../../../middleware/permission.js";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import type { RequestUser } from "../../../../../types/index.js";
import { ParamPurchaseOrderPaymentSchema, ParamPurchaseOrderSchema, RequestPurchaseOrderPaymentCancelSchema, RequestPurchaseOrderPaymentCreateSchema } from "../po.schema.js";
import { cancelPaymentHandler, recordPaymentHandler } from "./payment-term.controller.js";

const paymentTermRoute = new Hono<{ Variables: { user: RequestUser } }>();
// The route lets any payer in; the service checks the pay key of the PO category (assertPurchaseOrderPermission).
const payPermissions = [PERMISSIONS.purchase.fragrancePay, PERMISSIONS.purchase.importPay, PERMISSIONS.purchase.localPay] as const;
const poParam = ParamPurchaseOrderSchema.pick({ slug: true }).required({ slug: true });

paymentTermRoute.post("/:slug/payments", requireAnyPerm(...payPermissions), validate("param", poParam, 400), validate("json", RequestPurchaseOrderPaymentCreateSchema), recordPaymentHandler);
paymentTermRoute.post("/:slug/payments/:payment_slug/cancel", requireAnyPerm(...payPermissions), validate("param", ParamPurchaseOrderPaymentSchema, 400), validate("json", RequestPurchaseOrderPaymentCancelSchema), cancelPaymentHandler);

export default paymentTermRoute;

import { Hono } from "hono";
import { validate } from "../../../../../lib/validator.js";
import { requireAnyPerm } from "../../../../../middleware/permission.js";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import type { RequestUser } from "../../../../../types/index.js";
import { ParamPurchaseOrderPaymentTermSchema, RequestPurchaseOrderPaymentTermPaySchema, RequestPurchaseOrderPaymentTermUnpaySchema } from "../po.schema.js";
import { payHandler, unpayHandler } from "./payment-term.controller.js";

const paymentTermRoute = new Hono<{ Variables: { user: RequestUser } }>();
const payPermissions = [PERMISSIONS.purchase.fragrancePay, PERMISSIONS.purchase.importPay, PERMISSIONS.purchase.localPay] as const;

paymentTermRoute.patch("/:slug/payment-terms/:term_slug/pay", requireAnyPerm(...payPermissions), validate("param", ParamPurchaseOrderPaymentTermSchema, 400), validate("json", RequestPurchaseOrderPaymentTermPaySchema, 400), payHandler);
paymentTermRoute.patch("/:slug/payment-terms/:term_slug/unpay", requireAnyPerm(...payPermissions), validate("param", ParamPurchaseOrderPaymentTermSchema, 400), validate("json", RequestPurchaseOrderPaymentTermUnpaySchema, 400), unpayHandler);

export default paymentTermRoute;

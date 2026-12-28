import { Hono } from "hono";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import { validate } from "../../../../lib/validator.js";
import { requireAnyPerm, requirePerm } from "../../../../middleware/permission.js";
import type { RequestUser } from "../../../../types/index.js";
import { forecastHandler, paymentsHandler, summaryHandler, suppliersHandler, termsHandler } from "./payment.controller.js";
import {
    QueryPurchasePaymentForecastSchema,
    QueryPurchasePaymentPaymentSchema,
    QueryPurchasePaymentSummarySchema,
    QueryPurchasePaymentSupplierSchema,
    QueryPurchasePaymentTermSchema,
} from "./payment.schema.js";

// Purchase Payment reads (docs/modules/purchase/payment/api.md). Every read needs `purchase:payment:read` and one category
// read key; the service limits the data to the categories whose read key the token holds (BR17, S05). A bad query answers 400.
// Each route names its guards inline (BSEC001). The writes stay on the PO routes (BR18, BR19).
const categoryReadPermissions = [PERMISSIONS.purchase.fragranceRead, PERMISSIONS.purchase.importRead, PERMISSIONS.purchase.localRead] as const;

const paymentRoute = new Hono<{ Variables: { user: RequestUser } }>()
    .get("/summary", requirePerm(PERMISSIONS.purchase.paymentRead), requireAnyPerm(...categoryReadPermissions), validate("query", QueryPurchasePaymentSummarySchema, 400), summaryHandler)
    .get("/terms", requirePerm(PERMISSIONS.purchase.paymentRead), requireAnyPerm(...categoryReadPermissions), validate("query", QueryPurchasePaymentTermSchema, 400), termsHandler)
    .get("/payments", requirePerm(PERMISSIONS.purchase.paymentRead), requireAnyPerm(...categoryReadPermissions), validate("query", QueryPurchasePaymentPaymentSchema, 400), paymentsHandler)
    .get("/forecast", requirePerm(PERMISSIONS.purchase.paymentRead), requireAnyPerm(...categoryReadPermissions), validate("query", QueryPurchasePaymentForecastSchema, 400), forecastHandler)
    .get("/suppliers", requirePerm(PERMISSIONS.purchase.paymentRead), requireAnyPerm(...categoryReadPermissions), validate("query", QueryPurchasePaymentSupplierSchema, 400), suppliersHandler);

export default paymentRoute;

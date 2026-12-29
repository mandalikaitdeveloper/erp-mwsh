import type { Context } from "hono";
import type { z } from "zod";
import { sendSuccess } from "../../../../lib/api.response.js";
import { getValidated } from "../../../../lib/validator.js";
import type { RequestUser } from "../../../../types/index.js";
import type {
    QueryPurchasePaymentForecastSchema,
    QueryPurchasePaymentPaymentSchema,
    QueryPurchasePaymentSummarySchema,
    QueryPurchasePaymentSupplierSchema,
    QueryPurchasePaymentTermSchema,
} from "./payment.schema.js";
import * as paymentService from "./payment.service.js";

// Purchase Payment reads: five GET handlers, no write and no activity log (BR16). The category scope runs in the service.
type PaymentContext = Context<{ Variables: { user: RequestUser } }>;

export const summaryHandler = async (c: PaymentContext) =>
    sendSuccess(c, await paymentService.getSummary(getValidated<z.output<typeof QueryPurchasePaymentSummarySchema>>(c, "query"), c.get("user")), 200);

export const termsHandler = async (c: PaymentContext) =>
    sendSuccess(c, await paymentService.listTerms(getValidated<z.output<typeof QueryPurchasePaymentTermSchema>>(c, "query"), c.get("user")), 200);

export const paymentsHandler = async (c: PaymentContext) =>
    sendSuccess(c, await paymentService.listPayments(getValidated<z.output<typeof QueryPurchasePaymentPaymentSchema>>(c, "query"), c.get("user")), 200);

export const forecastHandler = async (c: PaymentContext) =>
    sendSuccess(c, await paymentService.getForecast(getValidated<z.output<typeof QueryPurchasePaymentForecastSchema>>(c, "query"), c.get("user")), 200);

export const suppliersHandler = async (c: PaymentContext) =>
    sendSuccess(c, await paymentService.listSuppliers(getValidated<z.output<typeof QueryPurchasePaymentSupplierSchema>>(c, "query"), c.get("user")), 200);

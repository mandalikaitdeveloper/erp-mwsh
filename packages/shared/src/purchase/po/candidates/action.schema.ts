import { z } from "zod";
import { zDate } from "../../../lib/boundary.js";
import { PurchaseExchangeRateSchema, PurchaseQuantitySchema } from "../po.helpers.js";

const CandidateDraftBase = {
  supplier_slug: z.string().trim().min(1).max(255),
  qty: PurchaseQuantitySchema,
  unit_price: z
    .number()
    .finite()
    .min(0)
    .max(1_000_000_000)
    .refine(
      (value) => Math.abs(value * 100 - Math.round(value * 100)) < 1e-8,
      "Maksimal 2 angka desimal",
    ),
};

export const RequestPurchaseRmCandidateDraftActionSchema = z.discriminatedUnion(
  "currency",
  [
    z.object({ ...CandidateDraftBase, currency: z.literal("IDR") }).strict(),
    ...(["USD", "CNY", "EUR", "JPY"] as const).map((currency) =>
      z
        .object({
          ...CandidateDraftBase,
          currency: z.literal(currency),
          exchange_rate: PurchaseExchangeRateSchema,
          exchange_rate_date: zDate,
        })
        .strict(),
    ),
  ],
);
export type RequestPurchaseRmCandidateDraftActionDTO = z.input<
  typeof RequestPurchaseRmCandidateDraftActionSchema
>;

import { z } from "zod";
import { SupplierCurrency, SupplierSource } from "../enums.js";
import { UnitPriceSchema } from "../lib/unit-price.js";

// The supplier row of an item link (RM material link, item purchase data). Moved from
// inventory/rm/rm.schema.ts (item purchase data plan N2); that file re-exports these names.

// An inline supplier: created with the row when `supplier_slug` is not sent (BR7).
export const SupplierRefSchema = z.object({
  name: z.string().trim().min(1, "Nama supplier wajib diisi").max(100),
  country: z.string().trim().min(1, "Negara supplier wajib diisi").max(100),
  source: z.enum(SupplierSource).default("LOCAL"),
  currency: z.enum(SupplierCurrency).default("IDR"),
  addresses: z.string().trim().max(500).nullable().optional(),
  phone: z.string().trim().max(20).nullable().optional(),
});
export type SupplierRefDTO = z.input<typeof SupplierRefSchema>;

const MAX_MIN_BUY = 1_000_000_000;
const MAX_LEAD_TIME_DAYS = 36_500;

export const RequestSupplierLinkSchema = z.object({
  supplier_slug: z.string().trim().min(1).max(255).optional(),
  supplier: SupplierRefSchema.optional(),
  unit_price: UnitPriceSchema,
  // Currency of unit_price (BR3). Required: a price is never written without its currency (H06).
  currency: z.enum(SupplierCurrency),
  // Upper bounds answer 422 before the database: Decimal(18,2) and Int overflow would answer 500 (security F2).
  min_buy: z.number().min(0).max(MAX_MIN_BUY, "MOQ maksimal 1.000.000.000").nullable().optional(),
  lead_time: z.number().int().positive().max(MAX_LEAD_TIME_DAYS, "Lead time maksimal 36.500 hari").nullable().optional(),
  is_preferred: z.boolean().default(false),
}).refine((v) => v.supplier_slug != null || v.supplier != null, {
  message: "Tiap entry butuh `supplier_slug` (existing) atau objek `supplier` (inline-create)",
});
export type RequestSupplierLinkDTO = z.input<typeof RequestSupplierLinkSchema>;

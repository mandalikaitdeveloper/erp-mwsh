import { z } from "zod";
import { zDate } from "../../../lib/boundary.js";
import { UnitPriceSchema } from "../../../lib/unit-price.js";
import { SupplierCurrency } from "../../../enums.js";
import {
  PurchaseExchangeRateSchema,
  PurchaseOrderChargeInputSchema,
  PurchasePositiveMoneySchema,
  PurchaseQuantitySchema,
} from "../po.schema.js";
import { RequestPurchaseOrderNumberChangeSchema } from "../po-number-series.js";

const uniqueBy = <T>(key: (row: T) => string | undefined, field: string, message: string) =>
  (rows: readonly T[], ctx: z.RefinementCtx): void => {
    const seen = new Set<string>();
    rows.forEach((row, index) => {
      const value = key(row);
      if (value === undefined) return;
      if (seen.has(value)) ctx.addIssue({ code: "custom", path: [index, field], message });
      seen.add(value);
    });
  };

// A line sends a new price, a new ordered quantity, or both (hotfix 2026-11-04: quantity amend).
const AmendItemSchema = z.object({
  item_slug: z.string().trim().min(1).max(255),
  unit_price: UnitPriceSchema.optional(),
  ordered_qty: PurchaseQuantitySchema.optional(),
  // S4-1 (BR6, BR24): a new line unit while the line has no shipment or receipt; the service checks both.
  unit_id: z.number().int().positive().optional(),
  sync_master_price: z.boolean().optional(),
}).strict().superRefine((value, ctx) => {
  if (value.unit_price === undefined && value.ordered_qty === undefined) {
    ctx.addIssue({ code: "custom", path: ["unit_price"], message: "Harga atau qty baru wajib diisi" });
  }
  // A unit change re-states the quantity and the price in the new unit, so the line total keeps one meaning.
  if (value.unit_id !== undefined && (value.ordered_qty === undefined || value.unit_price === undefined)) {
    ctx.addIssue({ code: "custom", path: ["unit_id"], message: "Qty dan harga wajib diisi saat satuan diganti" });
  }
  if (value.sync_master_price === true && value.unit_price === undefined) {
    ctx.addIssue({ code: "custom", path: ["sync_master_price"], message: "Harga master hanya disimpan bersama harga baru" });
  }
});

const AmendPaymentTermSchema = z.object({
  slug: z.string().trim().min(1).max(255).optional(),
  amount: PurchasePositiveMoneySchema,
  due_date: zDate,
}).strict();

export const RequestPurchaseOrderAmendSchema = z.object({
  expected_version: z.number().int().positive(),
  reason: z.string().trim().min(1, "Catatan amend wajib diisi").max(500),
  expected_delivery_date: zDate.nullable().optional(),
  // PO number edit (BR2, BR3, BR10): the service checks the date rule, the number month, and uniqueness.
  po_date: zDate.optional(),
  // po-number-format (BR12, BR13): the number choice; the server builds the number (S10). The request has
  // no root po_number: `.strict()` refuses it as an unknown key (T16, AC29).
  po_number_change: RequestPurchaseOrderNumberChangeSchema.optional(),
  // po-number-format (BR17, S11): one effect per key; every amend sends one (T16).
  idempotency_key: z.string().uuid(),
  currency: z.enum(SupplierCurrency).optional(),
  // Negotiated rate; without it a currency change takes the master rate it previewed.
  exchange_rate: PurchaseExchangeRateSchema.optional(),
  expected_exchange_rate_history_id: z.string().uuid().nullable().optional(),
  items: z.array(AmendItemSchema).min(1).max(200)
    .superRefine(uniqueBy((row) => row.item_slug, "item_slug", "Item PO tidak boleh duplikat")).optional(),
  charges: z.array(PurchaseOrderChargeInputSchema).max(20, "Maksimal 20 biaya tambahan").optional(),
  payment_terms: z.array(AmendPaymentTermSchema).max(20, "Maksimal 20 termin pembayaran")
    .superRefine(uniqueBy((row) => row.slug, "slug", "Identitas termin pembayaran tidak boleh duplikat")).optional(),
  // No default: an omitted flag keeps its stored value (BR14).
  no_additional_charges: z.boolean().optional(),
  vat_exempt: z.boolean().optional(),
}).strict().superRefine((value, ctx) => {
  const touched = value.expected_delivery_date !== undefined || value.po_date !== undefined
    || value.po_number_change !== undefined || value.currency !== undefined || value.exchange_rate !== undefined
    || value.items !== undefined || value.charges !== undefined || value.payment_terms !== undefined
    || value.no_additional_charges !== undefined || value.vat_exempt !== undefined;
  if (!touched) ctx.addIssue({ code: "custom", path: [], message: "Minimal satu perubahan wajib diisi" });
  if (value.currency !== undefined && value.exchange_rate === undefined && value.expected_exchange_rate_history_id === undefined) {
    ctx.addIssue({ code: "custom", path: ["expected_exchange_rate_history_id"], message: "Snapshot kurs wajib dikirim saat mengganti mata uang" });
  }
});
export type RequestPurchaseOrderAmendDTO = z.input<typeof RequestPurchaseOrderAmendSchema>;

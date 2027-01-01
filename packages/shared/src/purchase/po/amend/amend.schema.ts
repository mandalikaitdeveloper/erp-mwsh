import { z } from "zod";
import { zDate } from "../../../lib/boundary.js";
import { UnitPriceSchema } from "../../../lib/unit-price.js";
import { SupplierCurrency } from "../../../enums.js";
import {
  PurchaseExchangeRateSchema,
  PURCHASE_ORDER_PAYMENT_TERM_LIMIT,
  PurchaseOrderChargeInputSchema,
  PurchasePositiveMoneySchema,
  PurchaseQuantitySchema,
} from "../po.schema.js";
import { RequestPurchaseOrderNumberChangeSchema } from "../po-number-series.js";
import { PURCHASE_SPLIT_CHARGE_MODE, PURCHASE_SPLIT_TERMS_B_MODE } from "../revision/revision.schema.js";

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

// PU3 (transaction-control api.md → Revision classification, BR24, BR28): the split choices of the amend. The server resolves
// each `item_slug` and `charge_slug` to the PO line and the charge row under the PO lock; the client sends no type or flag (S10).
export { PURCHASE_SPLIT_CHARGE_MODE, PURCHASE_SPLIT_TERMS_B_MODE };

const SplitLineSchema = z.object({
  item_slug: z.string().trim().min(1).max(255),
  // "Qty ke PO B": more than 0, in the line precision. The server checks the movable quantity (422 PO_SPLIT_QTY_EXCEEDED).
  quantity: PurchaseQuantitySchema,
}).strict();

const SplitChargeSchema = z.object({
  charge_slug: z.string().trim().min(1).max(255),
  mode: z.enum(PURCHASE_SPLIT_CHARGE_MODE),
}).strict();

// The payment term row of PO B: the amend term row without `slug` (PO B has no term yet).
const SplitTermBSchema = z.object({
  amount: PurchasePositiveMoneySchema,
  due_date: zDate,
}).strict();

const SplitTermsBSchema = z.discriminatedUnion("mode", [
  z.object({ mode: z.literal("COPY_PATTERN") }).strict(),
  z.object({ mode: z.literal("MANUAL"), payment_terms: z.array(SplitTermBSchema).min(1, "Termin PO B wajib diisi").max(20, "Maksimal 20 termin pembayaran") }).strict(),
]);

// The unrefined fields (L397): a derived schema (pick, omit, extend) starts from this object and states its own refinement.
export const RequestPurchaseOrderAmendBaseSchema = z.object({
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
  payment_terms: z.array(AmendPaymentTermSchema).max(PURCHASE_ORDER_PAYMENT_TERM_LIMIT, `Maksimal ${PURCHASE_ORDER_PAYMENT_TERM_LIMIT} termin pembayaran`)
    .superRefine(uniqueBy((row) => row.slug, "slug", "Identitas termin pembayaran tidak boleh duplikat")).optional(),
  // No default: an omitted flag keeps its stored value (BR14).
  no_additional_charges: z.boolean().optional(),
  vat_exempt: z.boolean().optional(),
  // PU3 (BR24, BR28): a split of the open quantity. Absent = no split; `[]` is a 400. Only `split_lines` makes a request a split.
  split_lines: z.array(SplitLineSchema).min(1, "Pilih minimal 1 baris untuk PO B").max(100, "Maksimal 100 baris split")
    .superRefine(uniqueBy((row) => row.item_slug, "item_slug", "Item PO tidak boleh duplikat")).optional(),
  // Absent or `[]` = every FIXED charge stays on PO A. Only with `split_lines`.
  split_charges: z.array(SplitChargeSchema).max(20, "Maksimal 20 biaya tambahan")
    .superRefine(uniqueBy((row) => row.charge_slug, "charge_slug", "Biaya tidak boleh duplikat")).optional(),
  // Absent = { mode: COPY_PATTERN }. Only with `split_lines`.
  terms_b: SplitTermsBSchema.optional(),
}).strict();
export type RequestPurchaseOrderAmendBaseDTO = z.input<typeof RequestPurchaseOrderAmendBaseSchema>;

export const RequestPurchaseOrderAmendSchema = RequestPurchaseOrderAmendBaseSchema.superRefine((value, ctx) => {
  const changesPo = value.expected_delivery_date !== undefined || value.po_date !== undefined
    || value.po_number_change !== undefined || value.currency !== undefined || value.exchange_rate !== undefined
    || value.items !== undefined || value.charges !== undefined || value.payment_terms !== undefined
    || value.no_additional_charges !== undefined || value.vat_exempt !== undefined;
  const isSplit = value.split_lines !== undefined;
  if (!changesPo && !isSplit) ctx.addIssue({ code: "custom", path: [], message: "Minimal satu perubahan wajib diisi" });
  if (value.currency !== undefined && value.exchange_rate === undefined && value.expected_exchange_rate_history_id === undefined) {
    ctx.addIssue({ code: "custom", path: ["expected_exchange_rate_history_id"], message: "Snapshot kurs wajib dikirim saat mengganti mata uang" });
  }
  // ui.md U8: a split excludes every change field; the issue sits on `split_lines`.
  if (isSplit && (changesPo || value.expected_exchange_rate_history_id !== undefined)) {
    ctx.addIssue({ code: "custom", path: ["split_lines"], message: "Split tidak dapat digabung dengan perubahan PO lain" });
  }
  if (!isSplit && value.split_charges !== undefined) ctx.addIssue({ code: "custom", path: ["split_charges"], message: "Pilihan biaya hanya untuk split" });
  if (!isSplit && value.terms_b !== undefined) ctx.addIssue({ code: "custom", path: ["terms_b"], message: "Termin PO B hanya untuk split" });
});
export type RequestPurchaseOrderAmendDTO = z.input<typeof RequestPurchaseOrderAmendSchema>;

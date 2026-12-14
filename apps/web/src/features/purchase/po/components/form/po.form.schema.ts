import { z } from "zod";
import {
    PurchaseOrderChargeInputSchema,
    PurchaseOrderPaymentTermInputSchema,
    RequestPurchaseOrderSchema,
} from "@erp/shared/purchase/po/po.schema";
import { PurchaseChargeTreatmentEnumSchema } from "@erp/shared/enums";
import { UNIT_PRICE_DECIMALS } from "@erp/shared/lib/unit-price";

const numericText = (requiredMessage: string, decimals = 2) => z.string().trim().min(1, requiredMessage)
    .refine((value) => !value.includes(".") || value.split(".")[1]!.length <= decimals, `Maksimal ${decimals} angka desimal`);
const optionalNumericText = z.string().trim().optional();
const completeNumericText = /^(?:\d+(?:\.\d+)?|\.\d+)$/;
const sharedItem = RequestPurchaseOrderSchema.shape.items.unwrap().element;
const sharedAllocation = sharedItem.shape.allocations.element;

export const PurchaseOrderFormItemSchema = sharedItem.extend({
    // The shared schema has no message here, so Zod's English default would show.
    rm_slug: z.string().trim().min(1, "Bahan baku wajib dipilih").max(255),
    ordered_qty: numericText("Qty Pesan wajib diisi"),
    manual_qty: numericText("Manual Qty wajib diisi"),
    // A cleared textarea holds ""; toPurchaseOrderRequest sends it as null, so the form must not block that save.
    manual_reason: z.string().trim().max(500).nullable().optional(),
    unit_price: numericText("Harga Satuan wajib diisi", UNIT_PRICE_DECIMALS),
    // FE-only comparison baseline. It is populated from the selected
    // SupplierMaterial and intentionally omitted by toPurchaseOrderRequest.
    master_unit_price: numericText("Harga master tidak valid", UNIT_PRICE_DECIMALS).nullable().optional(),
    override_reason: z.string().trim().max(500).nullable().optional(),
    expected_delivery_date: z.string().nullable().optional(),
    allocations: z.array(sharedAllocation.extend({ allocated_qty: numericText("Alokasi wajib diisi") })).max(100),
    // FE-only: the paired FG of the line RM (Kertas Tester); it decides whether FG warehouses are offered.
    paired_fg: z.object({ code: z.string(), name: z.string() }).nullable().optional(),
    // FE-only: open Work Order quantity of the line (`item_extras[<item slug>].wo_open_qty`). A line with a Work Order
    // allocation whose quantity differs from it needs a reason (BR6). The server gate decides; this is the hint.
    wo_open_qty: z.number().nonnegative().nullable().optional(),
});

// Zod refined objects cannot be extended, while these form fields intentionally
// replace canonical numbers with text inputs. Reuse the canonical shape without
// copying its fields, then apply the FE-only representation.
const purchaseOrderChargeFormBase = z.object(PurchaseOrderChargeInputSchema.shape);
export const PurchaseOrderFormChargeSchema = purchaseOrderChargeFormBase.extend({
    percent_value: optionalNumericText,
    fixed_amount: optionalNumericText,
    // FE-only: treatment of the chosen category, so the Non-PPN switch can see an INPUT_VAT charge. Never sent.
    treatment: PurchaseChargeTreatmentEnumSchema.nullable().optional(),
});

export const PurchaseOrderFormPaymentTermSchema = PurchaseOrderPaymentTermInputSchema.extend({
    percent_of_total: numericText("Persentase wajib diisi"),
    due_date: z.string().min(1, "Tanggal jatuh tempo wajib diisi"),
});

/** Given terms must total exactly 100%. A term with a text that is not a number is left to the converter. */
export function refineTermsTotal(terms: z.input<typeof PurchaseOrderFormPaymentTermSchema>[] | undefined, ctx: z.RefinementCtx): void {
    if (!terms?.length || !terms.every((term) => completeNumericText.test(term.percent_of_total))) return;
    const total = terms.reduce((sum, term) => sum + Math.round(Number(term.percent_of_total) * 100), 0);
    if (total !== 10000) ctx.addIssue({ code: "custom", path: ["payment_terms"], message: "Total persentase termin pembayaran harus tepat 100%" });
}

export const PurchaseOrderFormSchema = RequestPurchaseOrderSchema.extend({
    supplier_slug: z.string().trim().min(1, "Supplier wajib dipilih").max(255).optional(),
    po_date: z.string().min(1, "Tanggal PO wajib diisi"),
    expected_delivery_date: z.string().nullable().optional(),
    exchange_rate: optionalNumericText,
    exchange_rate_date: z.string().nullable().optional(),
    items: z.array(PurchaseOrderFormItemSchema).min(1).max(100),
    charges: z.array(PurchaseOrderFormChargeSchema).max(20).optional(),
    payment_terms: z.array(PurchaseOrderFormPaymentTermSchema).max(20).optional(),
    // FE-only baseline: the supplier's currency (the default of a new PO, BR9). It drives only the currency notice;
    // toPurchaseOrderRequest builds fields explicitly, so it is never sent.
    supplier_currency: RequestPurchaseOrderSchema.shape.currency,
}).superRefine((value, ctx) => {
    const seenRmSlugs = new Set<string>();
    value.items.forEach((item, index) => {
        if (seenRmSlugs.has(item.rm_slug)) ctx.addIssue({ code: "custom", path: ["items", index, "rm_slug"], message: "Raw Material tidak boleh duplikat dalam satu PO" });
        seenRmSlugs.add(item.rm_slug);
        // A WO quantity difference needs only `manual_reason` (BR6, server gate); `override_reason` is for a price.
        // Hotfix 2026-11-04 (user decision): `override_reason` is temporarily optional, for a price override and a currency mismatch.
        // BR7: `sync_master_price` is allowed on a currency mismatch; the link takes the PO currency with the price.
    });
    if (value.currency && value.currency !== "IDR") {
        if (!value.exchange_rate || !completeNumericText.test(value.exchange_rate)) ctx.addIssue({ code: "custom", path: ["exchange_rate"], message: "Kurs wajib diisi untuk supplier non-IDR" });
        if (!value.exchange_rate_date) ctx.addIssue({ code: "custom", path: ["exchange_rate_date"], message: "Tanggal kurs wajib diisi untuk supplier non-IDR" });
    }
    refineTermsTotal(value.payment_terms, ctx);
});

export type PurchaseOrderFormValues = z.input<typeof PurchaseOrderFormSchema>;

/** The fields of the financials sheet. The charge and term editors read only these, so they work in a form of this shape too. */
export type PoFinancialsFormValues = Pick<PurchaseOrderFormValues, "charges" | "payment_terms" | "no_additional_charges" | "vat_exempt">;

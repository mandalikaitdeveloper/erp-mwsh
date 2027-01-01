import { z } from "zod";
import {
    PurchaseOrderChargeInputSchema,
    PurchaseOrderPaymentTermInputSchema,
    RequestPurchaseOrderSchema,
} from "@erp/shared/purchase/po/po.schema";
import { PurchaseChargeTreatmentEnumSchema, RM_WORK_ORDER_PRIORITY } from "@erp/shared/enums";
import { UNIT_PRICE_DECIMALS } from "@erp/shared/lib/unit-price";

const numericText = (requiredMessage: string, decimals = 2) => z.string().trim().min(1, requiredMessage)
    .refine((value) => !value.includes(".") || value.split(".")[1]!.length <= decimals, `Maksimal ${decimals} angka desimal`);
const optionalNumericText = z.string().trim().optional();
/** A decimal text that may stay empty; a given text keeps the decimal bound. */
const optionalDecimalText = (decimals = 2) => z.string().trim()
    .refine((value) => !value.includes(".") || value.split(".")[1]!.length <= decimals, `Maksimal ${decimals} angka desimal`);
/** A number text that a save accepts: plain decimals, no sign and no exponent. */
export const completeNumericText = /^(?:\d+(?:\.\d+)?|\.\d+)$/;
const sharedItem = RequestPurchaseOrderSchema.shape.items.unwrap().element;
const sharedAllocation = sharedItem.shape.allocations.element;

export const PurchaseOrderFormItemSchema = sharedItem.extend({
    // BR8: a draft save does not block on a row without an item or unit. The server answers 400 on that row and the page
    // keeps every typed value; "" and 0 mean "not chosen yet".
    item_id: z.string().trim().max(255),
    // BR6: the line unit is the item unit or a unit of its conversion; 0 is "not chosen yet".
    unit_id: z.number().int().nonnegative(),
    // FE-only: the name of the line unit, for the summary and the stale-draft review. Never sent.
    unit_name: z.string().nullable().optional(),
    // BR8: quantity and price may stay empty on a draft; the submit gate reports them.
    ordered_qty: optionalDecimalText(),
    manual_qty: optionalDecimalText(),
    // A cleared textarea holds ""; toPurchaseOrderRequest sends it as null, so the form must not block that save.
    manual_reason: z.string().trim().max(500).nullable().optional(),
    unit_price: optionalDecimalText(UNIT_PRICE_DECIMALS),
    // BR19: the Priority of a manual line. A line with a Work Order allocation shows its snapshot and never sends it.
    priority: z.enum(RM_WORK_ORDER_PRIORITY).nullable().optional(),
    // FE-only: the active allocated quantity of the line (`line_details[<slug>].allocated_qty`); null without allocation. Drives the BR6 warning.
    allocated_qty: z.number().nonnegative().nullable().optional(),
    // FE-only comparison baseline. It is populated from the selected
    // SupplierMaterial and intentionally omitted by toPurchaseOrderRequest.
    master_unit_price: numericText("Harga master tidak valid", UNIT_PRICE_DECIMALS).nullable().optional(),
    override_reason: z.string().trim().max(500).nullable().optional(),
    expected_delivery_date: z.string().nullable().optional(),
    allocations: z.array(sharedAllocation.extend({ allocated_qty: numericText("Alokasi wajib diisi") })).max(100),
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

// po-date-lock BR2: the server sets the PO date, so the form holds no `po_date`.
export const PurchaseOrderFormSchema = RequestPurchaseOrderSchema.omit({ po_date: true }).extend({
    // BR8: the server answers 400 on `supplier_slug` of a draft save without a supplier; the page keeps the typed values.
    supplier_slug: z.string().trim().max(255).optional(),
    expected_delivery_date: z.string().nullable().optional(),
    exchange_rate: optionalNumericText,
    exchange_rate_date: z.string().nullable().optional(),
    // BR8: a draft holds 0 to 100 lines.
    items: z.array(PurchaseOrderFormItemSchema).max(100),
    charges: z.array(PurchaseOrderFormChargeSchema).max(20).optional(),
    payment_terms: z.array(PurchaseOrderFormPaymentTermSchema).max(20).optional(),
    // FE-only baseline: the supplier's currency (the default of a new PO, BR9). It drives only the currency notice;
    // toPurchaseOrderRequest builds fields explicitly, so it is never sent.
    supplier_currency: RequestPurchaseOrderSchema.shape.currency,
    // Edit mode only: the optional reason of the history row (BR13). The server trims it and stores an empty text as null.
    change_reason: z.string().max(500, "Alasan perubahan maksimal 500 karakter").nullable().optional(),
}).superRefine((value, ctx) => {
    // BR7: one line per item and unit; one item in two units is two lines.
    const seenItemUnits = new Set<string>();
    value.items.forEach((item, index) => {
        const key = `${item.item_id}:${item.unit_id}`;
        if (item.item_id !== "" && item.unit_id > 0) {
            if (seenItemUnits.has(key)) ctx.addIssue({ code: "custom", path: ["items", index, "unit_id"], message: "Item dengan satuan yang sama tidak boleh duplikat dalam satu PO" });
            seenItemUnits.add(key);
        }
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

import { z } from "zod";
import {
    PurchaseOrderChargeInputSchema,
    PurchaseOrderPaymentTermInputSchema,
    RequestPurchaseOrderSchema,
} from "@erp/shared/purchase/po/po.schema";

// The wire contract keeps the per-item shape inline, so unwrap it from `items`.
const SharedPurchaseOrderItemSchema = RequestPurchaseOrderSchema.shape.items.unwrap().element;
const numberText = z.preprocess((value) => typeof value === "string" ? (value.trim() ? Number(value) : undefined) : value, z.number());
export const PurchaseOrderFormChargeSchema = z.object({
    label: z.string().trim().min(1, "Label biaya wajib diisi").max(120),
    charge_type: z.enum(["PERCENT", "FIXED"]),
    percent_value: numberText.optional(),
    fixed_amount: numberText.optional(),
});
export const PurchaseOrderFormPaymentTermSchema = z.object({
    slug: z.string().optional(), percent_of_total: numberText,
    due_date: z.string().min(1, "Tanggal jatuh tempo wajib diisi"),
});

export const PurchaseOrderFormItemSchema =
    SharedPurchaseOrderItemSchema.extend({
        ordered_qty: z.preprocess(
            (value) => value === null || value === "" ? undefined : value,
            z.number({ error: "Qty Order wajib diisi" }).pipe(SharedPurchaseOrderItemSchema.shape.ordered_qty),
        ),
        unit_price: z.preprocess(
            (value) => value === null || value === "" ? undefined : value,
            z.number({ error: "Harga Satuan wajib diisi" }).pipe(SharedPurchaseOrderItemSchema.shape.unit_price),
        ),
        override_reason: z.preprocess(
            (value) => typeof value === "string" ? value.trim() || null : value,
            z.string().min(1, "Alasan override wajib diisi").nullable().optional(),
        ),
    });

export const PurchaseOrderFormSchema = RequestPurchaseOrderSchema.extend({
    items: z.array(PurchaseOrderFormItemSchema).min(1).max(100),
    charges: z.array(PurchaseOrderFormChargeSchema).max(20).optional(),
    payment_terms: z.array(PurchaseOrderFormPaymentTermSchema).max(20).optional(),
}).superRefine((value, ctx) => {
    const seenRmSlugs = new Set<string>();
    value.items.forEach((item, index) => {
        if (seenRmSlugs.has(item.rm_slug)) {
            ctx.addIssue({
                code: "custom",
                path: ["items", index, "rm_slug"],
                message: "Raw Material tidak boleh duplikat dalam satu PO",
            });
        }
        seenRmSlugs.add(item.rm_slug);

        const allocated = item.allocations.reduce(
            (sum, allocation) => sum + allocation.allocated_qty,
            0,
        );
        if (item.ordered_qty < allocated) {
            ctx.addIssue({
                code: "custom",
                path: ["items", index, "ordered_qty"],
                message: "Qty Order tidak boleh lebih kecil dari total alokasi Work Order",
            });
        }
        const changed = item.allocations.length > 0 && item.ordered_qty !== allocated;
        if (changed && !(item.override_reason ?? "").trim()) {
            ctx.addIssue({
                code: "custom",
                path: ["items", index, "override_reason"],
                message: "Alasan override wajib diisi",
            });
        }
    });

    // Client-side mirror of the server's non-IDR rule (spec §9.2): the server
    // fixes IDR to rate=1/date=null unconditionally and otherwise requires a
    // client-supplied rate, so a non-IDR supplier must always carry a rate +
    // date here — every draft save (create/replace) resends both, there is no
    // server-side carry-forward for drafts.
    if (value.currency && value.currency !== "IDR") {
        if (value.exchange_rate === undefined) {
            ctx.addIssue({
                code: "custom",
                path: ["exchange_rate"],
                message: "Kurs wajib diisi untuk supplier non-IDR",
            });
        }
        if (!value.exchange_rate_date) {
            ctx.addIssue({
                code: "custom",
                path: ["exchange_rate_date"],
                message: "Tanggal kurs wajib diisi untuk supplier non-IDR",
            });
        }
    }
    if (value.charges?.length) {
        value.charges.forEach((charge, index) => {
            const result = PurchaseOrderChargeInputSchema.safeParse(charge);
            if (!result.success) for (const issue of result.error.issues) {
                ctx.addIssue({ code: "custom", path: ["charges", index, ...issue.path], message: issue.message });
            }
        });
    }
    if (value.payment_terms?.length) {
        const total = value.payment_terms.reduce((sum, term) => sum + Math.round(term.percent_of_total * 100), 0);
        if (total !== 10000) ctx.addIssue({ code: "custom", path: ["payment_terms"], message: "Total persentase termin pembayaran harus tepat 100%" });
        value.payment_terms.forEach((term, index) => {
            const result = PurchaseOrderPaymentTermInputSchema.safeParse(term);
            if (!result.success) for (const issue of result.error.issues) {
                ctx.addIssue({ code: "custom", path: ["payment_terms", index, ...issue.path], message: issue.message });
            }
        });
    }
});

export type PurchaseOrderFormValues = z.input<typeof PurchaseOrderFormSchema>;
export type PurchaseOrderFormOutput = z.output<typeof PurchaseOrderFormSchema>;

import { z } from "zod";
import { RequestPurchaseOrderSchema } from "@erp/shared/purchase/po/po.schema";

// The wire contract keeps the per-item shape inline, so unwrap it from
// `items` (array -> element) to add the form-only override flags.
const SharedPurchaseOrderItemSchema = RequestPurchaseOrderSchema.shape.items.unwrap().element;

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
        supplier_overridden: z.boolean(),
        price_overridden: z.boolean(),
    });

export const PurchaseOrderFormSchema = RequestPurchaseOrderSchema.extend({
    items: z.array(PurchaseOrderFormItemSchema).min(1).max(100),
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
        const changed = item.supplier_overridden
            || item.price_overridden
            || (item.allocations.length > 0 && item.ordered_qty !== allocated);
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
});

export type PurchaseOrderFormValues = z.input<typeof PurchaseOrderFormSchema>;
export type PurchaseOrderFormOutput = z.output<typeof PurchaseOrderFormSchema>;

import { describe, expect, test } from "vitest";
import { diffDraftValues } from "@/features/purchase/po/components/form/po-draft-diff";
import type { PurchaseOrderFormValues } from "@/features/purchase/po/components/form/po.form.schema";

const base = (over: Partial<PurchaseOrderFormValues> = {}): PurchaseOrderFormValues => ({
    supplier_slug: "sup-a", destination_warehouse_slug: "wh-1", po_date: "2026-11-19", notes: null, currency: "IDR",
    items: [{ rm_slug: "kertas", ordered_qty: "10", manual_qty: "0", unit_price: "1000", sync_master_price: false, allocations: [] }],
    charges: [], payment_terms: [], ...over,
} as PurchaseOrderFormValues);

describe("diffDraftValues (unsaved edits kept for review)", () => {
    test("equal values have no difference", () => {
        expect(diffDraftValues(base(), base())).toEqual([]);
    });

    test("names each changed header field with both values", () => {
        const diff = diffDraftValues(base({ po_date: "2026-11-25", notes: "Segera" }), base());
        expect(diff).toEqual([
            { label: "Tanggal PO", mine: "2026-11-25", saved: "2026-11-19" },
            { label: "Catatan", mine: "Segera", saved: "-" },
        ]);
    });

    test("compares lines by material, not by position", () => {
        const mine = base({ items: [
            { rm_slug: "lem", ordered_qty: "5", manual_qty: "0", unit_price: "200", sync_master_price: false, allocations: [] },
            { rm_slug: "kertas", ordered_qty: "12", manual_qty: "0", unit_price: "1000", sync_master_price: false, allocations: [] },
        ] } as Partial<PurchaseOrderFormValues>);
        const diff = diffDraftValues(mine, base());
        expect(diff).toContainEqual({ label: "Qty Pesan · kertas", mine: "12", saved: "10" });
        expect(diff).toContainEqual({ label: "Material ditambahkan · lem", mine: "5", saved: "-" });
        expect(diff.some((row) => row.label.startsWith("Harga"))).toBe(false);
    });

    test("reports a removed material and a changed count of charges and terms", () => {
        const mine = base({ items: [], charges: [{ label: "Ongkir", charge_type: "FIXED", percent_value: "", fixed_amount: "100", category_slug: "ongkir" }] } as Partial<PurchaseOrderFormValues>);
        const diff = diffDraftValues(mine, base());
        expect(diff).toContainEqual({ label: "Material dihapus · kertas", mine: "-", saved: "10" });
        expect(diff).toContainEqual({ label: "Jumlah biaya", mine: "1", saved: "0" });
    });
});

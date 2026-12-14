import { describe, expect, test } from "vitest";
import { diffDraftValues } from "@/features/purchase/po/components/form/po-draft-diff";
import type { PurchaseOrderFormValues } from "@/features/purchase/po/components/form/po.form.schema";

const base = (over: Partial<PurchaseOrderFormValues> = {}): PurchaseOrderFormValues => ({
    supplier_slug: "sup-a", po_date: "2026-11-19", notes: null, currency: "IDR",
    items: [{ item_id: "kertas", unit_id: 11, ordered_qty: "10", manual_qty: "0", unit_price: "1000", sync_master_price: false, allocations: [] }],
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
            { item_id: "lem", unit_id: 11, ordered_qty: "5", manual_qty: "0", unit_price: "200", sync_master_price: false, allocations: [] },
            { item_id: "kertas", unit_id: 11, ordered_qty: "12", manual_qty: "0", unit_price: "1000", sync_master_price: false, allocations: [] },
        ] } as Partial<PurchaseOrderFormValues>);
        const diff = diffDraftValues(mine, base());
        expect(diff).toContainEqual({ label: "Qty Pesan · kertas", mine: "12", saved: "10" });
        expect(diff).toContainEqual({ label: "Item ditambahkan · lem", mine: "Qty 5 · Harga 200", saved: "-" });
        expect(diff.some((row) => row.label.startsWith("Harga"))).toBe(false);
    });

    test("reports a removed material and a changed count of charges and terms", () => {
        const mine = base({ items: [], charges: [{ label: "Ongkir", charge_type: "FIXED", percent_value: "", fixed_amount: "100", category_slug: "ongkir" }] } as Partial<PurchaseOrderFormValues>);
        const diff = diffDraftValues(mine, base());
        expect(diff).toContainEqual({ label: "Item dihapus · kertas", mine: "-", saved: "Qty 10 · Harga 1000" });
        expect(diff).toContainEqual({ label: "Biaya 1", mine: "Ongkir · FIXED · - · 100 · ongkir", saved: "-" });
    });
});

describe("diffDraftValues never loses an edited value silently", () => {
    const line = (over: Record<string, unknown> = {}) => ({ item_id: "kertas", unit_id: 11, ordered_qty: "10", manual_qty: "0", unit_price: "1000", sync_master_price: false, allocations: [], ...over });
    const charge = (over: Record<string, unknown> = {}) => ({ label: "Ongkir", charge_type: "FIXED", percent_value: "", fixed_amount: "100", category_slug: "ongkir", ...over });
    const term = (over: Record<string, unknown> = {}) => ({ percent_of_total: "100", due_date: "2026-12-15", ...over });
    const withBase = (over: Partial<PurchaseOrderFormValues> = {}) => base({ charges: [charge()], payment_terms: [term()], exchange_rate_date: "2026-11-01", exchange_rate: "16000", no_additional_charges: false, vat_exempt: false, ...over } as Partial<PurchaseOrderFormValues>);

    test.each([
        ["a charge amount at the same count", { charges: [charge({ fixed_amount: "250" })] }],
        ["a charge label", { charges: [charge({ label: "Bongkar" })] }],
        ["a charge treatment", { charges: [charge({ treatment: "INPUT_VAT" })] }],
        ["a charge category", { charges: [charge({ category_slug: "asuransi" })] }],
        ["a term percent", { payment_terms: [term({ percent_of_total: "50" })] }],
        ["a term due date", { payment_terms: [term({ due_date: "2027-01-10" })] }],
        ["the rate date", { exchange_rate_date: "2026-11-05" }],
        ["the rate", { exchange_rate: "16500" }],
        ["the no-charges flag", { no_additional_charges: true }],
        ["the VAT-exempt flag", { vat_exempt: true }],
        ["a line manual quantity", { items: [line({ manual_qty: "3" })] }],
        ["a line reason", { items: [line({ manual_reason: "Stok menipis" })] }],
        ["a line override reason", { items: [line({ override_reason: "Harga promo" })] }],
        ["a line delivery date", { items: [line({ expected_delivery_date: "2026-12-01" })] }],
        ["a line note", { items: [line({ notes: "Fragile" })] }],
        ["the master price sync flag", { items: [line({ sync_master_price: true })] }],
        ["a WO allocation", { items: [line({ allocations: [{ work_order_id: 7, allocated_qty: "10" }] })] }],
    ] as const)("reports %s", (_, change) => {
        const diff = diffDraftValues(withBase(change as Partial<PurchaseOrderFormValues>), withBase());
        expect(diff.length).toBeGreaterThan(0);
    });

    test("names the changed charge and term by its position, with both sides readable", () => {
        const diff = diffDraftValues(withBase({ charges: [charge({ fixed_amount: "250" })] } as Partial<PurchaseOrderFormValues>), withBase());
        expect(diff).toEqual([{ label: "Biaya 1", mine: "Ongkir · FIXED · - · 250 · ongkir", saved: "Ongkir · FIXED · - · 100 · ongkir" }]);
    });

    test("tells apart several lines that share an empty or repeated material key", () => {
        const mine = base({ items: [line({ item_id: "", unit_id: 11, ordered_qty: "1" }), line({ item_id: "", unit_id: 11, ordered_qty: "2" }), line({ item_id: "kertas", unit_id: 11, ordered_qty: "11" }), line({ item_id: "kertas", unit_id: 11, ordered_qty: "12" })] } as Partial<PurchaseOrderFormValues>);
        const saved = base({ items: [line({ item_id: "kertas", unit_id: 11, ordered_qty: "10" }), line({ item_id: "kertas", unit_id: 11, ordered_qty: "10" })] } as Partial<PurchaseOrderFormValues>);
        const labels = diffDraftValues(mine, saved).map((row) => row.label);
        expect(labels).toContain("Qty Pesan · kertas (1)");
        expect(labels).toContain("Qty Pesan · kertas (2)");
        expect(labels).toContain("Baris baru 1 ditambahkan");
        expect(labels).toContain("Baris baru 2 ditambahkan");
    });

    test("an added or removed material keeps every value the buyer entered visible", () => {
        const added = line({ item_id: "lem", unit_id: 11, ordered_qty: "5", unit_price: "200", manual_qty: "2", manual_reason: "Stok menipis", override_reason: "Promo", expected_delivery_date: "2026-12-01", notes: "Fragile", sync_master_price: true, allocations: [{ work_order_id: 7, allocated_qty: "5" }] });
        const diff = diffDraftValues(base({ items: [line(), added] } as Partial<PurchaseOrderFormValues>), base());
        expect(diff).toEqual([{
            label: "Item ditambahkan · lem",
            mine: "Qty 5 · Harga 200 · Qty manual 2 · Catatan qty: Stok menipis · Catatan harga: Promo · Kirim 2026-12-01 · Catatan: Fragile · Sinkron harga master · WO #7: 5",
            saved: "-",
        }]);
        const removed = diffDraftValues(base({ items: [line()] } as Partial<PurchaseOrderFormValues>), base({ items: [line(), added] } as Partial<PurchaseOrderFormValues>));
        expect(removed[0]?.saved).toContain("Harga 200");
        expect(removed[0]?.saved).toContain("Catatan qty: Stok menipis");
    });

    test("BR6: a changed line unit shows as a Satuan row, not as a removed and an added line", () => {
        const roll = { unit_id: 12, unit_name: "ROLL" };
        const pcs = { unit_id: 11, unit_name: "PCS" };
        const diff = diffDraftValues(
            base({ items: [line(roll)] } as Partial<PurchaseOrderFormValues>),
            base({ items: [line(pcs)] } as Partial<PurchaseOrderFormValues>),
        );
        expect(diff).toEqual([{ label: "Satuan · kertas", mine: "ROLL", saved: "PCS" }]);
    });

    test("a new line shows the unit name beside its quantity", () => {
        const diff = diffDraftValues(base({ items: [line(), line({ item_id: "lem", unit_id: 12, unit_name: "ROLL", ordered_qty: "3", unit_price: "100" })] } as Partial<PurchaseOrderFormValues>), base());
        expect(diff).toContainEqual({ label: "Item ditambahkan · lem", mine: "Qty 3 ROLL · Harga 100", saved: "-" });
    });

    test("a new line with no material yet still shows what was typed", () => {
        const diff = diffDraftValues(base({ items: [line(), line({ item_id: "", unit_id: 11, ordered_qty: "3", unit_price: "50" })] } as Partial<PurchaseOrderFormValues>), base());
        expect(diff).toContainEqual({ label: "Baris baru 1 ditambahkan", mine: "Qty 3 · Harga 50", saved: "-" });
    });

    test("uses readable labels for supplier and material when given", () => {
        const labels = { supplier: { "sup-a": "SUP-A - Supplier A", "sup-b": "SUP-B - Supplier B" }, item: { kertas: "Kertas A4", lem: "Lem" } };
        const mine = base({ supplier_slug: "sup-b", items: [line({ item_id: "lem", unit_id: 11, ordered_qty: "5" })] } as Partial<PurchaseOrderFormValues>);
        const diff = diffDraftValues(mine, base(), labels);
        expect(diff).toContainEqual({ label: "Supplier", mine: "SUP-B - Supplier B", saved: "SUP-A - Supplier A" });
        expect(diff.some((row) => row.label === "Gudang Tujuan")).toBe(false);
        expect(diff).toContainEqual({ label: "Item ditambahkan · Lem", mine: "Qty 5 · Harga 1000", saved: "-" });
        expect(diff).toContainEqual({ label: "Item dihapus · Kertas A4", mine: "-", saved: "Qty 10 · Harga 1000" });
    });
});

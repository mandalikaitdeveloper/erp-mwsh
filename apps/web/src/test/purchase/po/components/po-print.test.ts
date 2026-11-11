import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { describe, expect, test, vi } from "vitest";
import { printPurchaseOrder } from "@/features/purchase/po/components/po-print";
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import { buildPurchaseOrder, WO_SINGLE_APPROVAL_FIELDS } from "../fixtures";

vi.mock("@/lib/brand", () => ({ brand: { name: "Brand <Uji> & Co" } }));

const mockPo: ResponsePurchaseOrderDTO = {
    ...WO_SINGLE_APPROVAL_FIELDS,
    slug: "po-a",
    po_number: "PO-202609-0001",
    supplier: { slug: "sup-a", code: "SUP-A", name: "Supplier Aroma" },
    category: "LOCAL",
    source: "MANUAL",
    status: "ORDERED",
    currency: "USD",
    exchange_rate: 16000,
    exchange_rate_date: new Date("2026-09-01T00:00:00.000Z"), exchange_rate_history_id: null, rate_locked: false,
    version: 2,
    po_date: new Date("2026-09-01T00:00:00.000Z"),
    expected_delivery_date: new Date("2026-09-10T00:00:00.000Z"),
    notes: "Kirim pagi hari",
    total_amount: 500,
    total_amount_idr: 8_000_000, supplier_payable_amount: 500, supplier_payable_amount_idr: 8_000_000,
    subtotal_amount: 500,
    subtotal_amount_idr: 8_000_000,
    payment_status: "UNPAID",
    ordered_by: "buyer@test.local",
    ordered_at: new Date("2026-09-01T00:00:00.000Z"),
    cancelled_by: null,
    cancelled_at: null,
    created_by: "buyer@test.local",
    updated_by: "buyer@test.local",
    created_at: new Date("2026-09-01T00:00:00.000Z"),
    updated_at: new Date("2026-09-01T00:00:00.000Z"),
    item_count: 1,
    ordered_qty: 5,
    net_received_qty: 0,
    missing_qty: 0,
    cancelled_qty: 0,
    open_qty: 5,
    items: [{
        slug: "item-1",
        rm: { slug: "rm-a", code: "RM-A", name: "Rose Absolute", uom: "KG" },
        ordered_qty: 5,
        net_received_qty: 0,
        missing_qty: 0,
        cancelled_qty: 0,
        open_qty: 5,
        manual_qty: 0,
        unit_price: 100, unit_price_idr: 100,
        line_total: 500,
        line_total_idr: 8_000_000,
        expected_delivery_date: null,
        estimated_arrival_date: new Date("2026-09-10T00:00:00.000Z"),
        notes: null,
        override_reason: null,
        allocations: [],
    }],
    charges: [{
        slug: "charge-1",
        label: "PPN",
        charge_type: "PERCENT",
        percent_value: 11,
        category: { slug: "legacy-other", name: "Biaya lain (legacy)" },
        treatment: "LANDED_COST",
        billed_by: "SUPPLIER",
        amount: 55,
        amount_idr: 880_000,
    }],
    payment_terms: [{
        slug: "term-1",
        percent_of_total: 100,
        due_date: new Date("2026-09-30T00:00:00.000Z"),
        amount: 500,
        amount_idr: 8_000_000,
        status: "UNPAID",
        paid_at: null,
    }],
};

function mockPopup() {
    let writtenHtml = "";
    const mockWin = {
        document: {
            open: vi.fn(),
            write: vi.fn((html: string) => { writtenHtml = html; }),
            close: vi.fn(),
        },
    };
    const originalOpen = globalThis.window?.open;
    if (!globalThis.window) (globalThis as any).window = {};
    globalThis.window.open = vi.fn().mockReturnValue(mockWin) as any;
    return { mockWin, getHtml: () => writtenHtml, restore: () => { if (originalOpen) globalThis.window.open = originalOpen; } };
}

describe("po-print (Purchase Order document print)", () => {
    test("returns false when the popup is blocked", () => {
        const originalOpen = globalThis.window?.open;
        if (!globalThis.window) (globalThis as any).window = {};
        globalThis.window.open = vi.fn().mockReturnValue(null) as any;

        expect(printPurchaseOrder(mockPo)).toBe(false);

        if (originalOpen) globalThis.window.open = originalOpen;
    });

    test("opens window and writes the PO document with header, items, total, and signatures", () => {
        const { mockWin, getHtml, restore } = mockPopup();

        const result = printPurchaseOrder(mockPo);
        expect(result).toBe(true);
        expect(mockWin.document.open).toHaveBeenCalled();
        expect(mockWin.document.write).toHaveBeenCalled();
        expect(mockWin.document.close).toHaveBeenCalled();

        const html = getHtml();
        expect(html).toContain("Pesanan Pembelian (PO) - Brand &lt;Uji&gt; &amp; Co");
        expect(html).toContain("Brand &lt;Uji&gt; &amp; Co - AUTO GENERATED");
        expect(html).not.toContain("<Uji>");
        expect(html).toContain("PO-202609-0001");
        expect(html).toContain("Supplier Aroma");
        expect(html).toContain("Rose Absolute");
        expect(html).toContain("Dipesan");
        expect(html).toContain("TOTAL");
        expect(html).toContain("Biaya Tambahan");
        expect(html).toContain("PPN");
        expect(html).toContain("Termin Pembayaran");
        expect(html).toContain("Jatuh Tempo");
        expect(html).toContain("Subtotal IDR");
        expect(html).toContain("Dibuat Oleh:");
        expect(html).toContain("( Pembelian )");
        expect(html).toContain("Disetujui Oleh:");
        expect(html).toContain("( Direktur / COO )");

        restore();
    });

    test("prints a 4-decimal unit price in full", () => {
        const { getHtml, restore } = mockPopup();
        printPurchaseOrder({ ...mockPo, items: mockPo.items?.map((item) => ({ ...item, unit_price: 0.0035 })) });
        const html = getHtml();
        restore();
        expect(html).toContain("$0,0035");
    });

    test("prints manual_reason from item_extras matched by item slug, HTML-escaped (AC30)", () => {
        const { getHtml, restore } = mockPopup();
        printPurchaseOrder({
            ...mockPo,
            item_extras: {
                "item-1": { manual_reason: "Stok <b>aman</b> & \"tambah\"", wo_open_qty: null },
                "other-item": { manual_reason: "Alasan baris lain", wo_open_qty: null },
            },
        });
        const html = getHtml();
        restore();
        expect(html).toContain("Alasan: Stok &lt;b&gt;aman&lt;/b&gt; &amp; &quot;tambah&quot;");
        expect(html).not.toContain("<b>aman</b>");
        expect(html).not.toContain("Alasan baris lain");
    });

    test("prints no reason line when item_extras is missing or the reason is null", () => {
        const { getHtml, restore } = mockPopup();
        printPurchaseOrder({ ...mockPo, item_extras: { "item-1": { manual_reason: null, wo_open_qty: 5 } } });
        const withNull = getHtml();
        printPurchaseOrder({ ...mockPo, item_extras: null });
        const withoutExtras = getHtml();
        restore();
        expect(withNull).not.toContain("Alasan:");
        expect(withoutExtras).not.toContain("Alasan:");
    });

    // po-discount AC17: the discount line shows a minus amount and TOTAL equals the supplier payable.
    describe("discount (AC17)", () => {
        const discountPo = (currency: "IDR" | "USD" = "IDR") => {
            const rate = currency === "IDR" ? 1 : 16_000;
            const po = buildPurchaseOrder({
                status: "ORDERED", currency, items: [{ rmSlug: "a", qty: 1, price: 1000 }],
                payment_terms: [{ percent_of_total: 100, due_date: "2026-12-01" }],
                charges: [
                    { label: "Diskon <promo>", charge_type: "PERCENT", percent_value: 10, amount: 100, billed_by: "SUPPLIER", treatment: "DISCOUNT", category: { slug: "diskon", name: "Diskon" } },
                    { label: "PPN", charge_type: "PERCENT", percent_value: 11, amount: 99, billed_by: "SUPPLIER", treatment: "INPUT_VAT", category: { slug: "ppn", name: "PPN" } },
                ],
                charge_discount: { amount: 100, amount_idr: 100 * rate },
                supplier_payable_amount: 999,
            });
            return { ...po, exchange_rate: rate, subtotal_amount: 1000, subtotal_amount_idr: 1000 * rate, supplier_payable_amount_idr: 999 * rate, total_amount: 999, total_amount_idr: 999 * rate };
        };
        const html = (po: ResponsePurchaseOrderDTO) => {
            const { getHtml, restore } = mockPopup();
            printPurchaseOrder(po);
            const written = getHtml();
            restore();
            return written;
        };

        test("prints the Diskon line from charge_discount with a minus amount, before the TOTAL", () => {
            const out = html(discountPo());
            expect(out).toContain('<td colspan="6" class="total-label">DISKON</td><td class="num">− Rp100</td>');
            expect(out.indexOf(">DISKON<")).toBeLessThan(out.indexOf("TOTAL TAGIHAN SUPPLIER"));
            expect(out).toContain('<td colspan="6" class="total-label">SUBTOTAL BARANG</td><td class="num">Rp1.000</td>');
        });

        test("TOTAL equals the supplier payable", () => {
            expect(html(discountPo())).toContain('<td colspan="6" class="total-label">TOTAL TAGIHAN SUPPLIER</td>\n                <td class="num">Rp999</td>');
        });

        test("lists the discount row of Biaya Tambahan with a minus amount, escaped; another row has none", () => {
            const out = html(discountPo());
            expect(out).toContain("<td>Diskon &lt;promo&gt;</td>");
            expect(out).toContain('<td class="num">10%</td><td class="num">− Rp100</td></tr>');
            expect(out).toContain('<td class="num">11%</td><td class="num">Rp99</td></tr>');
            expect(out).not.toContain("<promo>");
        });

        test("prints the IDR equivalent of the discount for a foreign currency", () => {
            const out = html(discountPo("USD"));
            expect(out).toContain('<td class="num">− $100,00</td><td class="num">− Rp1.600.000</td>');
            expect(out).toContain('<td class="num">Rp15.984.000</td>');
        });

        test("prints no Diskon or Subtotal Barang line for a PO without charge_discount", () => {
            const out = html(mockPo);
            expect(out).not.toContain("DISKON");
            expect(out).not.toContain("SUBTOTAL BARANG");
        });

        // Visual evidence for the plan review: the HTML of a PO with a discount, in /tmp/po-discount/.
        test("writes the print HTML of a PO with a discount to /tmp/po-discount/po-print-discount.html", () => {
            const out = html(discountPo());
            mkdirSync("/tmp/po-discount", { recursive: true });
            writeFileSync("/tmp/po-discount/po-print-discount.html", out);
            expect(readFileSync("/tmp/po-discount/po-print-discount.html", "utf8")).toContain("− Rp100");
        });
    });

    test("omits the IDR column for an IDR-denominated PO", () => {
        const idrPo = { ...mockPo, currency: "IDR" as const };
        const { getHtml, restore } = mockPopup();

        printPurchaseOrder(idrPo);
        expect(getHtml()).not.toContain("Subtotal IDR");

        restore();
    });
    test("prints supplier payable as TOTAL and third-party charges in their own section", () => {
        const { getHtml, restore } = mockPopup();
        const po = buildPurchaseOrder({ status: "ORDERED", items: [{ rmSlug: "a", qty: 1, price: 1000 }],
            payment_terms: [{ percent_of_total: 100, due_date: "2026-12-01" }],
            charges: [{ label: "Bea Masuk", charge_type: "FIXED", percent_value: null, amount: 200, billed_by: "THIRD_PARTY", treatment: "LANDED_COST", category: { slug: "bea-masuk", name: "Bea Masuk" } }],
            supplier_payable_amount: 1000 });
        printPurchaseOrder({ ...po, total_amount: 1200, total_amount_idr: 1200 });
        const html = getHtml();
        restore();
        expect(html).toContain("TOTAL TAGIHAN SUPPLIER");
        expect(html).toContain("Biaya Impor / Pihak Ketiga");
        expect(html).toContain("TOTAL PIHAK KETIGA");
        expect(html).toContain("dari tagihan supplier");
        expect(html).not.toContain("Biaya Tambahan");
        expect(html.indexOf("Termin Pembayaran")).toBeGreaterThan(-1);
        expect(html.indexOf("Termin Pembayaran")).toBeLessThan(html.indexOf("Biaya Impor / Pihak Ketiga"));
    });
});

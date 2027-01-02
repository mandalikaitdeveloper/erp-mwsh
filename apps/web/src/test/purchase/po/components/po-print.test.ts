import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { printPurchaseOrder } from "@/features/purchase/po/components/po-print";
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import { buildPurchaseOrder, WO_SINGLE_APPROVAL_FIELDS } from "../fixtures";

vi.mock("@/lib/brand", () => ({ brand: { name: "Brand <Uji> & Co" } }));
const host = vi.hoisted(() => ({ printHtmlInHost: vi.fn(async (_load: () => Promise<string>) => undefined) }));
vi.mock("@/lib/utils/print-host", () => ({ printHtmlInHost: host.printHtmlInHost }));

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
        item: { id: "00000000-0000-4000-8000-0000000000b1", sku: "RM-A", name: "Rose Absolute", type: "RM" },
        unit: { id: 13, name: "KG" }, item_unit: { id: 13, name: "KG" }, item_unit_ratio: { n: "1", d: "1" }, item_unit_qty: 5, unit_locked: false,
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

/** The HTML of the last print: printPurchaseOrder hands a loader to the print host (AC47). */
function mockPopup() {
    host.printHtmlInHost.mockClear();
    const getHtml = (): Promise<string> => host.printHtmlInHost.mock.lastCall?.[0]() ?? Promise.resolve("");
    return { getHtml, restore: () => undefined };
}

describe("po-print (Purchase Order document print)", () => {
    beforeEach(() => {
        vi.stubEnv("VITE_PO_PRINT_COMPANY_NAME", "");
        vi.stubEnv("VITE_PO_PRINT_ADDRESS", "");
        vi.stubEnv("VITE_PO_PRINT_PHONE", "");
        vi.stubEnv("VITE_PO_PRINT_EMAIL", "");
    });

    afterEach(() => {
        vi.unstubAllEnvs();
    });

    test("sends the document to the noopener print host, never a sized popup (AC47)", async () => {
        await printPurchaseOrder(mockPo);
        expect(host.printHtmlInHost).toHaveBeenCalledTimes(1);
    });

    test("rejects with the print host error, so the screen can show it", async () => {
        host.printHtmlInHost.mockRejectedValueOnce(new Error("Pop-up diblokir browser."));
        await expect(printPurchaseOrder(mockPo)).rejects.toThrow("Pop-up diblokir browser.");
    });

    // T21 (BR18, AC19 print part): the print shows SKU, name, quantity, and the line unit, never the RM code or uom.
    test("prints the SKU and the line unit of an item line, with the item-unit quantity when the units differ", async () => {
        const { getHtml } = mockPopup();
        const roll = buildPurchaseOrder({ status: "ORDERED", itemLines: [{ qty: 3, price: 1000 }] });

        await printPurchaseOrder(roll);

        const html = await getHtml();
        expect(html).toContain("<th scope=\"col\">SKU</th>");
        expect(html).toContain("<th scope=\"col\">Unit</th>");
        expect(html).not.toContain("UoM");
        expect(html).toMatch(/<td>SHR-10<\/td>\s*<td>Sachet Shrink 10/);
        expect(html).toContain("<td>ROLL</td>");
        expect(html).toContain("= 1.500 PCS");
    });

    test("writes the PO document with header, items, total, and signatures", async () => {
        const { getHtml, restore } = mockPopup();

        await printPurchaseOrder(mockPo);

        const html = (await getHtml());
        expect(html).toContain("Brand &lt;Uji&gt; &amp; Co");
        expect(html).toContain("<h1>PURCHASE ORDER</h1>");
        expect(html).not.toContain("<Uji>");
        expect(html).toContain("PO-202609-0001");
        expect(html).toContain("Supplier Aroma");
        expect(html).toContain("BILL TO");
        expect(html).toContain("Shipping Method");
        expect(html).toContain("Rose Absolute");
        expect(html).toContain("Product Description");
        expect(html).toContain("Total Amount");
        expect(html).toContain("PPN");
        expect(html).toContain("Payment Terms");
        expect(html).toContain("30 September 2026");
        expect(html).toContain("Total Amount (IDR)");
        expect(html).toContain("Sign of Director");
        expect(html).toContain("Sign of CSCO");
        expect(html).toContain("Sign of Purchaser");

        restore();
    });

    test("prints the configured company letterhead with escaped contact details", async () => {
        vi.stubEnv("VITE_PO_PRINT_COMPANY_NAME", "  Company <Sample>  ");
        vi.stubEnv("VITE_PO_PRINT_ADDRESS", "Line 1 & 2\nSecond line");
        vi.stubEnv("VITE_PO_PRINT_PHONE", "+62 123");
        vi.stubEnv("VITE_PO_PRINT_EMAIL", "purchase@example.test");
        const { getHtml } = mockPopup();
        await printPurchaseOrder(mockPo);
        const html = await getHtml();
        expect(html).toContain('<p class="company">Company &lt;Sample&gt;</p>');
        expect(html).toContain("Line 1 &amp; 2\nSecond line");
        expect(html).toContain("+62 123");
        expect(html).toContain("purchase@example.test");
    });

    test("keeps the shipping date separate when the lines have different arrival dates", async () => {
        const { getHtml } = mockPopup();
        const items = [
            ...(mockPo.items ?? []),
            ...(mockPo.items ?? []).map((item) => ({
                ...item,
                slug: "item-2",
                estimated_arrival_date: new Date("2026-09-12T00:00:00.000Z"),
            })),
        ];
        await printPurchaseOrder({ ...mockPo, items });

        const html = await getHtml();
        expect(html).toContain("Expected Shipping Date: 10 September 2026");
        expect(html).toContain("<dt>Estimated Arrival Date</dt><dd></dd>");
        // po-eta-lead-time AC18: the text under the item name uses the short month.
        expect(html).toContain("<small>12 Sep 2026</small>");
    });

    test("prints a 4-decimal unit price in full", async () => {
        const { getHtml, restore } = mockPopup();
        await printPurchaseOrder({ ...mockPo, items: mockPo.items?.map((item) => ({ ...item, unit_price: 0.0035 })) });
        const html = (await getHtml());
        restore();
        expect(html).toContain("$0,0035");
    });

    test("prints manual_reason from item_extras matched by item slug, HTML-escaped (AC30)", async () => {
        const { getHtml, restore } = mockPopup();
        await printPurchaseOrder({
            ...mockPo,
            item_extras: {
                "item-1": { manual_reason: "Stok <b>aman</b> & \"tambah\"", wo_open_qty: null },
                "other-item": { manual_reason: "Alasan baris lain", wo_open_qty: null },
            },
        });
        const html = (await getHtml());
        restore();
        expect(html).toContain("Catatan qty: Stok &lt;b&gt;aman&lt;/b&gt; &amp; &quot;tambah&quot;");
        expect(html).toContain("Catatan");
        expect(html).toContain("Kirim pagi hari");
        expect(html).not.toContain("<b>aman</b>");
        expect(html).not.toContain("Alasan baris lain");
    });

    test("prints no reason line when item_extras is missing or the reason is null", async () => {
        const { getHtml, restore } = mockPopup();
        await printPurchaseOrder({ ...mockPo, item_extras: { "item-1": { manual_reason: null, wo_open_qty: 5 } } });
        const withNull = (await getHtml());
        await printPurchaseOrder({ ...mockPo, item_extras: null });
        const withoutExtras = (await getHtml());
        restore();
        expect(withNull).not.toContain("Catatan qty:");
        expect(withoutExtras).not.toContain("Catatan qty:");
    });

    // po-discount AC17: the discount line shows a minus amount and TOTAL equals the supplier payable.
    describe("discount (AC17)", () => {
        const discountPo = (currency: "IDR" | "USD" = "IDR") => {
            const rate = currency === "IDR" ? 1 : 16_000;
            const po = buildPurchaseOrder({
                status: "ORDERED", currency, itemLines: [{ slug: "poi-a", qty: 1, price: 1000 }],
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
        const html = async (po: ResponsePurchaseOrderDTO) => {
            const { getHtml, restore } = mockPopup();
            await printPurchaseOrder(po);
            const written = (await getHtml());
            restore();
            return written;
        };

        test("prints the Diskon line from charge_discount with a minus amount, before the TOTAL", async () => {
            const out = await html(discountPo());
            expect(out).toContain('<th scope="row">Discount</th><td class="num">− Rp100</td>');
            expect(out.indexOf(">Discount<")).toBeLessThan(out.indexOf(">Total Amount<"));
            expect(out).toContain('<th scope="row">Subtotal</th><td class="num">Rp1.000</td>');
            expect(out).toContain('<th scope="row">PPN</th><td class="num">Rp99</td>');
        });

        test("TOTAL equals the supplier payable", async () => {
            expect(await html(discountPo())).toContain('<th scope="row">Total Amount</th><td class="num">Rp999</td>');
        });

        test("lists the discount row of Biaya Tambahan with a minus amount, escaped; another row has none", async () => {
            const out = await html(discountPo());
            expect(out).toContain("<td>Diskon &lt;promo&gt;</td>");
            expect(out).toContain('<td class="num">10%</td><td class="num">− Rp100</td></tr>');
            expect(out).toContain('<td class="num">11%</td><td class="num">Rp99</td></tr>');
            expect(out).not.toContain("<promo>");
        });

        test("prints the IDR equivalent of the discount for a foreign currency", async () => {
            const out = await html(discountPo("USD"));
            expect(out).toContain('<th scope="row">Discount</th><td class="num">− $100,00</td>');
            expect(out).toContain('<th scope="row">Discount (IDR)</th><td class="num">− Rp1.600.000</td>');
            expect(out).toContain('<th scope="row">Total Amount (IDR)</th><td class="num">Rp15.984.000</td>');
        });

        test("leaves the discount amount blank when the PO has no discount", async () => {
            const out = await html(mockPo);
            expect(out).toContain('<th scope="row">Discount</th><td class="num"></td>');
            expect(out).toContain('<th scope="row">Other Cost</th><td class="num">$55,00</td>');
        });

        // Visual evidence for the plan review: the HTML of a PO with a discount, in /tmp/po-discount/.
        test("writes the print HTML of a PO with a discount to /tmp/po-discount/po-print-discount.html", async () => {
            const out = await html(discountPo());
            mkdirSync("/tmp/po-discount", { recursive: true });
            writeFileSync("/tmp/po-discount/po-print-discount.html", out);
            expect(readFileSync("/tmp/po-discount/po-print-discount.html", "utf8")).toContain("− Rp100");
        });
    });

    test("omits the IDR column for an IDR-denominated PO", async () => {
        const idrPo = { ...mockPo, currency: "IDR" as const };
        const { getHtml, restore } = mockPopup();

        await printPurchaseOrder(idrPo);
        expect((await getHtml())).not.toContain("Total Amount (IDR)");

        restore();
    });
    test("prints supplier payable as TOTAL and third-party charges in their own section", async () => {
        const { getHtml, restore } = mockPopup();
        const po = buildPurchaseOrder({ status: "ORDERED", itemLines: [{ slug: "poi-a", qty: 1, price: 1000 }],
            payment_terms: [{ percent_of_total: 100, due_date: "2026-12-01" }],
            charges: [{ label: "Bea Masuk", charge_type: "FIXED", percent_value: null, amount: 200, billed_by: "THIRD_PARTY", treatment: "LANDED_COST", category: { slug: "bea-masuk", name: "Bea Masuk" } }],
            supplier_payable_amount: 1000 });
        await printPurchaseOrder({ ...po, total_amount: 1200, total_amount_idr: 1200 });
        const html = (await getHtml());
        restore();
        expect(html).toContain('<th scope="row">Total Amount</th><td class="num">Rp1.000</td>');
        expect(html).toContain("Biaya Impor / Pihak Ketiga");
        expect(html).toContain("Total Pihak Ketiga");
        expect(html).not.toContain("Biaya Tambahan");
        expect(html.indexOf("Payment Terms")).toBeGreaterThan(-1);
        expect(html.indexOf("Payment Terms")).toBeLessThan(html.indexOf("Biaya Impor / Pihak Ketiga"));
    });
});

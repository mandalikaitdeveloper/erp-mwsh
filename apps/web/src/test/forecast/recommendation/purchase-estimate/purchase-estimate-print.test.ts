import { describe, expect, it } from "vitest";
import type {
    RecommendationApproverDTO,
    RecommendationMakerDTO,
    ResponseRecommendationPurchaseEstimateDTO,
    ResponseRecommendationPurchaseEstimateRowDTO,
} from "@erp/shared/forecast/recommendation/recommendation.schema";
import type { PurchaseEstimateColumnKey } from "@/features/forecast/recommendation/purchase-estimate/purchase-estimate.csv";
import {
    PURCHASE_ESTIMATE_NOTE,
    purchaseEstimateTotalCounts,
    purchaseEstimateTotalTitle,
    renderPurchaseEstimatePrintHtml,
} from "@/features/forecast/recommendation/purchase-estimate/purchase-estimate-print";
import { estimateResponse } from "./purchase-estimate.fixtures";

const ORIGIN = "https://erp.example.com";
const UNIT = { kind: "RM_GROUP", key: "FFO", month: 1, year: 2027 } as const;
const PRINTER = { fullName: "Dewi Printer", position: "Staff PPIC", division: "PPIC" };

const row = (patch: Partial<ResponseRecommendationPurchaseEstimateRowDTO> = {}): ResponseRecommendationPurchaseEstimateRowDTO => ({
    work_order_id: 1,
    item_id: "0190f6f0-0000-7000-8000-000000000001",
    sku: "RM-001",
    name: "Alkohol",
    quantity: 1200.5,
    unit_name: "ML",
    allocated_qty: 200,
    remaining_qty: 1000.5,
    supplier_name: "PT Kimia",
    unit_price: 12.5,
    currency: "IDR",
    min_buy: 100,
    estimate: 15006.25,
    rate: null,
    idr_value: 15006.25,
    ...patch,
});

const maker = (patch: Partial<RecommendationMakerDTO> = {}): RecommendationMakerDTO => ({
    sign_off_id: "0190f6f0-0000-7000-8000-0000000000a1", signer_name: "Rina", signer_email: "rina@x.id", signature_url: null, signed_at: new Date("2027-01-10T03:00:00.000Z"), ...patch,
});
const approver: RecommendationApproverDTO = {
    ...maker({ sign_off_id: "0190f6f0-0000-7000-8000-0000000000a2", signer_name: "Budi", signer_email: "budi@x.id", signed_at: new Date("2027-01-11T03:00:00.000Z") }),
    is_empty_confirmation: false,
};

const base = (patch: Partial<ResponseRecommendationPurchaseEstimateDTO> = {}): ResponseRecommendationPurchaseEstimateDTO => ({
    ...estimateResponse,
    unit: UNIT,
    label: "FFO Januari 2027",
    unit_options: [{ unit: UNIT, label: "FFO Januari 2027", kind_group: "RM_GROUP" }],
    maker: maker(),
    approver,
    rows: [row()],
    totals: { by_currency: [{ currency: "IDR", amount: 15006.25 }], idr_total: 15006.25, missing_rate_currencies: [], rate_sources: [], row_count: 1, priced_count: 1, unpriced_count: 0 },
    ...patch,
});

const render = (data: ResponseRecommendationPurchaseEstimateDTO, visibleKeys?: readonly PurchaseEstimateColumnKey[]) =>
    renderPurchaseEstimatePrintHtml(data, { preparedBy: PRINTER, origin: ORIGIN, visibleKeys });

describe("renderPurchaseEstimatePrintHtml header (U12)", () => {
    it("holds the title, the unit and month, the stage, the print time, and the printing account", () => {
        const html = render(base());

        expect(html).toContain("Estimasi Pembelian");
        expect(html.split("FFO Januari 2027").length - 1).toBe(1);
        expect(html).not.toContain("Januari 2027 · Januari 2027");
        expect(html).not.toContain("· Januari 2027");
        expect(html).toContain("Disetujui");
        expect(html).toContain("Tanggal Cetak");
        expect(html).toContain("Dewi Printer");
        expect(html).not.toContain("Alur lama");
    });
});

describe("signature boxes (AC9, AC10)", () => {
    it("shows Rina, Budi, and the director caption for a signed new-flow unit (AC9)", () => {
        const html = render(base());

        expect(html).toContain("Dibuat Oleh");
        expect(html).toContain("Rina");
        expect(html).toContain("Diketahui Oleh");
        expect(html).toContain("Budi");
        expect(html).toContain("Disetujui Oleh");
        expect(html).toContain("( Direktur / CSCO )");
    });

    it("shows the stale note instead of the maker name when the maker is stale (AC9)", () => {
        const html = render(base({ maker_stale: true }));

        expect(html).toContain("Belum ditandatangani — isi berubah setelah ditandatangani");
        expect(html).not.toContain("Rina");
    });

    it("prints empty boxes with ( PPIC ) and ( Manager SC ) and the label Alur lama for a finished legacy unit (AC10)", () => {
        const html = render(base({ flow: "LEGACY", stage: null, legacy_finished: true, maker: maker(), approver }));

        expect(html).toContain("Alur lama");
        expect(html).toContain("( PPIC )");
        expect(html).toContain("( Manager SC )");
        expect(html).toContain("( Direktur / CSCO )");
        expect(html).not.toContain("Rina");
        expect(html).not.toContain("Budi");
    });
});

describe("row cells (BR4)", () => {
    it("prints Belum ada harga and a dash for a row without a price", () => {
        const html = render(base({ rows: [row({ supplier_name: null, unit_price: null, currency: null, min_buy: null, estimate: null, idr_value: null })] }));

        expect(html).toContain("Belum ada harga");
        expect(html).toMatch(/<td class="num">-<\/td>/);
    });

    it("puts Belum ada harga in the Harga/Unit cell and a dash in the supplier cell of a row without a price", () => {
        const html = render(base({ rows: [row({ supplier_name: null, unit_price: null, currency: null, min_buy: null, estimate: null, rate: null, idr_value: null })] }));
        const headers = [...html.matchAll(/<th[^>]*>([^<]*)<\/th>/g)].map((match) => match[1]);
        const tbody = html.slice(html.indexOf("<tbody>"), html.indexOf("</tbody>"));
        const cells = [...tbody.matchAll(/<td[^>]*>(?:<strong>)?([^<]*)/g)].map((match) => match[1]);

        expect(cells).toHaveLength(headers.length);
        const at = (label: string) => cells[headers.indexOf(label)];
        expect(at("Supplier Utama")).toBe("-");
        expect(at("Harga/Unit")).toBe("Belum ada harga");
        expect(at("Estimasi")).toBe("-");
        expect(at("Setara IDR")).toBe("-");
    });

    it("prints the rate label under the IDR value of a foreign row", () => {
        const rate = { value: 2200, source: "SNAPSHOT" as const, fetched_at: new Date("2027-01-05T00:00:00.000Z"), stale: false };
        const html = render(base({ rows: [row({ currency: "CNY", unit_price: 12.5, estimate: 100, rate, idr_value: 220000 })] }));

        expect(html).toContain("Rp220.000");
        expect(html).toContain("kurs terkunci");
        expect(html).toContain("CNY");
    });

    it("prints only the visible columns in the given order, plus the number column", () => {
        const html = render(base(), ["estimate", "sku"]);

        expect(html.indexOf("Estimasi</th>")).toBeLessThan(html.indexOf("SKU</th>"));
        expect(html).not.toContain("Supplier Utama");
        expect(html).toContain("<th");
    });
});

describe("total block (U7, U13, BR5)", () => {
    it("titles a complete total Grand Total Estimasi with the estimate note", () => {
        const html = render(base());

        expect(html).toContain("Grand Total Estimasi");
        expect(html).toContain("Total IDR");
        expect(html).toContain(PURCHASE_ESTIMATE_NOTE);
        expect(PURCHASE_ESTIMATE_NOTE).toBe("Estimasi dari harga supplier utama di master supplier. Harga dan kurs PO dapat berbeda.");
    });

    it("titles the total Subtotal Estimasi with the counts when a row has no price", () => {
        const totals = { ...base().totals, row_count: 3, priced_count: 2, unpriced_count: 1 };
        const html = render(base({ totals }));

        expect(html).toContain("Subtotal Estimasi");
        expect(html).not.toContain("Grand Total Estimasi");
        expect(html).toContain("2 WO dihitung, 1 WO tanpa harga tidak dihitung");
    });

    it("prints Kurs CNY belum tersedia and no IDR total when idr_total is null", () => {
        const totals = { ...base().totals, by_currency: [{ currency: "CNY", amount: 100 }], idr_total: null, missing_rate_currencies: ["CNY"] };
        const html = render(base({ totals }));

        expect(html).toContain("Kurs CNY belum tersedia");
        expect(html).not.toContain("Setara IDR ≈");
    });

    it("prints Setara IDR and one line per used rate", () => {
        const rateSource = { currency: "CNY", value: 2200, source: "LIVE" as const, fetched_at: new Date("2027-01-05T00:00:00.000Z"), stale: true };
        const totals = { ...base().totals, by_currency: [{ currency: "CNY", amount: 100 }], idr_total: 220000, rate_sources: [rateSource] };
        const html = render(base({ totals }));

        expect(html).toContain("Setara IDR ≈ Rp220.000");
        expect(html).toContain("CNY 1 = Rp2.200");
        expect(html).toContain("(stale)");
    });

    it("exposes the title and counts helpers", () => {
        expect(purchaseEstimateTotalTitle({ unpriced_count: 0 })).toBe("Grand Total Estimasi");
        expect(purchaseEstimateTotalTitle({ unpriced_count: 2 })).toBe("Subtotal Estimasi");
        expect(purchaseEstimateTotalCounts({ priced_count: 4, unpriced_count: 2 })).toBe("4 WO dihitung, 2 WO tanpa harga tidak dihitung");
    });
});

describe("escaping and style (FS03, DS-P01, L595)", () => {
    it("escapes item names, supplier names, labels, and the account name", () => {
        const html = renderPurchaseEstimatePrintHtml(
            base({ rows: [row({ name: "<script>alert(1)</script>", supplier_name: "<img src=x onerror=1>" })], label: "<b>x</b>" }),
            { preparedBy: { fullName: "<i>Dewi</i>", position: "P", division: "D" }, origin: ORIGIN },
        );

        expect(html).not.toContain("<script>alert(1)</script>");
        expect(html).toContain("&lt;script&gt;alert(1)&lt;/script&gt;");
        expect(html).not.toContain("<img src=x");
        expect(html).not.toContain("<i>Dewi</i>");
    });

    it("escapes the signer name", () => {
        const html = render(base({ maker: maker({ signer_name: "<b>Rina</b>" }) }));

        expect(html).not.toContain("<b>Rina</b>");
        expect(html).toContain("&lt;b&gt;Rina&lt;/b&gt;");
    });

    it("sets A4 landscape and a repeating table header", () => {
        const html = render(base());

        expect(html).toContain("size:A4 landscape");
        expect(html).toContain("display:table-header-group");
    });

    it("uses grayscale colors only and no color token", () => {
        const html = render(base());
        const css = /<style>([\s\S]*?)<\/style>/.exec(html)?.[1] ?? "";

        expect(css).not.toContain("var(--");
        expect(css).not.toMatch(/\b(?:rgb|rgba|hsl|oklch)\(/);
        for (const [, hex] of css.matchAll(/#([0-9a-fA-F]{3,6})\b/g)) {
            const full = hex!.length === 3 ? hex!.split("").map((c) => c + c).join("") : hex!;
            expect(full.slice(0, 2).toLowerCase()).toBe(full.slice(2, 4).toLowerCase());
            expect(full.slice(2, 4).toLowerCase()).toBe(full.slice(4, 6).toLowerCase());
        }
    });
});

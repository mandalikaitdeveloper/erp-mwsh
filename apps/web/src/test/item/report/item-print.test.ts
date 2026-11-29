import { describe, expect, it } from "vitest";
import type { ResponseTableReportDTO } from "@erp/shared/report/report.schema";
import { renderItemReport } from "@/features/item/item-print";

const REPORT: ResponseTableReportDTO = {
    title: "Daftar Item FG",
    columns: [{ key: "sku", label: "SKU" }, { key: "name", label: "Nama" }],
    rows: [{ sku: "GOR-30", name: "<b>x</b> & \"y\"" }],
    total: 1,
};

describe("renderItemReport (BR25 print output)", () => {
    it("escapes every cell value so a name with HTML stays text", () => {
        const html = renderItemReport(REPORT);

        expect(html).toContain("&lt;b&gt;x&lt;/b&gt; &amp; &quot;y&quot;");
        expect(html).not.toContain("<b>x</b>");
    });

    it("prints only the chosen columns in the given order", () => {
        const html = renderItemReport(REPORT);

        expect(html).toContain("<th>SKU</th><th>Nama</th>");
        expect(html).not.toContain("Kategori");
    });
});

const BOOLEAN_REPORT: ResponseTableReportDTO = {
    title: "Daftar Item FG",
    columns: [{ key: "is_others", label: "Others" }, { key: "plan_purchase", label: "Rencanakan Pembelian" }],
    rows: [{ is_others: true, plan_purchase: false }, { is_others: false, plan_purchase: true }],
    total: 2,
};

describe("AC22 print booleans (DS-W02, user D3)", () => {
    it("AC22 shows Others true as Ya and Rencanakan Pembelian false as Tidak", () => {
        const html = renderItemReport(BOOLEAN_REPORT);

        expect(html).toContain('<td class="">Ya</td><td class="">Tidak</td>');
        expect(html).toContain('<td class="">Tidak</td><td class="">Ya</td>');
    });

    it("AC22 prints no raw true or false text in a boolean cell", () => {
        const html = renderItemReport(BOOLEAN_REPORT);

        expect(html).not.toContain(">true<");
        expect(html).not.toContain(">false<");
    });

    it("AC22 keeps a Harga number as a number cell with the num class", () => {
        const html = renderItemReport({
            title: "Daftar Item FG",
            columns: [{ key: "unit_price", label: "Harga" }],
            rows: [{ unit_price: 2500.5 }],
            total: 1,
        });

        expect(html).toContain('<td class="num">2500.5</td>');
    });
});

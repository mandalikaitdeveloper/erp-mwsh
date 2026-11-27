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

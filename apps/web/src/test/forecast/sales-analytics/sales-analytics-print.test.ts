import { describe, expect, it } from "vitest";
import type { ResponseSalesAnalyticsReportDTO } from "@erp/shared/forecast/sales-analytics/sales-analytics.schema";
import { renderSalesAnalyticsReport } from "@/features/forecast/sales-analytics/components/sales-analytics-print";

const report = (overrides: Partial<ResponseSalesAnalyticsReportDTO> = {}): ResponseSalesAnalyticsReportDTO => ({
    title: "Sales Analytics",
    columns: [
        { key: "fg_code", label: "Kode" },
        { key: "qty_2026_04", label: "Qty Apr 26" },
        { key: "mom_2026_04", label: "MoM Apr 26" },
        { key: "total_quantity", label: "Total Qty" },
    ],
    rows: [{ fg_code: "FG-001", qty_2026_04: 150, mom_2026_04: 3.3, total_quantity: 150 }],
    total: 1,
    periods: [{ year: 2026, month: 4 }],
    total_row: { fg_code: "TOTAL ALL FG", qty_2026_04: 12400, mom_2026_04: 3.3, total_quantity: 12400 },
    ...overrides,
});

describe("renderSalesAnalyticsReport", () => {
    it("prints the TOTAL ALL row from total_row after the FG rows", () => {
        const html = renderSalesAnalyticsReport(report());

        const rowAt = html.indexOf("FG-001");
        const totalAt = html.indexOf("TOTAL ALL FG");
        expect(rowAt).toBeGreaterThan(-1);
        expect(totalAt).toBeGreaterThan(rowAt);
        expect(html).toContain("12400");
    });

    it("writes the MoM with a sign and a decimal comma, and a dash for a null MoM", () => {
        const html = renderSalesAnalyticsReport(
            report({ rows: [{ fg_code: "FG-001", qty_2026_04: 150, mom_2026_04: null, total_quantity: 150 }], total_row: { fg_code: "TOTAL ALL FG", qty_2026_04: 1, mom_2026_04: 3.3, total_quantity: 1 } }),
        );

        expect(html).toContain("+3,3%");
        expect(html).toContain("—");
    });

    it("names the period range in the subtitle", () => {
        const html = renderSalesAnalyticsReport(report({ periods: [{ year: 2026, month: 4 }, { year: 2026, month: 6 }] }));

        expect(html).toContain("April 2026 – Juni 2026");
    });

    it("escapes a script tag in a cell value (FS03)", () => {
        const html = renderSalesAnalyticsReport(
            report({ rows: [{ fg_code: "<script>alert(1)</script>", qty_2026_04: 1, mom_2026_04: 0, total_quantity: 1 }] }),
        );

        expect(html).not.toContain("<script>alert(1)</script>");
        expect(html).toContain("&lt;script&gt;alert(1)&lt;/script&gt;");
    });

    it("rejects a response that does not match the report contract", () => {
        expect(() => renderSalesAnalyticsReport({ title: "x", columns: [], rows: [], total: 0 })).toThrow();
    });
});

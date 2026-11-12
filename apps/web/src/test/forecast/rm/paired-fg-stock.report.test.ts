import { describe, expect, test } from "vitest";
import type { ResponseForecastRmDTO, ResponseForecastRmReportDTO } from "@erp/shared/forecast/rm/rm-forecast.schema";
import { renderRmPlanningReport, renderRmPlanningTableReport } from "@/features/forecast/rm/planning-report";
import { buildRmPlanningTableReportRequest } from "@/features/forecast/rm/use.planning-report";
import { pairedFgStockBreakdown } from "@/features/forecast/rm/paired-fg-stock.labels";

// paired-fg-stock ui.md item 3 and README AC7: print and CSV show the sum only, with no new column.
const pairedRow = {
    rm_name: "Kemasan Gift", rm_code: "KEM-GIF", current_stock: 890, net_stock: 890, available_stock: 890,
    paired_fg_stock: { fg_code: "KEM-GIF", rm_stock: 0, fg_stock: 890 },
    sales_history: [], open_po_monthly: [],
} as unknown as ResponseForecastRmDTO; // reason: the print reads only these fields of the row.
const breakdown = "RM 0 + FG 890";

describe("paired FG stock in RM print and CSV", () => {
    test("the screen text of the row is the breakdown that print must not show", () => {
        expect(pairedFgStockBreakdown(pairedRow)).toBe(breakdown);
    });

    test.each([["Recommendation", "FFO"], ["Planning", undefined]] as const)("%s print from rows holds the sum only", (_screen, group) => {
        const html = renderRmPlanningReport([pairedRow], { group }, ["current_stock", "net_stock"]);
        expect(html).toContain(">890</td>");
        expect(html).not.toContain(breakdown);
        expect(html).not.toContain("FG 890");
    });

    test.each([["Recommendation", "FFO"], ["Planning", undefined]] as const)("%s table print of the backend report holds the sum only", (_screen, group) => {
        const input: ResponseForecastRmReportDTO = {
            title: "Rekomendasi", group, total: 1, periods: [], history_periods: [], po_periods: [],
            columns: [{ key: "current_stock", label: "Stok" }],
            rows: [{ current_stock: 890 }],
        };
        const html = renderRmPlanningTableReport(input);
        expect(html).toContain(">890</td>");
        expect(html).not.toContain(breakdown);
    });

    test.each([["Recommendation", "FFO"], ["Planning", undefined]] as const)("%s CSV and print request ask for the stock column only", (_screen, group) => {
        const request = buildRmPlanningTableReportRequest({ query: { group }, columnIds: ["rm_code", "current_stock"], selectedSlugs: [] });
        expect(request.columns).toEqual(["rm_code", "current_stock"]);
    });
});

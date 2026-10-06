import { describe, expect, it } from "vitest";
import { buildRmPlanningReportQuery, renderRmPlanningReport } from "@/features/forecast/rm/planning-report";
import type { ResponseForecastRmDTO } from "@erp/shared/forecast/rm/rm-forecast.schema";
describe("RM planning report", () => {
 it("keeps filters and ordered visible columns while removing pagination and stale selection", () => {
  expect(buildRmPlanningReportQuery({ page: 2, take: 25, group: "FP_LOCAL", visibility: "HIDDEN", start_month: 12, start_year: 2026, horizon: 4, po_months: 2, search: "oil", sortBy: "code", sortOrder: "desc", selected_rm_slugs: "stale" }, ["select", "rm_name", "actions", "source", "total_need_two_months", "rm_name"], [])).toEqual({ group: "FP_LOCAL", visibility: "HIDDEN", start_month: 12, start_year: 2026, horizon: 4, po_months: 2, search: "oil", sortBy: "code", sortOrder: "desc", export_mode: "table", export_columns: "rm_name,source,total_need_two_months" });
  expect(buildRmPlanningReportQuery({}, ["rm_code"], ["a", "b", "a"]).selected_rm_slugs).toBe("a,b");
 });
 it("escapes text and prints server planning values without legacy substitutions", () => {
  const row = { rm_name: "<img src=x onerror=alert(1)>", total_need: 999, planning: { total_need: 123, safety_stock: 45, total_need_two_months: 67, recommendation_quantity: 89 } } as ResponseForecastRmDTO;
  const html = renderRmPlanningReport([row], { start_month: 12, start_year: 2026 }, ["rm_name", "total_need", "safety_stock", "total_need_two_months", "recommendation"], { fullName: "<script>bad()</script>", position: "PPIC", division: "Ops" });
  expect(html).toContain("&lt;img"); expect(html).not.toContain("<img"); expect(html).toContain("&lt;script&gt;"); expect(html).toContain("Des 2026");
  for (const value of [123,45,67,89]) expect(html).toContain(`>${value}</td>`);
  expect(html).not.toContain(">999</td>");
  expect(renderRmPlanningReport([{ rm_name: "Legacy", total_need: 999 } as ResponseForecastRmDTO], {}, ["total_need"])).not.toContain(">999</td>");
 });
 it("expands visible month groups in order across years using effective server needs", () => {
  const row = { rm_name: "Oil", planning: { monthly: [{ month: 12, year: 2026, effective_need: 321 }, { month: 1, year: 2027, effective_need: 654 }] }, open_po_monthly: [{ month: 11, year: 2026, quantity: 11 }, { month: 1, year: 2027, quantity: 22 }], sales_history: [] } as unknown as ResponseForecastRmDTO;
  const html = renderRmPlanningReport([row], { start_month: 12, start_year: 2026, horizon: 2, po_months: 2 }, ["rm_name", "forecast-values", "open_po_monthly"]);
  expect(html.indexOf("Nama RM</th>")).toBeLessThan(html.indexOf("Kebutuhan / Bulan Des 2026</th>"));
  expect(html.indexOf("Kebutuhan / Bulan Des 2026</th>")).toBeLessThan(html.indexOf("Kebutuhan / Bulan Jan 2027</th>"));
  expect(html).toContain("Open PO / Bulan Nov 2026</th>"); expect(html).toContain("Open PO / Bulan Jan 2027</th>");
  expect(html).toContain(">321</td>"); expect(html).toContain(">654</td>"); expect(html).not.toContain("Safety Stock</th>");
 });

 it("identifies unique server modes in metadata when the source column is hidden", () => {
  const rows = [
   { rm_name: "A", planning: { source: "FG_BOM" } },
   { rm_name: "B", planning: { source: "RM_ENGINE" } },
   { rm_name: "C", planning: { source: "FG_BOM" } },
  ] as ResponseForecastRmDTO[];
  const html = renderRmPlanningReport(rows, { group: "FP_LOCAL" }, ["rm_name"]);
  expect(html).toContain("Mode: FG_BOM, RM_ENGINE");
  expect(html).not.toContain("FG_BOM, RM_ENGINE, FG_BOM");
  expect(html).not.toContain("Sumber</th>");
 });
 it("states unavailable mode for absent planning instead of guessing from group", () => {
  const row = { rm_name: "Legacy" } as ResponseForecastRmDTO;
  expect(renderRmPlanningReport([row], { group: "FFO" }, ["rm_name"])).toContain("Mode: Tidak tersedia");
  expect(renderRmPlanningReport([], { group: "FP_IMPORT" }, ["rm_name"])).toContain("Mode: Tidak tersedia");
 });

 it("prints the same effective safety value as the table's safety average column", () => {
  const row = { rm_name: "Oil", recipe_safety_stock_avg: 77, effective_safety_stock: 22 } as ResponseForecastRmDTO;
  const html = renderRmPlanningReport([row], {}, ["recipe_safety_stock_avg"]);
  expect(html).toContain(">22</td>");
  expect(html).not.toContain(">77</td>");
 });

});

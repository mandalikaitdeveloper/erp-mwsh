import { describe, expect, it } from "vitest";
import { buildRmPlanningReportQuery, renderRmPlanningReport, renderRmPlanningTableReport, visibleRmPlanningColumns } from "@/features/forecast/rm/planning-report";
import type { ResponseForecastRmDTO, ResponseForecastRmReportDTO } from "@erp/shared/forecast/rm/rm-forecast.schema";
describe("RM planning report", () => {
 it("includes item correction in recommendation print and table report query", () => {
  const row = { rm_name: "Oil", recommendation_correction: { quantity: 321, reason: "Revised", version: 1, updated_by: "planner", updated_at: new Date() } } as unknown as ResponseForecastRmDTO;
  const columns = ["rm_name", "recommendation_correction"];
  expect(buildRmPlanningReportQuery({ group: "FFO" }, columns, []).export_columns).toBe(columns.join(","));
  const html = renderRmPlanningReport([row], { group: "FFO" }, columns);
  expect(html).toContain("Koreksi Rekomendasi");
  expect(html).toContain(">321</td>");
 });

 it("rm-notes AC9, AB6: prints the Catatan column as escaped text and a dash without a note", () => {
  const note = { text: "<b>Order</b> & cek", version: 1, updated_by: "planner", updated_at: new Date() };
  const rows = [
   { rm_name: "Oil", note, sales_history: [], open_po_monthly: [] },
   { rm_name: "Gas", note: null, sales_history: [], open_po_monthly: [] },
  ] as unknown as ResponseForecastRmDTO[];
  for (const group of [undefined, "FFO"] as const) {
   const html = renderRmPlanningReport(rows, { group }, ["rm_name", "note"]);
   expect(html).toContain("Catatan");
   expect(html).toContain("&lt;b&gt;Order&lt;/b&gt; &amp; cek");
   expect(html).not.toContain("<b>Order</b>");
  }
  expect(buildRmPlanningReportQuery({}, ["rm_name", "note"], []).export_columns).toBe("rm_name,note");
 });

 it("README handover-to-fg AC8: prints Di QC with the whole-number rule of every quantity column", () => {
  const row = { rm_name: "Oil", current_stock: 100, in_qc_quantity: 10.25, sales_history: [], open_po_monthly: [] } as unknown as ResponseForecastRmDTO;
  const html = renderRmPlanningReport([row], { group: "FFO" }, ["current_stock", "in_qc"]);
  expect(html).toContain("Di QC");
  expect(html).toContain(">10</td>");
  expect(html).not.toContain("10,25");
 });
 it("omits planning and all Open PO columns from Master table exports despite stale preferences", () => {
  const ids = ["rm_code", "current_stock", "total_need", "total_need_two_months", "recommendation", "workorder", "net_stock", "in_qc", "current_stock_open_po", "open_po_monthly", "total_po"];
  expect(buildRmPlanningReportQuery({}, ids, []).export_columns).toBe("rm_code,current_stock");
  expect(buildRmPlanningReportQuery({ group: "FFO" }, ids, []).export_columns).toBe(ids.join(","));
  expect(buildRmPlanningReportQuery({}, ["rm_code", "recommendation_base"], []).export_columns).toBe("rm_code");
 });

 it("anchor-group BR19: the TESTER print labels Final and Base and prints the Base of a member only", () => {
  const member = { rm_name: "KTP", recommendation_quantity: 86768, planning: { recommendation_quantity: 86768, anchor: { role: "MEMBER", base_recommendation_quantity: 86565 } }, sales_history: [], open_po_monthly: [] };
  const anchor = { rm_name: "KA", recommendation_quantity: 784.74, planning: { recommendation_quantity: 784.74, anchor: { role: "ANCHOR", base_recommendation_quantity: null } }, sales_history: [], open_po_monthly: [] };
  const html = renderRmPlanningReport([member, anchor] as unknown as ResponseForecastRmDTO[], { group: "TESTER" }, ["rm_name", "recommendation_base", "recommendation"]);
  expect(html).toContain("Rekomendasi Base</th>");
  expect(html).toContain("Final Rekomendasi</th>");
  expect(html).toContain(">86.565</td>");
  expect(html).toContain(">86.768</td>");
  expect(renderRmPlanningReport([member] as unknown as ResponseForecastRmDTO[], { group: "FFO" }, ["recommendation"])).toContain("Rekomendasi</th>");
  expect(renderRmPlanningReport([member] as unknown as ResponseForecastRmDTO[], { group: "FFO" }, ["recommendation"])).not.toContain("Final Rekomendasi");
 });

 it("anchor-group BR19: the server TESTER table report keeps the server labels for Final and Base", () => {
  const input: ResponseForecastRmReportDTO = {
   title: "Rekomendasi Kertas Tester", group: "TESTER", total: 2, periods: [], history_periods: [], po_periods: [],
   columns: [{ key: "recommendation_base", label: "Rekomendasi Base" }, { key: "recommendation", label: "Final Rekomendasi" }],
   rows: [{ recommendation_base: 86565, recommendation: 86768 }, { recommendation_base: null, recommendation: 784.74 }],
  };
  const html = renderRmPlanningTableReport(input);
  expect(html).toContain("Rekomendasi Base</th>");
  expect(html).toContain("Final Rekomendasi</th>");
  expect(html).toContain(">86.565</td>");
  expect(html).toContain(">—</td>");
 });
 it("retains zero overrides and row horizon while printing integer quantities", () => {
  const row = { rm_name: "Oil", rm_code: "RM-001", planning: { effective_horizon: 1, total_need: 0.25,
   monthly: [{ month: 12, year: 2026, effective_need: 0, override_need: 0 }, { month: 1, year: 2027, effective_need: 0.25, override_need: null }] }, sales_history: [], open_po_monthly: [] } as unknown as ResponseForecastRmDTO;
  const html = renderRmPlanningReport([row], { group: "FFO", start_month: 12, start_year: 2026, horizon: 2 }, ["forecast-values", "total_need"]);
  expect(html).toContain('class="num forecast in-horizon manual-override">0 *</td>');
  expect(html).toContain('class="num forecast allocation-shortage">0</td>');
  expect(html).toContain("0 (1 bln)");
  expect(html).not.toContain("0,25");
 });
 it("rounds quantities, percentages and work-order values without decimal commas in all four PDFs", () => {
  const row = { rm_name: "Oil", current_stock: 1234.6, mape: 12.6, work_order_status: "DRAFT", work_order_quantity: 2.75,
   planning: { total_need: 2.75 }, total_need: 2.75, sales_history: [], open_po_monthly: [] } as unknown as ResponseForecastRmDTO;
  for (const group of [undefined, "FFO", "FP_IMPORT", "FP_LOCAL", "TESTER"] as const) {
   const html = renderRmPlanningReport([row], { group }, ["current_stock", "mape", "workorder", "total_need"]);
   expect(html).toContain(">1.235</td>"); expect(html).toContain(">13%</td>");
   if (group) { expect(html).toContain("DRAFT: 3"); expect(html).toContain(">3</td>"); }
   else { expect(html).not.toContain("DRAFT:"); expect(html).not.toContain("Total Need</th>"); }
   expect(html).not.toContain("2,75"); expect(html).not.toContain("1.234,6");
  }
 });
 it("prints Master Need Purchase with the same remaining-stock meaning as its engine table", () => {
  const row = { current_stock: 10, need_produce: 0, monthly_data: [{ month: 12, year: 2026, final_forecast: 7, base_forecast: 5 }], sales_history: [], open_po_monthly: [] } as unknown as ResponseForecastRmDTO;
  expect(renderRmPlanningReport([row], { start_month: 12, start_year: 2026 }, ["need_produce"])).toContain("Sisa 3");
 });
 it("identifies all four reports and separates master engine values from recommendation overrides", () => {
  const row = { rm_code: "RM-001", rm_name: "Oil", safety_stock: 12, total_need: 7,
   monthly_data: [{ month: 12, year: 2026, final_forecast: 7, base_forecast: 5 }],
   planning: { source: "RM_ENGINE", safety_stock: 45, total_need: 99, monthly: [{ month: 12, year: 2026, effective_need: 99 }] },
   sales_history: [], open_po_monthly: [],
  } as unknown as ResponseForecastRmDTO;
  const master = renderRmPlanningReport([row], { start_month: 12, start_year: 2026, horizon: 1 }, ["rm_name", "forecast-values", "safety_stock"]);
  expect(master).toContain("<h1>Master RM</h1>");
  expect(master).toContain(">7</td>"); expect(master).toContain(">45</td>"); expect(master).not.toContain(">99</td>");
  for (const [group, title] of [["FFO", "Rekomendasi FFO"], ["FP_IMPORT", "Rekomendasi FP Import"], ["FP_LOCAL", "Rekomendasi FP Local"], ["TESTER", "Rekomendasi Kertas Tester"]] as const) {
   const html = renderRmPlanningReport([row], { group, start_month: 12, start_year: 2026, horizon: 1 }, ["rm_name", "forecast-values"]);
   expect(html).toContain(`<h1>${title}</h1>`); expect(html).toContain(">99</td>");
   expect(html).toContain("<strong>RM-001</strong>");
   expect(html).toContain('class="print-exact rm-report"'); expect(html).toContain("size:A4 landscape");
   expect(html).toContain("Dibuat Oleh:"); expect(html).toContain("Diketahui Oleh:"); expect(html).toContain("Disetujui Oleh:");
  }
 });
 it("prints one Safety Stock from the active planning source and drops the removed column ids", () => {
  const row = { rm_name: "Oil", safety_stock: 2, effective_safety_stock: 17,
   planning: { safety_stock: 10 }, sales_history: [], open_po_monthly: [] } as unknown as ResponseForecastRmDTO;
  // An old stored column preference can still hold the removed ids (issue #229).
  const ids = ["recipe_safety_stock_avg", "safety_stock_outlet", "total_safety_stock"];
  const html = renderRmPlanningReport([row], { group: "FFO" }, ids);
  expect(html).toContain(">10</td>");
  expect(html).not.toContain("SS Outlet"); expect(html).not.toContain("Total Safety Stock");
  // Without planning, the effective Safety Stock prints, like the API report.
  const engine = { ...row, planning: undefined } as unknown as ResponseForecastRmDTO;
  expect(renderRmPlanningReport([engine], { group: "FFO" }, ids)).toContain(">17</td>");
 });
 it("drops the removed Safety Stock column ids before the export request", () => {
  expect(visibleRmPlanningColumns(["rm_name", "safety_stock", "safety_stock_outlet", "total_safety_stock"])).toEqual(["rm_name", "safety_stock"]);
  expect(buildRmPlanningReportQuery({ group: "FFO" }, ["rm_name", "safety_stock_outlet", "total_safety_stock", "safety_stock"], []).export_columns).toBe("rm_name,safety_stock");
 });
 it("keeps filters and ordered visible columns while removing pagination and stale selection", () => {
  expect(buildRmPlanningReportQuery({ page: 2, take: 25, group: "FP_LOCAL", visibility: "HIDDEN", start_month: 12, start_year: 2026, horizon: 4, po_months: 2, search: "oil", sortBy: "code", sortOrder: "desc", selected_rm_slugs: "stale" }, ["select", "rm_name", "actions", "source", "total_need_two_months", "rm_name"], [])).toEqual({ group: "FP_LOCAL", visibility: "HIDDEN", start_month: 12, start_year: 2026, horizon: 4, po_months: 2, search: "oil", sortBy: "code", sortOrder: "desc", export_mode: "table", export_columns: "rm_name,source,total_need_two_months" });
  expect(buildRmPlanningReportQuery({}, ["rm_code"], ["a", "b", "a"]).selected_rm_slugs).toBe("a,b");
 });
 it("escapes text and prints server planning values without legacy substitutions", () => {
  const row = { rm_name: "<img src=x onerror=alert(1)>", total_need: 999, planning: { total_need: 123, safety_stock: 45, total_need_two_months: 67, recommendation_quantity: 89 } } as ResponseForecastRmDTO;
  const html = renderRmPlanningReport([row], { group: "FFO", start_month: 12, start_year: 2026 }, ["rm_name", "total_need", "safety_stock", "total_need_two_months", "recommendation"], { fullName: "<script>bad()</script>", position: "PPIC", division: "Ops" });
  expect(html).toContain("&lt;img"); expect(html).not.toContain("<img"); expect(html).toContain("&lt;script&gt;"); expect(html).toContain("Des 2026");
  for (const value of [123,45,67,89]) expect(html).toContain(`>${value}</td>`);
  expect(html).not.toContain(">999</td>");
  expect(renderRmPlanningReport([{ rm_name: "Legacy", total_need: 999 } as ResponseForecastRmDTO], { group: "FFO" }, ["total_need"])).not.toContain(">999</td>");
 });
 it("expands visible month groups in order across years using effective server needs", () => {
  const row = { rm_name: "Oil", planning: { monthly: [{ month: 12, year: 2026, effective_need: 321 }, { month: 1, year: 2027, effective_need: 654 }] }, open_po_monthly: [{ month: 11, year: 2026, quantity: 11 }, { month: 1, year: 2027, quantity: 22 }], sales_history: [] } as unknown as ResponseForecastRmDTO;
  const html = renderRmPlanningReport([row], { group: "FFO", start_month: 12, start_year: 2026, horizon: 2, po_months: 2 }, ["rm_name", "forecast-values", "open_po_monthly"]);
  expect(html.indexOf("Material / Kode</th>")).toBeLessThan(html.indexOf("NEED Des 2026</th>"));
  expect(html.indexOf("NEED Des 2026</th>")).toBeLessThan(html.indexOf("NEED Jan 2027</th>"));
  expect(html).toContain("PO Nov 2026</th>"); expect(html).toContain("PO Jan 2027</th>");
  expect(html).toContain(">321</td>"); expect(html).toContain(">654</td>"); expect(html).not.toContain("Safety Stock</th>");
 });

 it("identifies unique server modes in metadata when the source column is hidden", () => {
  const rows = [
   { rm_name: "A", planning: { source: "FG_BOM" } },
   { rm_name: "B", planning: { source: "RM_ENGINE" } },
   { rm_name: "C", planning: { source: "FG_BOM" } },
  ] as ResponseForecastRmDTO[];
  const html = renderRmPlanningReport(rows, { group: "FP_LOCAL" }, ["rm_name"]);
  expect(html).toContain("Mode: Forecast FG / BOM, Forecast RM");
  expect(html).not.toContain("Forecast FG / BOM, Forecast RM, Forecast FG / BOM");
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

 it("prints selected stock columns in the compact Legacy recommendation layout", () => {
  const input: ResponseForecastRmReportDTO = {
   title: "Rekomendasi FFO",
   columns: [{ key: "current_stock", label: "Stok" }],
   rows: [{ current_stock: 1234 }],
   total: 1,
   periods: [], history_periods: [], po_periods: [], group: "FFO",
  };
  const html = renderRmPlanningTableReport(input);
  expect(html).toContain("Stok Fisik</th>");
  expect(html).toContain(">1.234</td>");
  expect(html).toContain(".rm-report table{font-size:11px;table-layout:auto;width:100%}");
  expect(html).toContain(".rm-report th{font-size:10px");
  expect(html).toContain(".rm-report table{font-size:10px;line-height:1.15");
  expect(html).toContain("margin:10mm 5mm");
  expect(html).toContain("( PPIC )");
 });

 it("keeps wide recommendation prints in one continuous Legacy table", () => {
  const keys = ["rm_name", "net_stock", "current_stock", "moq", "recipe_safety_stock_avg", "current_stock_open_po", "sales-history:2026:1", "sales-history:2026:2", "sales-history:2026:3", "lead_time", "forecast-values:2026:1", "forecast-values:2026:2", "forecast-values:2026:3", "total_need", "recommendation", "open_po_monthly:2026:1", "total_po", "workorder"] as const;
  const input: ResponseForecastRmReportDTO = {
   title: "Rekomendasi FFO",
   columns: keys.map(key => ({ key, label: key === "rm_name" ? "Material / Kode" : key === "current_stock" ? "Stok" : key.toUpperCase() })),
   rows: [Object.fromEntries(keys.map(key => [key, key === "rm_name" ? "Material A" : 123]))],
   total: 1,
   periods: [{ month: 1, year: 2026 }, { month: 2, year: 2026 }, { month: 3, year: 2026 }],
   history_periods: [{ month: 1, year: 2026 }, { month: 2, year: 2026 }, { month: 3, year: 2026 }],
   po_periods: [{ month: 1, year: 2026 }],
   group: "FFO",
  };
  const html = renderRmPlanningTableReport(input);
  expect((html.match(/<table class="print-exact">/g) ?? []).length).toBe(1);
  expect((html.match(/Material A/g) ?? []).length).toBe(1);
  expect(html).not.toContain('<section class="report-sheet">');
  expect(html).toContain("padding:1px;overflow-wrap:normal");
  expect(html).toContain("Laporan Rekomendasi Pengadaan Material");
 });

 it("prints material name above barcode and CUKUP for zero recommendation like Legacy", () => {
  const input: ResponseForecastRmReportDTO = {
   title: "Rekomendasi FFO", group: "FFO", total: 1, periods: [], history_periods: [], po_periods: [],
   columns: [{ key: "rm_name", label: "Material" }, { key: "recommendation", label: "Rekomendasi" }],
   rows: [{ rm_name: "Oil", recommendation: 0 }],
   presentation: [{ rm_code: "RM-001", effective_horizon: 1, need_purchase_sign: "zero", forecast_cells: [] }],
  };
  const html = renderRmPlanningTableReport(input);
  expect(html).toContain("<strong>Oil</strong>RM-001");
  expect(html).toContain("CUKUP</span></td>");
  expect(html).toContain("Material / Barcode</th>");
 });

});

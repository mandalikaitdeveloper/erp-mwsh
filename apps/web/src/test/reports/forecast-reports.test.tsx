// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { useTableReportSelection } from "@/hooks/use-table-report-selection";
import { buildForecastTableReportRequest } from "@/features/forecast/use.forecast-report";
import { buildRmPlanningTableReportRequest } from "@/features/forecast/rm/use.planning-report";
import { renderForecastTableReport } from "@/features/forecast/components/forecast-print";
import { renderRmPlanningTableReport } from "@/features/forecast/rm/planning-report";

// S8 BR18: the selected ids of the FG and Others reports are item ids (UUIDs).
const ITEM_ONE = "11111111-1111-4111-8111-111111111111";
const ITEM_TWO = "22222222-2222-4222-8222-222222222222";

describe("Forecast FG/Others report snapshots", () => {
    it("keeps PURE/DISPLAY, period filters and picker order while ALL omits selection and paging", () => {
        const options = { scope: "ALL" as const, query: { page: 3, take: 25, search: "Item", horizon: 4, start_year: 2026, start_month: 10, export_columns: "legacy", is_others: true }, columnIds: ["select", "forecast-values", "fg_name", "actions"], selectedIds: [ITEM_ONE, ITEM_TWO], exportMode: "PURE" as const };
        const body = buildForecastTableReportRequest(options);
        expect(body).not.toHaveProperty("selected_ids");
        expect(body.query).not.toHaveProperty("page");
        expect(body.query).not.toHaveProperty("take");
        expect(body.query).not.toHaveProperty("export_columns");
        expect(body.query).toMatchObject({ search: "Item", horizon: 4, start_year: 2026, start_month: 10, is_others: true, export_mode: "PURE" });
        expect(body.columns).toEqual(["forecast-values", "fg_name"]);
        expect(buildForecastTableReportRequest({ ...options, scope: "SELECTED" })).toHaveProperty("selected_ids", [ITEM_ONE, ITEM_TWO]);
    });

    it("sends the Sales History months that the screen shows, and omits the field when the screen gives none", () => {
        const base = { scope: "ALL" as const, columnIds: ["fg_code", "sales-history"], selectedIds: [] };
        expect(buildForecastTableReportRequest({ ...base, query: { horizon: 4, sales_history_view: 6 } }).query).toMatchObject({ sales_history_view: 6 });
        expect(buildForecastTableReportRequest({ ...base, query: { horizon: 4 } }).query?.sales_history_view).toBeUndefined();
        expect(buildRmPlanningTableReportRequest({ query: { group: "FFO", sales_history_view: 12 }, columnIds: ["name", "sales-history"], selectedItemIds: [] }).query).toMatchObject({ sales_history_view: 12 });
        expect(buildRmPlanningTableReportRequest({ query: { group: "FFO" }, columnIds: ["name"], selectedItemIds: [] }).query?.sales_history_view).toBeUndefined();
    });
});
describe("RM reports", () => {
    it("ALL ignores selectedItemIds and legacy query selection for all four recommendation datasets", () => {
        for (const group of [undefined, "FFO", "FP_IMPORT", "FP_LOCAL"] as const) {
            const options = { query: { group, visibility: "VISIBLE" as const, page: 3, take: 25, selected_item_ids: "legacy", export_columns: "legacy", po_months: 6 }, columnIds: ["name", "forecast-values"], selectedItemIds: ["one", "two"] };
            const body = buildRmPlanningTableReportRequest(options);
            expect(body).toMatchObject({ scope: "ALL", columns: ["name", "forecast-values"] });
            expect(body).not.toHaveProperty("selected_ids");
            expect(body.query).not.toHaveProperty("selected_item_ids");
            expect(body.query).not.toHaveProperty("export_columns");
            expect(body.query).not.toHaveProperty("page");
            expect(body.query).toMatchObject({ group, visibility: "VISIBLE", po_months: 6 });
        }
    });
});
it("renders 200 server rows through the existing forecast document and signatures with escaped content", () => {
    const report = { title: "Forecast FG", columns: [{ key: "fg_name", label: "Nama FG" }, { key: "forecast-values:2026:10", label: "FC Oct" }], rows: Array.from({ length: 200 }, (_, index) => ({ fg_name: index === 199 ? "Outside page <script>" : `FG${index}`, "forecast-values:2026:10": index })), total: 200, periods: [{ year: 2026, month: 10 }], history_periods: [], safety_window_months: 4 };
    const html = renderForecastTableReport(report, { fullName: "Actor", position: "PPIC", division: "Production" });
    expect(html).toContain("Outside page &lt;script&gt;");
    expect(html).toContain("fg-report");
    expect(html).toContain("safety-window");
    expect(html).toContain("Actor");
    expect(html).toContain("Disetujui Oleh:");
});
it("renders RM dynamic PO/history and recommendations without treating flat rows as old DTOs", () => {
    const report = { title: "Rekomendasi FFO", columns: [{ key: "name", label: "Material" }, { key: "open_po_monthly:2026:10", label: "PO Oct" }, { key: "recommendation", label: "Rekomendasi" }], rows: [{ name: "Material outside page", "open_po_monthly:2026:10": 15, recommendation: 25 }], total: 1, periods: [], history_periods: [], po_periods: [{ year: 2026, month: 10 }], group: "FFO" };
    const html = renderRmPlanningTableReport(report);
    expect(html).toContain("Material outside page");
    expect(html).toContain("rm-report");
    expect(html).toContain("openpo");
    expect(html).toContain("Rekomendasi FFO");
});


it("preserves FG/Others/RM selection across pages and sorting, clears all pages, and resets membership filters", () => {
    for (const dataset of ["forecast.fg", "forecast.others", "forecast.rm.FFO"]) {
        const query = { page: 1, take: 25, sortBy: "sku" as const, sortOrder: "asc" as "asc" | "desc", search: "same", start_month: 10, start_year: 2026 };
        const initialProps = { actor: "actor-a", dataset, query };
        const { result, rerender, unmount } = renderHook(useTableReportSelection, { initialProps });
        act(() => result.current.onRowSelectionChange({ [ITEM_ONE]: true, unchecked: false }));
        rerender({ ...initialProps, query: { ...query, page: 2, take: 50, sortOrder: "desc" } });
        act(() => result.current.onRowSelectionChange(previous => ({ ...previous, [ITEM_TWO]: true })));
        expect(result.current.selectedIds).toEqual([ITEM_ONE, ITEM_TWO]);
        const body = buildForecastTableReportRequest({ scope: "SELECTED", query, columnIds: ["fg_name"], selectedIds: result.current.selectedIds });
        expect(body).toHaveProperty("selected_ids", [ITEM_ONE, ITEM_TWO]);
        act(() => result.current.clearSelection());
        expect(result.current.selectedCount).toBe(0);
        act(() => result.current.onRowSelectionChange({ [ITEM_ONE]: true }));
        rerender({ ...initialProps, query: { ...query, search: "changed" } });
        expect(result.current.selectedCount).toBe(0);
        act(() => result.current.onRowSelectionChange({ [ITEM_ONE]: true }));
        rerender({ ...initialProps, actor: "actor-b" });
        expect(result.current.selectedCount).toBe(0);
        act(() => result.current.onRowSelectionChange({ [ITEM_ONE]: true }));
        rerender({ ...initialProps, dataset: `${dataset}.changed` });
        expect(result.current.selectedCount).toBe(0);
        unmount();
    }
});

it("preserves RM per-row horizon, overrides, shortages, purchase sign and source labels from validated metadata", () => {
    const report = { title: "Rekomendasi FFO", columns: [{ key: "sku", label: "SKU" }, { key: "name", label: "Material" }, { key: "forecast-values:2026:10", label: "NEED Oct" }, { key: "total_need", label: "Total Need" }, { key: "need_produce", label: "Need" }], rows: [{ sku: "RM001", name: "Material", "forecast-values:2026:10": 10, total_need: 40, need_produce: "Pembelian 20" }], total: 1, periods: [{ year: 2026, month: 10 }], history_periods: [], po_periods: [], group: "FFO", visibility: "HIDDEN", source_modes: ["FG_BOM"], presentation: [{ sku: "RM001", effective_horizon: 4, need_purchase_sign: "positive", forecast_cells: [{ year: 2026, month: 10, in_horizon: true, manual_override: true, allocation_shortage: true }] }] };
    const html = renderRmPlanningTableReport(report);
    const rmDoc = new DOMParser().parseFromString(html, "text/html");
    expect(rmDoc.querySelector("tbody td.code")?.textContent).toContain("RM001");
    expect(rmDoc.querySelector("tbody td.name")?.textContent).not.toContain("RM001");
    expect(html).toContain("10 *");
    expect(html).toContain("in-horizon manual-override allocation-shortage");
    expect(html).toContain("rm-need-positive");
    // Recommendation (group) prints use the Legacy layout: horizon lives in the header, not per cell, and no metadata subtitle.
    expect(html).toContain("Total Need (Horizon)</th>");
    expect(html).toContain('<td class="num reference">40</td>');
    expect(html).toContain("Laporan Rekomendasi Pengadaan Material");
    const planningReport = { ...report, group: undefined };
    const planning = renderRmPlanningTableReport(planningReport);
    expect(planning).toContain("40 (4 bln)");
    expect(planning).toContain("WO tersembunyi");
    expect(planning).toContain("Forecast FG / BOM");
});


it("keeps decimal stock and historical sales while rounding forecast and safety display", () => {
    const report = { title: "Forecast", columns: [{ key: "current_stock", label: "Stock" }, { key: "sales-history:2026:9", label: "ACT Sep" }, { key: "forecast-values:2026:10", label: "FC Oct" }, { key: "safety_stock", label: "Safety" }], rows: [{ current_stock: 12.34, "sales-history:2026:9": 56.78, "forecast-values:2026:10": 90.6, safety_stock: 20.7 }], total: 1, periods: [{ year: 2026, month: 10 }], history_periods: [{ year: 2026, month: 9 }] };
    const html = renderForecastTableReport(report);
    expect(html).toContain("12,34");
    expect(html).toContain("56,78");
    expect(html).toContain(">91<");
    expect(html).toContain(">21<");
});

it("prints the saved model as one line under the correct FG or RM name", () => {
    for (const item of [
        { key: "fg_name", render: renderForecastTableReport, metadata: {}, title: "Forecast FG", label: "Nama FG" },
        { key: "name", render: renderRmPlanningTableReport, metadata: { po_periods: [] }, title: "Master RM", label: "Nama RM" },
        { key: "name", render: renderRmPlanningTableReport, metadata: { po_periods: [], group: "FFO" }, title: "Rekomendasi FFO", label: "Nama RM" },
    ]) {
        const report = {
            title: item.title, columns: [{ key: item.key, label: item.label }, { key: "model_used", label: "Model" }],
            rows: [{ [item.key]: "Produk <script>", model_used: "HOLT_WINTERS" }, { [item.key]: "Produk B", model_used: null }],
            total: 2, periods: [], history_periods: [], ...item.metadata,
        };
        const doc = new DOMParser().parseFromString(item.render(report), "text/html");
        const names = doc.querySelectorAll("tbody td.name");
        expect(names[0]?.textContent).toContain("Produk <script>");
        expect(names[0]?.querySelector(".forecast-model-label")?.textContent).toBe("Model · Holt-Winters");
        expect(names[0]?.querySelector("script")).toBeNull();
        expect(names[1]?.textContent).toContain("Produk B");
        expect(names[1]?.querySelector(".forecast-model-label")).toBeNull();
        expect(Boolean(names[0]?.querySelector("strong"))).toBe(Boolean(names[1]?.querySelector("strong")));
        expect(doc.querySelectorAll("thead th")).toHaveLength(2);
    }
});

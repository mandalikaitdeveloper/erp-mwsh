import { QueryForecastRmSchema, type QueryForecastRmDTO, type ResponseForecastRmDTO } from "@erp/shared/forecast/rm/rm-forecast.schema";
import { RmPlanningColumnSchema, type RmPlanningColumnDTO } from "@erp/shared/forecast/rm/rm-planning.schema";
import { renderCanonicalPrintHtml, type PrintReportIdentity } from "@/lib/utils/print-report";
import { formatForecastPeriod } from "../components/period-label";
import { deriveOpenPoPeriods } from "./open-po-periods";

export function visibleRmPlanningColumns(ids: readonly string[]): RmPlanningColumnDTO[] {
    return [...new Set(ids)].flatMap((id) => {
        const parsed = RmPlanningColumnSchema.safeParse(id);
        return parsed.success ? [parsed.data] : [];
    });
}

export function buildRmPlanningReportQuery(query: QueryForecastRmDTO, columnIds: readonly string[], selectedSlugs: readonly string[]): QueryForecastRmDTO {
    const { page: _page, take: _take, selected_rm_slugs: _selected, ...filters } = query;
    const columns = visibleRmPlanningColumns(columnIds);
    if (!columns.length) throw new Error("Pilih minimal satu kolom laporan");
    return QueryForecastRmSchema.parse({ ...filters, export_mode: "table", export_columns: columns.join(","), ...(selectedSlugs.length ? { selected_rm_slugs: [...new Set(selectedSlugs)].join(",") } : {}) });
}

const labels: Record<RmPlanningColumnDTO, string> = {
    rm_code: "Kode RM", rm_name: "Nama RM", lead_time: "Lead Time", moq: "MOQ",
    "sales-history": "Riwayat Penjualan", "forecast-values": "Kebutuhan / Bulan", mape: "MAPE",
    total_forecast: "Total Forecast", safety_stock: "Safety Stock", total_demand: "Total Demand", need_produce: "Need Produce",
    recipe_safety_stock_avg: "Recipe Safety Stock", add_ss_ratio: "% Safety", total_need: "Total Need", recommendation: "Rekomendasi",
    workorder: "Workorder", current_stock: "Stok", net_stock: "Net Stock", current_stock_open_po: "Stok + Open PO",
    open_po_monthly: "Open PO / Bulan", total_po: "Total PO", supplier_group: "Grup Supplier", source: "Sumber", total_need_two_months: "Total Need 2 Bulan",
};

function valueFor(row: ResponseForecastRmDTO, id: RmPlanningColumnDTO): string | number | null | undefined {
    switch (id) {
        case "total_need": return row.planning?.total_need;
        case "safety_stock": return row.planning?.safety_stock;
        case "total_need_two_months": return row.planning?.total_need_two_months;
        case "recommendation": return row.planning?.recommendation_quantity;
        case "supplier_group": return row.planning?.group;
        case "source": return row.planning?.source;
        case "workorder": return row.work_order_status && row.work_order_quantity !== null ? `${row.work_order_status}: ${row.work_order_quantity}` : "—";
        case "current_stock_open_po": return row.available_stock;
        case "recipe_safety_stock_avg": return row.effective_safety_stock;
        case "total_po": return row.open_po_quantity;
        case "sales-history": case "forecast-values": case "open_po_monthly": return undefined;
        default: return row[id];
    }
}

export function renderRmPlanningReport(rows: ResponseForecastRmDTO[], query: QueryForecastRmDTO, columnIds: readonly string[], preparedBy?: PrintReportIdentity): string {
    const anchor = { month: query.start_month ?? query.month ?? new Date().getMonth() + 1, year: query.start_year ?? query.year ?? new Date().getFullYear() };
    const periods = Array.from({ length: query.horizon ?? 4 }, (_, offset) => {
        const index = anchor.year * 12 + anchor.month - 1 + offset;
        return { month: index % 12 + 1, year: Math.floor(index / 12) };
    });
    const historyPeriods = new Map<string, { month: number; year: number }>();
    for (const row of rows) for (const period of row.sales_history ?? []) historyPeriods.set(`${period.year}-${period.month}`, period);
    const history = [...historyPeriods.values()].sort((a,b) => a.year - b.year || a.month - b.month);
    const poPeriods = deriveOpenPoPeriods(rows.map((row) => row.open_po_monthly ?? []), anchor, query.po_months ?? 3);
    const columns = visibleRmPlanningColumns(columnIds).flatMap((id) => {
        const dynamic = id === "forecast-values" ? periods : id === "sales-history" ? history : id === "open_po_monthly" ? poPeriods : null;
        return dynamic ? dynamic.map((period) => ({ key: `${id}:${period.year}:${period.month}`, label: `${labels[id]} ${formatForecastPeriod(period.month, period.year)}` })) : [{ key: id, label: labels[id] }];
    });
    const reportRows = rows.map((row) => {
        const values: Record<string, string | number | null | undefined> = {};
        for (const id of visibleRmPlanningColumns(columnIds)) values[id] = valueFor(row, id);
        for (const period of periods) values[`forecast-values:${period.year}:${period.month}`] = row.planning?.monthly?.find((item) => item.year === period.year && item.month === period.month)?.effective_need;
        for (const period of history) values[`sales-history:${period.year}:${period.month}`] = row.sales_history?.find((item) => item.year === period.year && item.month === period.month)?.actual_sales;
        for (const period of poPeriods) values[`open_po_monthly:${period.year}:${period.month}`] = row.open_po_monthly?.find((item) => item.year === period.year && item.month === period.month)?.quantity ?? 0;
        return values;
    });
    const modes = [...new Set(rows.map((row) => row.planning?.source ?? "Tidak tersedia"))];
    const modeLabel = modes.length ? modes.join(", ") : "Tidak tersedia";
    return renderCanonicalPrintHtml({ title: "RM Recommendation", subtitle: `${formatForecastPeriod(anchor.month, anchor.year)} • Horizon ${query.horizon ?? 4} bulan • ${query.group ?? "Semua grup"} • ${query.visibility ?? "VISIBLE"} • Mode: ${modeLabel}`, columns, rows: reportRows, preparedBy });
}

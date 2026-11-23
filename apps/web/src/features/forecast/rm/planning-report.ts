import type { ResponseTableReportDTO } from "@erp/shared/report/report.schema";
import { ResponseForecastRmPrintReportSchema } from "@erp/shared/forecast/rm/rm-forecast.schema";
import { QueryForecastRmSchema, type QueryForecastRmDTO, type ResponseForecastRmDTO } from "@erp/shared/forecast/rm/rm-forecast.schema";
import { RmPlanningColumnSchema, type RmPlanningColumnDTO } from "@erp/shared/forecast/rm/rm-planning.schema";
import type { PrintReportIdentity } from "@/lib/utils/print-report";
import type { ResponseSignOffDTO } from "@erp/shared/forecast/sign-off/sign-off.schema";
import { formatRmEngineNeedPurchase, renderMaterialForecastPrint, renderRecommendationPrint, type PrintReportCell } from "../components/forecast-print";
import { formatForecastModelLabel } from "../model-label";
import { formatForecastPeriod } from "../components/period-label";
import { deriveOpenPoPeriods } from "./open-po-periods";
import { isMasterRmColumn } from "./master-columns";
import { planningNeedCells } from "./recommendation-state";

const printNumberFormatter = new Intl.NumberFormat("id-ID", { maximumFractionDigits: 0 });
const formatPrintQuantity = (value: number): string => printNumberFormatter.format(Math.round(value));

export function visibleRmPlanningColumns(ids: readonly string[]): RmPlanningColumnDTO[] {
    return [...new Set(ids)].flatMap((id) => {
        const parsed = RmPlanningColumnSchema.safeParse(id);
        return parsed.success ? [parsed.data] : [];
    });
}

export function buildRmPlanningReportQuery(query: QueryForecastRmDTO, columnIds: readonly string[], selectedSlugs: readonly string[]): QueryForecastRmDTO {
    const { page: _page, take: _take, selected_rm_slugs: _selected, ...filters } = query;
    const columns = visibleRmPlanningColumns(columnIds).filter((id) => query.group !== undefined || isMasterRmColumn(id));
    if (!columns.length) throw new Error("Pilih minimal satu kolom laporan");
    return QueryForecastRmSchema.parse({ ...filters, export_mode: "table", export_columns: columns.join(","), ...(selectedSlugs.length ? { selected_rm_slugs: [...new Set(selectedSlugs)].join(",") } : {}) });
}

const labels: Record<RmPlanningColumnDTO, string> = {
    rm_code: "Kode RM", rm_name: "Nama RM", lead_time: "Lead Time", moq: "MOQ",
    "sales-history": "Riwayat Penjualan", "forecast-values": "Kebutuhan / Bulan", mape: "MAPE",
    total_forecast: "Total Forecast", safety_stock: "Safety Stock", total_demand: "Total Demand", need_produce: "Need Produce",
    recipe_safety_stock_avg: "Recipe Safety Stock", add_ss_ratio: "% Safety", total_need: "Total Need", recommendation: "Rekomendasi", recommendation_base: "Rekomendasi Base", recommendation_correction: "Koreksi Rekomendasi",
    workorder: "Workorder", current_stock: "Stok", in_qc: "Di QC", net_stock: "Net Stock", current_stock_open_po: "Stok + Open PO",
    open_po_monthly: "Open PO / Bulan", total_po: "Total PO", supplier_group: "Grup Supplier", source: "Sumber", total_need_two_months: "Total Need 2 Bulan",
    note: "Catatan",
};

type RmReportColumn = {
    key: string;
    id: RmPlanningColumnDTO;
    label: string;
    period?: { month: number; year: number };
};

function valueFor(row: ResponseForecastRmDTO, id: RmPlanningColumnDTO, recommendation: boolean): string | number | null | undefined {
    switch (id) {
        case "total_need": return recommendation ? row.planning?.total_need : row.total_need;
        case "safety_stock": return row.planning?.safety_stock ?? (recommendation ? undefined : row.safety_stock);
        case "total_need_two_months": return row.planning?.total_need_two_months;
        case "recommendation": return recommendation ? row.planning?.recommendation_quantity : row.recommendation_quantity;
        case "recommendation_correction": return recommendation ? row.recommendation_correction?.quantity ?? "—" : undefined;
        // anchor-group BR19: the member Base; the anchor row and an RM outside a group have none.
        case "recommendation_base": return recommendation ? row.planning?.anchor?.base_recommendation_quantity ?? "—" : undefined;
        case "need_produce": return recommendation ? row.need_produce : formatRmEngineNeedPurchase(row);
        case "supplier_group": return row.planning?.group;
        case "source": return row.planning?.source;
        case "workorder": return row.work_order_status && row.work_order_quantity !== null ? `${row.work_order_status}: ${formatPrintQuantity(row.work_order_quantity)}` : "—";
        case "current_stock_open_po": return row.available_stock;
        case "recipe_safety_stock_avg": return row.planning?.safety_stock ?? row.effective_safety_stock;
        case "total_po": return row.open_po_quantity;
        // README handover-to-fg BR12: HOLD + GOOD in QC warehouses, apart from the stock column.
        case "in_qc": return row.in_qc_quantity ?? 0;
        // rm-notes A1: the note of the read month; the print helper escapes the text.
        case "note": return row.note?.text ?? "—";
        case "sales-history": case "forecast-values": case "open_po_monthly": return undefined;
        default: return row[id];
    }
}

export function renderRmPlanningReport(rows: ResponseForecastRmDTO[], query: QueryForecastRmDTO, columnIds: readonly string[], preparedBy?: PrintReportIdentity): string {
    const recommendation = query.group !== undefined;
    const anchor = { month: query.start_month ?? query.month ?? new Date().getMonth() + 1, year: query.start_year ?? query.year ?? new Date().getFullYear() };
    const periods = Array.from({ length: query.horizon ?? 4 }, (_, offset) => {
        const index = anchor.year * 12 + anchor.month - 1 + offset;
        return { month: index % 12 + 1, year: Math.floor(index / 12) };
    });
    const historyPeriods = new Map<string, { month: number; year: number }>();
    for (const row of rows) for (const period of row.sales_history ?? []) historyPeriods.set(`${period.year}-${period.month}`, period);
    const history = [...historyPeriods.values()].sort((a,b) => a.year - b.year || a.month - b.month);
    const poPeriods = deriveOpenPoPeriods(rows.map((row) => row.open_po_monthly ?? []), anchor, query.po_months ?? 3);
    const columns = visibleRmPlanningColumns(columnIds).filter((id) => recommendation || isMasterRmColumn(id)).flatMap<RmReportColumn>((id) => {
        const dynamic = id === "forecast-values" ? periods : id === "sales-history" ? history : id === "open_po_monthly" ? poPeriods : null;
        return dynamic ? dynamic.map((period) => ({ key: `${id}:${period.year}:${period.month}`, id, period, label: `${id === "sales-history" ? "ACT" : id === "open_po_monthly" ? "PO" : recommendation ? "NEED" : "FC"} ${formatForecastPeriod(period.month, period.year)}` })) : [{ key: id, id, period: undefined, label: id === "rm_name" && recommendation ? "Material / Kode" : id === "need_produce" && !recommendation ? "Need Purchase" : id === "recommendation" && query.group === "TESTER" ? "Final Rekomendasi" : labels[id] }];
    });
    const reportRows = rows.map((row) => {
        const values: Record<string, string | number | null | undefined> = {};
        for (const id of visibleRmPlanningColumns(columnIds)) values[id] = valueFor(row, id, recommendation);
        for (const period of periods) {
            const engineMonth = row.monthly_data?.find(item => item.year === period.year && item.month === period.month);
            values[`forecast-values:${period.year}:${period.month}`] = recommendation
                ? row.planning?.monthly?.find(item => item.year === period.year && item.month === period.month)?.effective_need
                : engineMonth?.final_forecast ?? engineMonth?.base_forecast;
        }
        for (const period of history) values[`sales-history:${period.year}:${period.month}`] = row.sales_history?.find((item) => item.year === period.year && item.month === period.month)?.actual_sales;
        for (const period of poPeriods) values[`open_po_monthly:${period.year}:${period.month}`] = row.open_po_monthly?.find((item) => item.year === period.year && item.month === period.month)?.quantity ?? 0;
        return { row, values };
    });
    const modes = [...new Set(rows.map((row) => row.planning?.source ?? "Tidak tersedia"))];
    const modeLabel = modes.length ? modes.map(mode => mode === "FG_BOM" ? "Forecast FG / BOM" : mode === "RM_ENGINE" ? "Forecast RM" : mode).join(", ") : "Tidak tersedia";
    const title = query.group === "FFO" ? "Rekomendasi FFO" : query.group === "FP_IMPORT" ? "Rekomendasi FP Import" : query.group === "FP_LOCAL" ? "Rekomendasi FP Local" : query.group === "TESTER" ? "Rekomendasi Kertas Tester" : "Master RM";
    const tones: Partial<Record<RmPlanningColumnDTO, string>> = {
        rm_name: "name", rm_code: "code", "sales-history": "sales", "forecast-values": "forecast",
        total_forecast: "total-forecast", safety_stock: "safety", recipe_safety_stock_avg: "safety",
        total_demand: "demand", total_need: "reference", recommendation: "quantity",
        net_stock: "stock", current_stock: "stock", in_qc: "stock", current_stock_open_po: "stock", open_po_monthly: "openpo", total_po: "openpo",
    };
    const headers = columns.map(column => ({ value: column.label, className: tones[column.id] ?? "" }));
    const cells = reportRows.map(({ row, values }) => columns.map(column => {
        const raw = values[column.key];
        const tone = tones[column.id] ?? "";
        const value = typeof raw === "number" ? `${formatPrintQuantity(raw)}${column.id === "mape" || column.id === "add_ss_ratio" ? "%" : ""}` : raw;
        if (column.id === "need_produce") {
            const anchorMonth = row.monthly_data?.[0];
            const need = recommendation ? row.need_produce : anchorMonth ? (anchorMonth.final_forecast ?? anchorMonth.base_forecast) - row.current_stock : row.need_produce;
            return { value: need > 0 ? `Pembelian ${formatPrintQuantity(need)}` : need < 0 ? `Sisa ${formatPrintQuantity(Math.abs(need))}` : "0",
                className: `num rm-need ${need > 0 ? "rm-need-positive" : need < 0 ? "rm-need-negative" : "rm-need-zero"}` };
        }
        if (column.id === "rm_name" && recommendation) return { className: "name", parts: [{ value: row.rm_code ?? "—", bold: true }, { value: ` ${row.rm_name}` }] };
        if (column.id === "rm_code") return { className: "code", parts: [{ value: raw ?? "—", bold: true }] };
        if (recommendation && column.id === "forecast-values" && column.period) {
            const period = column.period;
            const month = row.planning?.monthly.find(item => item.month === period.month && item.year === period.year);
            const overridden = month?.override_need != null;
            const inHorizon = periods.findIndex(item => item.month === period.month && item.year === period.year) < (row.planning?.effective_horizon ?? 0);
            const allocation = planningNeedCells(row.planning?.monthly ?? [], periods, row.planning?.effective_horizon ?? 0, row.net_stock ?? 0)
                .find(item => item.month === period.month && item.year === period.year);
            return { value: value == null ? value : `${value}${overridden ? " *" : ""}`, className: `num forecast${inHorizon ? " in-horizon" : ""}${overridden ? " manual-override" : ""}${allocation?.insufficient ? " allocation-shortage" : ""}` };
        }
        const horizon = recommendation ? row.planning?.effective_horizon : row.total_need_horizon_effective;
        return { value: column.id === "total_need" && value != null && horizon != null ? `${value} (${horizon} bln)` : value,
            className: `${typeof raw === "number" ? "num " : ""}${tone}` };
    }));
    return renderMaterialForecastPrint(title, `${formatForecastPeriod(anchor.month, anchor.year)} • Horizon ${query.horizon ?? 4} bulan • ${query.visibility === "HIDDEN" ? "WO tersembunyi" : "Terlihat"} • Mode: ${modeLabel}${recommendation ? " • * override manual; latar abu = horizon RM" : ""}`, headers, cells, preparedBy);
}

/** Render server-projected cells without rebuilding planning calculations. */
/** `partial`: the table holds only part of the unit, so the print adds the partial note. `signOff` is the fresh sign-off view of the group; only a group print (the Recommendation) shows it. */
export function renderRmPlanningTableReport(input: ResponseTableReportDTO, preparedBy?: PrintReportIdentity, signOff?: ResponseSignOffDTO, partial = false): string {
    const report = ResponseForecastRmPrintReportSchema.parse(input);
    const tones: Record<string, string> = { rm_name: "name", rm_code: "code", total_forecast: "total-forecast", safety_stock: "safety", recipe_safety_stock_avg: "safety", total_demand: "demand", total_need: "reference", recommendation: "quantity", net_stock: "stock", current_stock: "stock", in_qc: "stock", current_stock_open_po: "stock", total_po: "openpo", need_produce: "rm-need" };
    const tone = (key: string): string => key.startsWith("sales-history:") ? "sales" : key.startsWith("forecast-values:") ? "forecast" : key.startsWith("open_po_monthly:") ? "openpo" : tones[key] ?? "";
    const legacyLabels: Record<string, string> = { rm_name: "Material / Barcode", recipe_safety_stock_avg: "Safety", net_stock: "Net Stock", current_stock_open_po: "Current Stock + Open PO", lead_time: "LT", total_need: "Total Need (Horizon)", recommendation: "Rekomendasi", total_po: "Total Open PO", workorder: "Work Order" };
    // anchor-group BR19: the TESTER report keeps the server label "Final Rekomendasi".
    const legacyLabel = (key: string): string | undefined => report.group === "TESTER" && key === "recommendation" ? undefined : legacyLabels[key];
    const columns = report.columns.filter(column => column.key !== "model_used");
    const headers = columns.map(column => ({ value: report.group ? legacyLabel(column.key) ?? (column.key === "current_stock" ? "Stok Fisik" : column.label) : column.label, className: tone(column.key) }));
    const cells = report.rows.map((row, rowIndex) => columns.map((column): PrintReportCell => {
        const raw = row[column.key];
        const presentation = report.presentation?.[rowIndex];
        const value = typeof raw === "number" ? `${formatPrintQuantity(raw)}${column.key === "mape" || column.key === "add_ss_ratio" ? "%" : ""}` : typeof raw === "boolean" ? raw ? "Ya" : "Tidak" : raw ?? "—";
        if (column.key === "rm_name") {
            const model = formatForecastModelLabel(row.model_used);
            if (report.group || model) {
                const parts: NonNullable<PrintReportCell["parts"]> = [{ value, bold: Boolean(report.group) }];
                if (model) parts.push({ value: model, modelLabel: true });
                if (report.group) parts.push({ value: presentation?.rm_code ?? "—" });
                return { className: "name", parts };
            }
        }
        if (column.key === "recommendation" && report.group && typeof raw === "number") return {
            value: raw > 0 ? value : "CUKUP", className: `num quantity ${raw > 0 ? "recommendation-positive" : "recommendation-enough"}`,
        };
        if (report.group && column.key === "total_need") return { value, className: "num reference" };
        if (column.key === "rm_code") return { className: "code", parts: [{ value, bold: true }] };
        if (column.key === "need_produce") {
            const sign = presentation?.need_purchase_sign;
            const label = typeof raw === "number" && sign ? sign === "positive" ? `Pembelian ${value}` : sign === "negative" ? `Sisa ${formatPrintQuantity(Math.abs(raw))}` : "0" : value;
            return { value: label, className: `num rm-need${sign ? ` rm-need-${sign}` : ""}` };
        }
        if (column.key.startsWith("forecast-values:") && report.group) {
            const flags = presentation?.forecast_cells.find(cell => column.key === `forecast-values:${cell.year}:${cell.month}`);
            return { value: raw == null ? value : `${value}${flags?.manual_override ? " *" : ""}`, className: `num forecast${flags?.in_horizon ? " in-horizon" : ""}${flags?.manual_override ? " manual-override" : ""}${flags?.allocation_shortage ? " allocation-shortage" : ""}` };
        }
        return { value: column.key === "total_need" && raw != null && presentation?.effective_horizon ? `${value} (${presentation.effective_horizon} bln)` : value, className: `${column.key === "rm_name" ? "" : "num "}${tone(column.key)}` };
    }));
    const modes = report.source_modes?.map(mode => mode === "FG_BOM" ? "Forecast FG / BOM" : "Forecast RM").join(", ") || "Tidak tersedia";
    const anchor = report.periods[0];
    const subtitle = `${anchor ? formatForecastPeriod(anchor.month, anchor.year) : ""} • Horizon ${report.periods.length} bulan • ${report.visibility === "HIDDEN" ? "WO tersembunyi" : "Terlihat"} • Mode: ${modes}${report.group ? " • * override manual; latar abu = horizon RM" : ""}`;
    if (report.group) return renderRecommendationPrint(report.title, headers, cells, signOff, partial);
    return renderMaterialForecastPrint(report.title, subtitle, headers, cells, preparedBy);
}

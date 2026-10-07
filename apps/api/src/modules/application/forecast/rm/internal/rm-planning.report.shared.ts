import type {
    QueryForecastRmDTO,
    ResponseForecastRmDTO,
} from "@erp/shared/forecast/rm/rm-forecast.schema";
import type { RmPlanningColumnDTO } from "@erp/shared/forecast/rm/rm-planning.schema";
import { deriveOpenPoPeriods } from "@erp/shared/forecast/rm/open-po-periods";
import { BadRequestError } from "../../../../../lib/errors.js";
import { getForecastRm } from "./rm-forecast.read.shared.js";
import type { ForecastRmReadDb } from "./rm-forecast.db.shared.js";

const REPORT_MAX_ROWS = 50_000;
const REPORT_PAGE_SIZE = 500;

export const DEFAULT_RM_PLANNING_COLUMNS: RmPlanningColumnDTO[] = [
    "rm_code", "rm_name", "supplier_group", "source", "forecast-values",
    "safety_stock", "total_need", "total_need_two_months", "recommendation",
    "current_stock", "net_stock", "current_stock_open_po", "total_po", "workorder",
];

type CsvValue = string | number;

/**
 * Complete filtered table dataset for exports. Honors filters/sorting via the
 * same list scope, then restricts to an explicit selection. A selection that
 * does not belong to the current filtered scope is rejected.
 */
export const getRmPlanningReport = async (
    db: ForecastRmReadDb,
    query: QueryForecastRmDTO,
): Promise<ResponseForecastRmDTO[]> => {
    const selectedSlugs = query.selected_rm_slugs
        ? query.selected_rm_slugs.split(",")
        : undefined;

    const reportQuery: QueryForecastRmDTO = {
        ...query,
        page: undefined,
        take: undefined,
        export_mode: undefined,
        export_columns: undefined,
        selected_rm_slugs: undefined,
    };

    const rows: ResponseForecastRmDTO[] = [];
    let page = 1;
    let total = 0;
    do {
        const result = await getForecastRm(db, { ...reportQuery, page, take: REPORT_PAGE_SIZE });
        total = result.total;
        if (total > REPORT_MAX_ROWS) {
            throw new BadRequestError("Export melebihi batas 50.000 baris");
        }
        rows.push(...result.items);
        page += 1;
        if (result.items.length === 0) break;
    } while (rows.length < total);

    if (!selectedSlugs) return rows;

    const present = new Set(rows.map((row) => row.rm_slug));
    const invalid = selectedSlugs.filter((slug) => !present.has(slug));
    if (invalid.length > 0) {
        throw new BadRequestError("Pilihan RM tidak sesuai dengan filter saat ini");
    }
    const wanted = new Set(selectedSlugs);
    return rows.filter((row) => wanted.has(row.rm_slug));
};

const HEADERS: Record<string, string> = {
    rm_code: "RM_CODE",
    rm_name: "RM_NAME",
    lead_time: "LEAD_TIME",
    moq: "MOQ",
    mape: "MAPE",
    total_forecast: "TOTAL_FORECAST",
    safety_stock: "SAFETY_STOCK",
    total_demand: "TOTAL_DEMAND",
    need_produce: "NEED_PRODUCE",
    recipe_safety_stock_avg: "RECIPE_SAFETY_STOCK_AVG",
    add_ss_ratio: "ADD_SS_RATIO",
    total_need: "TOTAL_NEED",
    recommendation: "RECOMMENDATION",
    workorder: "WORKORDER_QTY",
    current_stock: "CURRENT_STOCK",
    net_stock: "NET_STOCK",
    current_stock_open_po: "CURRENT_STOCK_OPEN_PO",
    total_po: "TOTAL_PO",
    supplier_group: "SUPPLIER_GROUP",
    source: "SOURCE",
    total_need_two_months: "TOTAL_NEED_TWO_MONTHS",
};

const singleValue = (id: string, row: ResponseForecastRmDTO): CsvValue => {
    switch (id) {
        case "rm_code": return row.rm_code ?? "";
        case "rm_name": return row.rm_name;
        case "lead_time": return row.lead_time ?? "";
        case "moq": return row.moq;
        case "mape": return row.mape ?? "";
        case "total_forecast": return row.total_forecast;
        case "safety_stock": return row.planning?.safety_stock ?? row.safety_stock;
        case "total_demand": return row.total_demand;
        case "need_produce": return row.need_produce;
        case "recipe_safety_stock_avg": return row.effective_safety_stock;
        case "add_ss_ratio": return row.add_ss_ratio;
        case "total_need": return row.planning?.total_need ?? row.total_need;
        case "recommendation": return row.planning?.recommendation_quantity ?? row.recommendation_quantity;
        case "workorder": return row.work_order_quantity ?? "";
        case "current_stock": return row.current_stock;
        case "net_stock": return row.net_stock;
        case "current_stock_open_po": return row.available_stock;
        case "total_po": return row.open_po_quantity;
        case "supplier_group": return row.planning?.group ?? "";
        case "source": return row.planning?.source ?? "";
        case "total_need_two_months": return row.planning?.total_need_two_months ?? "";
        default: throw new BadRequestError("Kolom export tidak valid");
    }
};

const MONTH_EXPANDING = new Set(["forecast-values", "open_po_monthly", "sales-history"]);

type ColumnPlan = { header: string; cell: (row: ResponseForecastRmDTO) => CsvValue };

const buildColumnPlan = (columns: RmPlanningColumnDTO[], rows: ResponseForecastRmDTO[], query: QueryForecastRmDTO): ColumnPlan[] => {
    const first = rows[0];
    const archivedMaster = query.group === undefined && first?.history?.state === "COMPLETE" && first.history.source === "RM_ENGINE";
    const now = new Date();
    const anchor = {
        month: query.start_month ?? first?.planning?.monthly[0]?.month ?? now.getUTCMonth() + 1,
        year: query.start_year ?? first?.planning?.monthly[0]?.year ?? now.getUTCFullYear(),
    };
    const plan: ColumnPlan[] = [];
    for (const id of columns) {
        if (id === "forecast-values") {
            for (const month of (archivedMaster ? first?.monthly_data : first?.planning?.monthly) ?? []) {
                plan.push({
                    header: `${archivedMaster ? "FC" : "NEED"}_${month.month}/${month.year}`,
                    cell: (row) => archivedMaster
                        ? (() => { const entry = row.monthly_data.find((m) => m.month === month.month && m.year === month.year); return entry?.final_forecast ?? entry?.base_forecast ?? ""; })()
                        : row.planning?.monthly.find((m) => m.month === month.month && m.year === month.year)?.effective_need ?? "",
                });
            }
        } else if (id === "open_po_monthly") {
            for (const month of deriveOpenPoPeriods(rows.map((row) => row.open_po_monthly), anchor, query.po_months ?? 3)) {
                plan.push({
                    header: `OPEN_PO_${month.month}/${month.year}`,
                    cell: (row) => row.open_po_monthly.find(
                        (m) => m.month === month.month && m.year === month.year,
                    )?.quantity ?? 0,
                });
            }
        } else if (id === "sales-history") {
            for (const entry of first?.sales_history ?? []) {
                plan.push({
                    header: `SALES_${entry.month}/${entry.year}`,
                    cell: (row) => row.sales_history.find(
                        (h) => h.month === entry.month && h.year === entry.year,
                    )?.actual_sales ?? 0,
                });
            }
        } else if (MONTH_EXPANDING.has(id)) {
            throw new BadRequestError("Kolom export tidak valid");
        } else {
            plan.push({ header: HEADERS[id] ?? id.toUpperCase(), cell: (row) => archivedMaster && id === "total_need" ? row.total_need : archivedMaster && id === "recommendation" ? row.recommendation_quantity : archivedMaster && id === "safety_stock" ? row.safety_stock : singleValue(id, row) });
        }
    }
    return plan;
};

const csvCell = (value: CsvValue): string => {
    if (typeof value === "number") return String(Math.round(value));
    const guarded = /^(?:[\u0000-\u001f\u007f]|[\s\u0000-\u001f\u007f]*[=+\-@])/u.test(value) ? `'${value}` : value;
    return /[",\r\n]/.test(guarded) ? `"${guarded.replace(/"/g, '""')}"` : guarded;
};

/** RFC 4180 CSV with UTF-8 BOM + CRLF; formula-injection guarded on text cells. */
export const buildRmPlanningTableCsv = (
    rows: ResponseForecastRmDTO[],
    columns: RmPlanningColumnDTO[],
    query: QueryForecastRmDTO = {},
): Buffer => {
    const plan = buildColumnPlan(columns, rows, query);
    const lines = [plan.map((column) => csvCell(column.header)).join(",")];
    for (const row of rows) {
        lines.push(plan.map((column) => csvCell(column.cell(row))).join(","));
    }
    return Buffer.from(`\uFEFF${lines.join("\r\n")}\r\n`, "utf8");
};

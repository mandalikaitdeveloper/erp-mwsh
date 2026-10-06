import { finalizeHistory } from "./history/history.capture.shared.js";
import type { RequestForecastHistoryDTO } from "@erp/shared/forecast/history/history.schema";
import { findHistoryHeader, parseHistoryContext } from "./history/history.read.shared.js";
import { exportCsv as exportHistoryCsv } from "./history/history.service.js";
import { BadRequestError, ConflictError } from "../../../lib/errors.js";
import prisma from "../../../config/prisma.js";
import type {
    RequestForecastDTO,
    QueryForecastDTO,
    ResponseForecastDTO,
    ResponseForecastListDTO,
    ResponseForecastRunDTO,
    ResponseForecastResetDTO,
    ResponseForecastCountDTO,
    ResponseForecastMutationDTO,
} from "./forecast.schema.js";
import {
    runForecast,
} from "./internal/forecast.run.shared.js";
import {
    getForecast,
    getForecastDetail,
} from "./internal/forecast.read.shared.js";
import {
    updateManualForecast,
    updateOthersSafetyPercentage as updateOthersSafetyPercentageMutation,
    updateSafetyRatio,
} from "./internal/forecast.mutation.shared.js";
import {
    deleteForecastByPeriod,
    resetForecastByFg,
    bulkResetForecast,
    bulkResetOthersForecast,
} from "./internal/forecast.reset.shared.js";
import { buildForecastReportColumns, isForecastReportColumnId } from "@erp/shared/forecast/forecast-report";

export { buildSafetyStockResetWhere } from "./internal/forecast.period.utils.js";

const DEFAULT_FORECAST_HORIZON = 4;
const EXPORT_MAX_ROWS = 50_000;
const EXPORT_PAGE_SIZE = 500;

const csvEscape = (value: unknown): string => {
    const original = value == null ? "" : String(typeof value === "number" ? Math.round(value) : value);
    // Only text is untrusted spreadsheet input; real negative numeric cells
    // retain their numeric representation in both report projections.
    const text = typeof value === "string" && /^(?:[\u0000-\u001f\u007f]|[\s\u0000-\u001f\u007f]*[=+\-@])/u.test(original)
        ? `'${original}` : original;
    return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
};

const toCsv = (headers: string[], rows: Record<string, unknown>[]): Buffer => {
    const lines = [headers.map(csvEscape).join(",")];
    for (const row of rows) lines.push(headers.map((header) => csvEscape(row[header])).join(","));
    return Buffer.from(`\uFEFF${lines.join("\r\n")}\r\n`, "utf8");
};




export const run = async (
    body: Pick<RequestForecastDTO, "fg_slug" | "horizon" | "model_used"> &
        Required<Pick<RequestForecastDTO, "start_month" | "start_year">>,
    actorEmail: string,
): Promise<ResponseForecastRunDTO> =>
    runForecast(prisma, body, actorEmail);

export const get = async (
    query: QueryForecastDTO,
): Promise<ResponseForecastListDTO> =>
    getForecast(prisma, query);

const CSV_MONTHS_SHORT = [
    "Jan", "Feb", "Mar", "Apr", "Mei", "Jun",
    "Jul", "Agu", "Sep", "Okt", "Nov", "Des",
];

const csvProductionNote = (row: ResponseForecastDTO): string => {
    if (row.need_produce > 0) return "PERLU PRODUKSI";
    const surplus = Math.round(row.stock_surplus).toLocaleString("id-ID");
    const base = `STOK CUKUP - SISA ${surplus}`;
    const covered = row.stock_covered_until;
    return covered
        ? `${base} (s/d ${CSV_MONTHS_SHORT[covered.month - 1]}'${String(covered.year).slice(-2)})`
        : base;
};

export const exportCsv = async (query: QueryForecastDTO): Promise<Buffer> => {
    const current = new Date();
    const archived = await findHistoryHeader(prisma, query.is_others ? "FG_OTHERS" : "FG_GENERAL",
        query.start_year ?? current.getUTCFullYear(), query.start_month ?? current.getUTCMonth() + 1);
    if (archived) {
        const context = parseHistoryContext(archived);
        if (context.state !== "COMPLETE") throw new ConflictError("Snapshot lengkap untuk periode ini tidak tersedia", "FORECAST_HISTORY_INCOMPLETE");
        return exportHistoryCsv(archived.id, {
            search: query.search, sortBy: query.sortBy, sortOrder: query.sortOrder,
            export_columns: query.export_columns, export_mode: query.export_mode,
        });
    }
    const pure = query.export_mode === "PURE";
    const selectedIds = query.export_columns?.split(",").filter(isForecastReportColumnId);
    if (pure && selectedIds?.every((id) => id === "need_produce")) {
        throw new BadRequestError("Pilih minimal satu kolom selain Need Produce untuk Pure Forecast.");
    }
    const now = new Date();
    const exportQuery = { ...query, start_year: query.start_year ?? now.getUTCFullYear(), start_month: query.start_month ?? now.getUTCMonth() + 1 };
    const rows: ResponseForecastDTO[] = [];
    let page = 1;
    let total = 0;
    do {
        const result = await getForecast(prisma, { ...exportQuery, page, take: EXPORT_PAGE_SIZE }, EXPORT_MAX_ROWS);
        total = result.total;
        rows.push(...result.items);
        page += 1;
        if (result.items.length === 0) break;
    } while (rows.length < total);
    if (query.export_columns !== undefined) {
        const columns = buildForecastReportColumns(rows, selectedIds ?? [], undefined, query.export_mode);
        return toCsv(columns.map((column) => column.label), rows.map((row) =>
            Object.fromEntries(columns.map((column) => [column.label, column.value(row)])),
        ));
    }
    const headers = ["FG_SLUG", "FG_CODE", "FG_NAME", "MONTH", "YEAR", "BASE_FORECAST", "GROSS_FORECAST", pure ? "PURE_FORECAST" : "FINAL_FORECAST", "MODEL_USED", "STATUS",
        ...(pure ? ["CURRENT_STOCK"] : ["NEED_PRODUCE", "KETERANGAN_PRODUKSI", "CURRENT_STOCK", "RECOMMENDATION_QUANTITY"])];
    return toCsv(headers, rows.flatMap((row) => {
        const note = csvProductionNote(row);
        return row.monthly_data.map((month) => ({
            FG_SLUG: row.fg_slug, FG_CODE: row.fg_code, FG_NAME: row.fg_name,
            MONTH: month.month, YEAR: month.year, BASE_FORECAST: month.base_forecast,
            GROSS_FORECAST: month.gross_forecast, FINAL_FORECAST: month.final_forecast,
            PURE_FORECAST: month.gross_forecast ?? month.base_forecast,
            MODEL_USED: month.model_used, STATUS: month.status, NEED_PRODUCE: row.need_produce,
            KETERANGAN_PRODUKSI: note,
            CURRENT_STOCK: row.current_stock, RECOMMENDATION_QUANTITY: row.need_produce,
        }));
    }));
};

export const detail = async (
    fg_slug: string,
    month: number,
    year: number,
    horizon = DEFAULT_FORECAST_HORIZON,
): Promise<ResponseForecastDTO> =>
    getForecastDetail(prisma, fg_slug, month, year, horizon);

export const updateManual = async (
    body: Required<Pick<RequestForecastDTO, "fg_slug" | "month" | "year">> &
        Pick<RequestForecastDTO, "final_forecast" | "additional_ratio">,
    actorEmail: string,
): Promise<ResponseForecastMutationDTO> =>
    updateManualForecast(prisma, body, actorEmail);

export const updateOthersSafetyPercentage = async (
    body: Required<Pick<RequestForecastDTO, "fg_slug" | "safety_percentage">>,
    actorEmail: string,
): Promise<ResponseForecastMutationDTO> =>
    updateOthersSafetyPercentageMutation(prisma, body, actorEmail);

export const upsertSafetyRatio = async (
    body: Required<
        Pick<RequestForecastDTO, "fg_slug" | "month" | "year" | "add_ss_ratio">
    >,
    actorEmail: string,
): Promise<ResponseForecastMutationDTO> =>
    updateSafetyRatio(prisma, body, actorEmail);

export const finalize = async (
    data: Pick<RequestForecastHistoryDTO, "month" | "year"> & Partial<Pick<RequestForecastHistoryDTO, "horizon">>,
    actorEmail: string,
): Promise<ResponseForecastCountDTO> => {
    const result = await finalizeHistory(prisma, { scope: "FG_GENERAL", month: data.month, year: data.year, horizon: data.horizon ?? 4 }, actorEmail);
    return { count: result.finalizedCount, history: result.context };
};

export const finalizeOthers = async (
    data: Pick<RequestForecastHistoryDTO, "month" | "year"> & Partial<Pick<RequestForecastHistoryDTO, "horizon">>,
    actorEmail: string,
): Promise<ResponseForecastCountDTO> => {
    const result = await finalizeHistory(prisma, { scope: "FG_OTHERS", month: data.month, year: data.year, horizon: data.horizon ?? 4 }, actorEmail);
    return { count: result.finalizedCount, history: result.context };
};

export const deleteByPeriod = async (
    data: Required<Pick<QueryForecastDTO, "month" | "year">>,
    actorEmail: string,
): Promise<ResponseForecastResetDTO> =>
    deleteForecastByPeriod(prisma, data, actorEmail);

export const resetByFg = async (
    fg_slug: string,
    month: number,
    year: number,
    actorEmail: string,
): Promise<ResponseForecastResetDTO> =>
    resetForecastByFg(prisma, fg_slug, month, year, actorEmail);

export const bulkReset = async (
    fg_slugs: string[],
    month: number,
    year: number,
    actorEmail: string,
): Promise<ResponseForecastResetDTO> =>
    bulkResetForecast(prisma, fg_slugs, month, year, actorEmail);

export const bulkResetOthers = async (
    fg_slugs: string[],
    month: number,
    year: number,
    actorEmail: string,
): Promise<ResponseForecastResetDTO> =>
    bulkResetOthersForecast(prisma, fg_slugs, month, year, actorEmail);

import { canShowForecastModel, resolveForecastModel } from "@erp/shared/forecast/model-label";
import { BadRequestError } from "../../../lib/errors.js";
import prisma from "../../../config/prisma.js";
import type { AuditActor } from "../../../lib/activity-logger.js";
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
    finalizeForecastPeriod,
    finalizeOthersForecastPeriod,
    unfinalizeForecastPeriod,
    unfinalizeOthersForecastPeriod,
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
const MODEL_OMITTED_REPORT_COLUMNS = ["safety_stock_outlet", "safety_stock_warehouse"] as const;
const OTHERS_SAFETY_REPORT_COLUMNS = ["safety_percentage", "safety_stock", ...MODEL_OMITTED_REPORT_COLUMNS] as const;
// Every safety value an FG Others report cell can read; each reads 0 (D4). `safety_stock_ratio` is the %SAFETY SYSTEM cell.
const OTHERS_ZERO_REPORT_KEYS: ReadonlySet<string> = new Set([...OTHERS_SAFETY_REPORT_COLUMNS, "safety_stock_ratio"]);

const csvEscape = (value: unknown): string => {
    const original = value == null ? "" : String(typeof value === "number" ? Math.round(value) : value);
    // Only text is untrusted spreadsheet input; real negative numeric cells
    // retain their numeric representation in both report projections.
    const text = typeof value === "string" && /^(?:[\u0000-\u001f\u007f]|[\s\u0000-\u001f\u007f]*[=+\-@])/u.test(original)
        ? `'${original}` : original;
    return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
};

/** CSV identifies each FG by SIZE and TYPE right after its name (or code, when the name is hidden). */
const withCsvFgIdentity = <T extends string>(ids: readonly T[]): (T | "fg_size" | "fg_category")[] => {
    const rest = ids.filter((id) => id !== "fg_size" && id !== "fg_category");
    const name = rest.indexOf("fg_name" as T);
    const anchor = name >= 0 ? name : rest.indexOf("fg_code" as T);
    return anchor < 0 ? rest : [...rest.slice(0, anchor + 1), "fg_size", "fg_category", ...rest.slice(anchor + 1)];
};

const toCsv = (headers: string[], rows: Record<string, unknown>[]): Buffer => {
    const lines = [headers.map(csvEscape).join(",")];
    for (const row of rows) lines.push(headers.map((header) => csvEscape(row[header])).join(","));
    return Buffer.from(`\uFEFF${lines.join("\r\n")}\r\n`, "utf8");
};




export const run = async (
    body: Pick<RequestForecastDTO, "item_id" | "horizon" | "model_used"> &
        Required<Pick<RequestForecastDTO, "start_month" | "start_year">>,
    actorEmail: string,
): Promise<ResponseForecastRunDTO> =>
    runForecast(prisma, body, actorEmail);

/**
 * BR1, BR8, BR9: ranks, sort candidates, the page, and the projection read one snapshot, like the reports.
 * A group edit between two of these reads can no longer move an FG into another scope mid-request.
 * S22: maxWait 5 s plus timeout 50 s is 55 s, under the 60 s request timeout of `app.ts`, so the
 * transaction never holds a connection after the HTTP 504. `statement_timeout` also stops a SQL
 * statement that still runs when the budget ends.
 */
export const get = async (
    query: QueryForecastDTO,
): Promise<ResponseForecastListDTO> => {
    const { Prisma } = await import("@prisma/client");
    return prisma.$transaction(async (tx) => {
        await tx.$executeRaw`SET LOCAL statement_timeout = '50s'`;
        await tx.$executeRaw`SET TRANSACTION READ ONLY`;
        return getForecast(tx, query);
    }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead, maxWait: 5_000, timeout: 50_000 });
};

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
    const pure = query.export_mode === "PURE";
    const selectedIds = query.export_columns?.split(",").filter(isForecastReportColumnId);
    if (pure && selectedIds?.every((id) => id === "need_produce")) {
        throw new BadRequestError("Pilih minimal satu kolom selain Need Produce untuk Pure Forecast.");
    }
    const now = new Date();
    const exportQuery = { ...query, start_year: query.start_year ?? now.getUTCFullYear(), start_month: query.start_month ?? now.getUTCMonth() + 1 };
    const { Prisma } = await import("@prisma/client");
    const rows = await prisma.$transaction(async tx => {
        await tx.$executeRaw`SET TRANSACTION READ ONLY`;
        return (await getForecast(tx, exportQuery, EXPORT_MAX_ROWS, { maxRows: EXPORT_MAX_ROWS })).items;
    }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead, timeout: 120_000 });
    if (query.export_columns !== undefined) {
        const columns = buildForecastReportColumns(rows, withCsvFgIdentity(selectedIds ?? []), undefined, query.export_mode, "CSV");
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
    data: Required<Pick<RequestForecastDTO, "month" | "year">>,
    actorEmail: string,
): Promise<ResponseForecastCountDTO> =>
    finalizeForecastPeriod(prisma, data, actorEmail);

export const finalizeOthers = async (
    data: Required<Pick<RequestForecastDTO, "month" | "year">>,
    actorEmail: string,
): Promise<ResponseForecastCountDTO> =>
    finalizeOthersForecastPeriod(prisma, data, actorEmail);

export const unfinalize = async (
    data: Required<Pick<RequestForecastDTO, "month" | "year">>,
    actorEmail: string,
): Promise<ResponseForecastCountDTO> =>
    unfinalizeForecastPeriod(prisma, data, actorEmail);

export const unfinalizeOthers = async (
    data: Required<Pick<RequestForecastDTO, "month" | "year">>,
    actorEmail: string,
): Promise<ResponseForecastCountDTO> =>
    unfinalizeOthersForecastPeriod(prisma, data, actorEmail);

export const deleteByPeriod = async (
    data: Required<Pick<QueryForecastDTO, "month" | "year">>,
    actor: AuditActor,
): Promise<ResponseForecastResetDTO> =>
    deleteForecastByPeriod(prisma, data, actor);

export const resetByFg = async (
    fg_slug: string,
    month: number,
    year: number,
    actor: AuditActor,
): Promise<ResponseForecastResetDTO> =>
    resetForecastByFg(prisma, fg_slug, month, year, actor);

export const bulkReset = async (
    fg_slugs: string[],
    month: number,
    year: number,
    actor: AuditActor,
): Promise<ResponseForecastResetDTO> =>
    bulkResetForecast(prisma, fg_slugs, month, year, actor);

export const bulkResetOthers = async (
    fg_slugs: string[],
    month: number,
    year: number,
    actor: AuditActor,
): Promise<ResponseForecastResetDTO> =>
    bulkResetOthersForecast(prisma, fg_slugs, month, year, actor);

export const reportRows = async (request: import("@erp/shared/forecast/forecast.schema").RequestForecastPrintReportDTO, target: "PRINT" | "CSV" = "PRINT"): Promise<import("@erp/shared/forecast/forecast.schema").ResponseForecastPrintReportDTO> => {
    const { ResponseForecastPrintReportSchema } = await import("@erp/shared/forecast/forecast.schema");
    const { Prisma } = await import("@prisma/client");
    const query: QueryForecastDTO = { ...request.query, start_month: request.query?.start_month ?? request.query?.month, start_year: request.query?.start_year ?? request.query?.year };
    return prisma.$transaction(async tx => {
        await tx.$executeRaw`SET TRANSACTION READ ONLY`;
        const result = await getForecast(tx, query, undefined, { selectedSlugs: request.scope === "SELECTED" ? request.selected_ids : undefined, maxRows: EXPORT_MAX_ROWS });
        const now = new Date();
        const anchor = { year: query.start_year ?? now.getUTCFullYear(), month: query.start_month ?? now.getUTCMonth() + 1 };
        const periods = Array.from({ length: query.horizon ?? 4 }, (_, i) => { const date = new Date(Date.UTC(anchor.year, anchor.month - 1 + i, 1)); return { year: date.getUTCFullYear(), month: date.getUTCMonth() + 1 }; });
        const settings = await tx.forecastSetting.findUnique({ where: { id: 1 } });
        // The months the screen shows (display filter), else the months of Forecast Settings.
        const historyMonths = query.sales_history_view ?? settings?.sales_history_months ?? 3;
        const history_periods = Array.from({ length: historyMonths }, (_, i) => { const date = new Date(Date.UTC(anchor.year, anchor.month - 1 - historyMonths + i, 1)); return { year: date.getUTCFullYear(), month: date.getUTCMonth() + 1 }; });
        const modelMethod = canShowForecastModel(settings ?? { forecast_method: "MODEL", fg_forecast_active: true });
        // The default columns hide what the method does not use: Toko and Gudang in Model (D3), every safety column of an FG Others (D4).
        const omittedByDefault: readonly string[] = query.is_others ? OTHERS_SAFETY_REPORT_COLUMNS : modelMethod ? MODEL_OMITTED_REPORT_COLUMNS : [];
        const selection = request.columns ?? ["fg_code", "fg_name", "sales-history", "forecast-values", "total_forecast", "safety_stock", "safety_stock_outlet", "safety_stock_warehouse", "total_demand", "current_stock", "need_produce"].filter(key => !omittedByDefault.includes(key));
        const requested = target === "CSV" ? withCsvFgIdentity(selection) : selection;
        const showModel = !query.is_others && modelMethod;
        const plan = requested.flatMap(key => {
            if (key === "model_used" && target === "PRINT") {
                return [{ key, label: "Model", value: (row: ResponseForecastDTO) => showModel ? resolveForecastModel(row.monthly_data) : null }];
            }
            if (key === "forecast_group_id" && target === "PRINT") return [{ key, label: "Grup ID", value: (row: ResponseForecastDTO) => row.forecast_group?.id ?? null }];
            if (key === "forecast_group_name" && target === "PRINT") return [{ key, label: "Grup", value: (row: ResponseForecastDTO) => row.forecast_group?.name ?? null }];
            if (key === "forecast_group_rank" && target === "PRINT") return [{ key, label: "Peringkat Grup", value: (row: ResponseForecastDTO) => row.forecast_group_rank ?? null }];
            if (key === "sales-history" || key === "forecast-values") {
                return (key === "sales-history" ? history_periods : periods).map(period => ({ key: `${key}:${period.year}:${period.month}`, label: `${key === "sales-history" ? "ACT" : "FC"} ${CSV_MONTHS_SHORT[period.month - 1]} ${period.year}`, value: (row: ResponseForecastDTO) => {
                    if (key === "sales-history") return row.sales_history.find(p => p.year === period.year && p.month === period.month)?.actual_sales ?? null;
                    const value = row.monthly_data.find(p => p.year === period.year && p.month === period.month);
                    return query.export_mode === "PURE" ? value?.gross_forecast ?? value?.base_forecast ?? null : value?.final_forecast ?? value?.base_forecast ?? null;
                } }));
            }
            if (key.includes(":")) {
                const [macro, year, month] = key.split(":");
                const period = { year: Number(year), month: Number(month) };
                const valid = (macro === "sales-history" ? history_periods : periods).some(p => p.year === period.year && p.month === period.month);
                if (!valid) throw new BadRequestError("Kolom periode tidak tersedia.");
                return [{ key, label: `${macro === "sales-history" ? "ACT" : "FC"} ${CSV_MONTHS_SHORT[period.month - 1]} ${period.year}`, value: (row: ResponseForecastDTO) => macro === "sales-history" ? row.sales_history.find(p => p.year === period.year && p.month === period.month)?.actual_sales ?? null : (() => { const value = row.monthly_data.find(p => p.year === period.year && p.month === period.month); return query.export_mode === "PURE" ? value?.gross_forecast ?? value?.base_forecast ?? null : value?.final_forecast ?? value?.base_forecast ?? null; })() }];
            }
            if (key === "need_produce" && query.export_mode !== "PURE") return [{ key, label: "Need Produce", value: (row: ResponseForecastDTO) => {
                const number = (value: number) => new Intl.NumberFormat("id-ID", { maximumFractionDigits: 0 }).format(Math.round(value));
                if (row.need_produce > 0) return `Produksi ${number(row.need_produce)}`;
                const base = `Sisa ${number(row.stock_surplus)}`;
                return row.stock_covered_until ? `${base} s/d ${CSV_MONTHS_SHORT[row.stock_covered_until.month - 1]} ${row.stock_covered_until.year}` : base;
            } }];
            if (key === "safety_stock_ratio") return [{ key, label: "%SAFETY SYSTEM", value: (row: ResponseForecastDTO) => query.is_others ? 0 : row.safety_stock_summary?.safety_stock_ratio ?? null }];
            if (!isForecastReportColumnId(key)) throw new BadRequestError("Kolom tidak tersedia.");
            const columns = buildForecastReportColumns(result.items, [key], periods, query.export_mode ?? "DISPLAY", target);
            // An old request that names a safety value for an FG Others gets 0 (D4); the stored values stay.
            return columns.map((column, i) => {
                const planKey = key === "add_ss_ratio" && i === 0 ? "safety_stock_ratio" : key;
                return { key: planKey, label: column.label, value: query.is_others && OTHERS_ZERO_REPORT_KEYS.has(planKey) ? () => 0 : column.value };
            });
        });
        if (!plan.length || new Set(plan.map(column => column.key)).size !== plan.length) throw new BadRequestError("Pilih minimal satu kolom laporan tanpa duplikasi.");
        return ResponseForecastPrintReportSchema.parse({ title: query.is_others ? "Forecast Others" : "Forecast FG", columns: plan.map(p => ({ key: p.key, label: p.label })), rows: result.items.map(row => Object.fromEntries(plan.map(p => [p.key, p.value(row) ?? null]))), total: result.items.length, periods, history_periods, fg_forecast_active: settings?.fg_forecast_active ?? true, safety_window_months: settings?.safety_window_months ?? 4, export_mode: query.export_mode ?? "DISPLAY" });
    }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead, timeout: 120_000 });
};
export const reportOthersRows = (request: import("@erp/shared/forecast/forecast.schema").RequestForecastOthersReportDTO) => reportRows({ ...request, query: { ...request.query, is_others: true } });
export const reportCsv = async (request: import("@erp/shared/forecast/forecast.schema").RequestForecastReportDTO) => {
    const data = await reportRows(request, "CSV");
    const lines = [data.columns.map(c => csvEscape(c.label)).join(","), ...data.rows.map(row => data.columns.map(c => csvEscape(row[c.key])).join(","))];
    return Buffer.from(`\uFEFF${lines.join("\r\n")}\r\n`, "utf8");
};
export const reportOthersCsv = (request: import("@erp/shared/forecast/forecast.schema").RequestForecastOthersReportDTO) => reportCsv({ ...request, query: { ...request.query, is_others: true } });

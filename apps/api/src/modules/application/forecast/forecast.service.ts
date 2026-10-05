import prisma from "../../../config/prisma.js";
import type {
    RequestForecastDTO,
    QueryForecastDTO,
    ResponseForecastDTO,
    ResponseForecastRunDTO,
    ResponseForecastResetDTO,
    ResponseForecastCountDTO,
    ResponseForecastMutationDTO,
} from "./forecast.schema.js";
import type { PaginatedResponse } from "../../../types/index.js";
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
} from "./internal/forecast.mutation.shared.js";
import {
    deleteForecastByPeriod,
    resetForecastByFg,
    bulkResetForecast,
    bulkResetOthersForecast,
} from "./internal/forecast.reset.shared.js";
import { BadRequestError } from "../../../lib/errors.js";

export { buildSafetyStockResetWhere } from "./internal/forecast.period.utils.js";

const DEFAULT_FORECAST_HORIZON = 4;
const EXPORT_MAX_ROWS = 50_000;
const EXPORT_PAGE_SIZE = 500;

const csvEscape = (value: unknown): string => {
    const text = value == null ? "" : String(value);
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
): Promise<PaginatedResponse<ResponseForecastDTO, QueryForecastDTO>> =>
    getForecast(prisma, query);

export const exportCsv = async (query: QueryForecastDTO): Promise<Buffer> => {
    const rows: ResponseForecastDTO[] = [];
    let page = 1;
    let total = 0;
    do {
        const result = await getForecast(prisma, { ...query, page, take: EXPORT_PAGE_SIZE });
        total = result.total;
        if (total > EXPORT_MAX_ROWS) throw new BadRequestError("Export melebihi batas 50.000 baris");
        rows.push(...result.items);
        page += 1;
        if (result.items.length === 0) break;
    } while (rows.length < total);
    const headers = ["FG_SLUG", "FG_CODE", "FG_NAME", "MONTH", "YEAR", "BASE_FORECAST", "FINAL_FORECAST", "STATUS", "NEED_PRODUCE", "CURRENT_STOCK", "RECOMMENDATION_QUANTITY"];
    return toCsv(headers, rows.flatMap((row) => {
        const anchor = row.monthly_data[0];
        const needProduce = anchor
            ? (anchor.final_forecast ?? anchor.base_forecast) - (anchor.model_used === "PERCENTAGE" ? 0 : row.current_stock)
            : row.need_produce;
        return row.monthly_data.map((month) => ({
            FG_SLUG: row.fg_slug, FG_CODE: row.fg_code, FG_NAME: row.fg_name,
            MONTH: month.month, YEAR: month.year, BASE_FORECAST: month.base_forecast,
            FINAL_FORECAST: month.final_forecast, STATUS: month.status, NEED_PRODUCE: needProduce,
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

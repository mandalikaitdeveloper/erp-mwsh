import prisma from "../../../config/prisma.js";
import type {
    RequestForecastDTO,
    QueryForecastDTO,
    ResponseForecastDTO,
    ResponseForecastRunDTO,
    ResponseForecastResetDTO,
    ResponseForecastCountDTO,
    ResponseForecastMutationDTO,
    RequestForecastSettingDTO,
    ResponseForecastSettingDTO,
} from "./forecast.schema.js";
import type { PaginatedResponse } from "../../../types/index.js";
import type { SelectedFG } from "./internal/forecast.types.shared.js";
import {
    buildSafetyStockResetWhere,
} from "./internal/forecast.period.utils.js";
import {
    groupRowsByFg,
    prepareRunCandidates,
    processRunChunk,
    runForecast,
} from "./internal/forecast.run.shared.js";
import {
    getForecast,
    getForecastDetail,
} from "./internal/forecast.read.shared.js";
import {
    updateManualForecast,
    updateSafetyRatio,
    finalizeForecastPeriod,
    type ManualForecastRequest,
    type SafetyRatioRequest,
} from "./internal/forecast.mutation.shared.js";
import {
    deleteForecastByPeriod,
    resetForecastByFg,
    bulkResetForecast,
} from "./internal/forecast.reset.shared.js";
import {
    getForecastSetting,
    updateForecastSetting,
} from "./internal/forecast.settings.shared.js";

export { buildSafetyStockResetWhere } from "./internal/forecast.period.utils.js";

const DEFAULT_FORECAST_HORIZON = 4;
const FORECAST_RUN_CHUNK_SIZE = 500;
const FORECAST_RUN_TRANSACTION_TIMEOUT_MS = 120_000;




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

export const getSettingResponse =
    async (): Promise<ResponseForecastSettingDTO> =>
        getForecastSetting(prisma);

export const updateSetting = async (
    body: RequestForecastSettingDTO,
    actorEmail: string,
): Promise<ResponseForecastSettingDTO> =>
    updateForecastSetting(prisma, body, actorEmail);


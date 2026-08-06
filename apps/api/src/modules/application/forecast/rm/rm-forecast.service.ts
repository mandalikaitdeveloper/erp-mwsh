import prisma from "../../../../config/prisma.js";
import type {
    RequestForecastRmDTO,
    QueryForecastRmDTO,
    ResponseForecastRmDTO,
    ResponseForecastRmRunDTO,
    ResponseForecastRmResetDTO,
    ResponseForecastRmCountDTO,
    ResponseForecastRmMutationDTO,
} from "@erp/shared/forecast/rm/rm-forecast.schema";
import type { PaginatedResponse } from "../../../../types/index.js";
import { runRmForecast } from "./internal/rm-forecast.run.shared.js";
import {
    getForecastRm,
    getForecastRmDetail,
} from "./internal/rm-forecast.read.shared.js";
import {
    updateManualRmForecast,
    updateSafetyRatioRm,
    finalizeForecastRmPeriod,
} from "./internal/rm-forecast.mutation.shared.js";
import {
    deleteForecastRmByPeriod,
    resetForecastRmByRm,
    bulkResetForecastRm,
} from "./internal/rm-forecast.reset.shared.js";

const DEFAULT_FORECAST_HORIZON = 4;

export const run = async (
    body: Pick<RequestForecastRmDTO, "rm_slug" | "horizon" | "model_used"> &
        Required<Pick<RequestForecastRmDTO, "start_month" | "start_year">>,
    actorEmail: string,
): Promise<ResponseForecastRmRunDTO> => runRmForecast(prisma, body, actorEmail);

export const get = async (
    query: QueryForecastRmDTO,
): Promise<PaginatedResponse<ResponseForecastRmDTO, QueryForecastRmDTO>> =>
    getForecastRm(prisma, query);

export const detail = async (
    rm_slug: string,
    month: number,
    year: number,
    horizon = DEFAULT_FORECAST_HORIZON,
): Promise<ResponseForecastRmDTO> =>
    getForecastRmDetail(prisma, rm_slug, month, year, horizon);

export const updateManual = async (
    body: Required<Pick<RequestForecastRmDTO, "rm_slug" | "month" | "year">> &
        Pick<RequestForecastRmDTO, "final_forecast" | "additional_ratio">,
    actorEmail: string,
): Promise<ResponseForecastRmMutationDTO> =>
    updateManualRmForecast(prisma, body, actorEmail);

export const upsertSafetyRatio = async (
    body: Required<
        Pick<RequestForecastRmDTO, "rm_slug" | "month" | "year" | "add_ss_ratio">
    >,
    actorEmail: string,
): Promise<ResponseForecastRmMutationDTO> =>
    updateSafetyRatioRm(prisma, body, actorEmail);

export const finalize = async (
    data: Required<Pick<RequestForecastRmDTO, "month" | "year">>,
    actorEmail: string,
): Promise<ResponseForecastRmCountDTO> =>
    finalizeForecastRmPeriod(prisma, data, actorEmail);

export const deleteByPeriod = async (
    data: Required<Pick<QueryForecastRmDTO, "month" | "year">>,
    actorEmail: string,
): Promise<ResponseForecastRmResetDTO> =>
    deleteForecastRmByPeriod(prisma, data, actorEmail);

export const resetByRm = async (
    rm_slug: string,
    month: number,
    year: number,
    actorEmail: string,
): Promise<ResponseForecastRmResetDTO> =>
    resetForecastRmByRm(prisma, rm_slug, month, year, actorEmail);

export const bulkReset = async (
    rm_slugs: string[],
    month: number,
    year: number,
    actorEmail: string,
): Promise<ResponseForecastRmResetDTO> =>
    bulkResetForecastRm(prisma, rm_slugs, month, year, actorEmail);
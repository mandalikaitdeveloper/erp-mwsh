import type { Context } from "hono";
import { sendSuccess } from "../../../lib/api.response.js";
import { getValidated } from "../../../lib/validator.js";
import { logActivity } from "../../../lib/activity-logger.js";
import * as forecastService from "./forecast.service.js";
import type {
    RunForecastRequestDTO, QueryForecastDTO, ParamForecastDTO, DetailForecastQueryDTO,
    FinalizeForecastRequestDTO, DeleteForecastByPeriodQueryDTO,
    UpdateManualForecastRequestDTO, UpsertSafetyRatioRequestDTO, ForecastSettingRequestDTO,
} from "./forecast.schema.js";
import type { RequestUser } from "../../../types/index.js";

export const runHandler = async (c: Context) => {
    const body = getValidated<RunForecastRequestDTO>(c, "json");
    const actorEmail = (c.get("user") as RequestUser).email;
    const result = await forecastService.run(body, actorEmail);
    await logActivity(c, "CREATE", `Forecast Run: ${result.processed_records} record(s) untuk ${body.start_month}/${body.start_year}`);
    return sendSuccess(c, result, 201);
};

export const listHandler = async (c: Context) => {
    const query = getValidated<QueryForecastDTO>(c, "query");
    return sendSuccess(c, await forecastService.get(query), 200);
};

export const detailHandler = async (c: Context) => {
    const { fg_id } = getValidated<ParamForecastDTO>(c, "param");
    const q = getValidated<DetailForecastQueryDTO>(c, "query");
    const month = Number(q.month);
    const year = Number(q.year);
    const result = await forecastService.detail(fg_id, month, year);
    return sendSuccess(c, result, 200);
};

export const manualUpdateHandler = async (c: Context) => {
    const body = getValidated<UpdateManualForecastRequestDTO>(c, "json");
    const actorEmail = (c.get("user") as RequestUser).email;
    const result = await forecastService.updateManual(body, actorEmail);
    await logActivity(c, "UPDATE", `Forecast Manual Update: FG ${body.fg_id} untuk ${body.month}/${body.year}`);
    return sendSuccess(c, result, 200);
};

export const safetyRatioHandler = async (c: Context) => {
    const body = getValidated<UpsertSafetyRatioRequestDTO>(c, "json");
    const actorEmail = (c.get("user") as RequestUser).email;
    const result = await forecastService.upsertSafetyRatio(body, actorEmail);
    await logActivity(c, "UPDATE", `Forecast %SAFETY: FG ${body.fg_id} -> ${body.add_ss_ratio}%`);
    return sendSuccess(c, result, 200);
};

export const finalizeHandler = async (c: Context) => {
    const body = getValidated<FinalizeForecastRequestDTO>(c, "json");
    const actorEmail = (c.get("user") as RequestUser).email;
    const result = await forecastService.finalize(body, actorEmail);
    await logActivity(c, "UPDATE", `Forecast Finalize: ${result.count} record(s) untuk ${body.month}/${body.year}`);
    return sendSuccess(c, result, 200);
};

export const deleteByPeriodHandler = async (c: Context) => {
    const query = getValidated<DeleteForecastByPeriodQueryDTO>(c, "query");
    const result = await forecastService.deleteByPeriod(query);
    await logActivity(c, "DELETE", `Forecast Delete Period: ${result.count} record(s) untuk ${query.month}/${query.year}`);
    return sendSuccess(c, result, 200);
};

export const resetHandler = async (c: Context) => {
    const { fg_id } = getValidated<ParamForecastDTO>(c, "param");
    const result = await forecastService.resetByFg(fg_id);
    await logActivity(c, "DELETE", `Forecast Reset FG: ${fg_id} — ${result.forecast} forecast, ${result.safety_stock} safety stock removed`);
    return sendSuccess(c, result, 200);
};

export const getSettingHandler = async (c: Context) => {
    return sendSuccess(c, await forecastService.getSettingResponse(), 200);
};

export const updateSettingHandler = async (c: Context) => {
    const body = getValidated<ForecastSettingRequestDTO>(c, "json");
    const actorEmail = (c.get("user") as RequestUser).email;
    const result = await forecastService.updateSetting(body, actorEmail);
    await logActivity(c, "UPDATE", `Forecast Setting: use_lead_time -> ${body.use_lead_time}`);
    return sendSuccess(c, result, 200);
};

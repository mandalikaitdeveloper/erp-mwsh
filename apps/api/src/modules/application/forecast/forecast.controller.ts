import type { Context } from "hono";
import { sendSuccess } from "../../../lib/api.response.js";
import { getValidated } from "../../../lib/validator.js";
import { logActivity } from "../../../lib/activity-logger.js";
import * as forecastService from "./forecast.service.js";
import type {
    RequestForecastDTO,
    QueryForecastDTO,
    ParamForecastDTO,
    RequestForecastSettingDTO,
} from "./forecast.schema.js";
import type { RequestUser } from "../../../types/index.js";

export const runHandler = async (c: Context) => {
    const body = getValidated<
        Pick<RequestForecastDTO, "fg_id" | "horizon" | "model_used"> &
            Required<Pick<RequestForecastDTO, "start_month" | "start_year">>
    >(c, "json");
    const actorEmail = (c.get("user") as RequestUser).email;
    const result = await forecastService.run(body, actorEmail);
    await logActivity(
        c,
        "CREATE",
        `Forecast Run: ${result.processed_record_count} record(s) untuk ${body.start_month}/${body.start_year}`,
    );
    return sendSuccess(c, result, 201);
};

export const listHandler = async (c: Context) => {
    const query = getValidated<QueryForecastDTO>(c, "query");
    return sendSuccess(c, await forecastService.get(query), 200);
};

export const detailHandler = async (c: Context) => {
    const { fg_id } = getValidated<ParamForecastDTO>(c, "param");
    const q = getValidated<
        Required<Pick<QueryForecastDTO, "month" | "year">> & Pick<QueryForecastDTO, "horizon">
    >(c, "query");
    const month = Number(q.month);
    const year = Number(q.year);
    const horizon = q.horizon !== undefined ? Number(q.horizon) : 12;
    const result = await forecastService.detail(fg_id, month, year, horizon);
    return sendSuccess(c, result, 200);
};

export const manualUpdateHandler = async (c: Context) => {
    const body = getValidated<
        Required<Pick<RequestForecastDTO, "fg_id" | "month" | "year">> &
            Pick<RequestForecastDTO, "final_forecast" | "additional_ratio">
    >(c, "json");
    const actorEmail = (c.get("user") as RequestUser).email;
    const result = await forecastService.updateManual(body, actorEmail);
    await logActivity(
        c,
        "UPDATE",
        `Forecast Manual Update: FG ${body.fg_id} untuk ${body.month}/${body.year}`,
    );
    return sendSuccess(c, result, 200);
};

export const safetyRatioHandler = async (c: Context) => {
    const body = getValidated<
        Required<Pick<RequestForecastDTO, "fg_id" | "month" | "year" | "add_ss_ratio">>
    >(c, "json");
    const actorEmail = (c.get("user") as RequestUser).email;
    const result = await forecastService.upsertSafetyRatio(body, actorEmail);
    await logActivity(
        c,
        "UPDATE",
        `Forecast %SAFETY: FG ${body.fg_id} -> ${body.add_ss_ratio}%`,
    );
    return sendSuccess(c, result, 200);
};

export const finalizeHandler = async (c: Context) => {
    const body = getValidated<Required<Pick<RequestForecastDTO, "month" | "year">>>(c, "json");
    const actorEmail = (c.get("user") as RequestUser).email;
    const result = await forecastService.finalize(body, actorEmail);
    await logActivity(
        c,
        "UPDATE",
        `Forecast Finalize: ${result.count} record(s) untuk ${body.month}/${body.year}`,
    );
    return sendSuccess(c, result, 200);
};

export const deleteByPeriodHandler = async (c: Context) => {
    const query = getValidated<Required<Pick<QueryForecastDTO, "month" | "year">>>(c, "query");
    const actorEmail = (c.get("user") as RequestUser).email;
    const result = await forecastService.deleteByPeriod(query, actorEmail);
    await logActivity(
        c,
        "DELETE",
        `Forecast Delete Period: ${result.forecast} forecast, ${result.safety_stock} safety stock untuk ${query.month}/${query.year}`,
    );
    return sendSuccess(c, result, 200);
};

export const resetHandler = async (c: Context) => {
    const { fg_id } = getValidated<ParamForecastDTO>(c, "param");
    const { month, year } = getValidated<Required<Pick<QueryForecastDTO, "month" | "year">>>(c, "query");
    const actorEmail = (c.get("user") as RequestUser).email;
    const result = await forecastService.resetByFg(fg_id, Number(month), Number(year), actorEmail);
    await logActivity(
        c,
        "DELETE",
        `Forecast Reset FG: ${fg_id} — ${result.forecast} forecast, ${result.safety_stock} safety stock removed, ${result.skipped_count} dilewati`,
    );
    return sendSuccess(c, result, 200);
};

export const bulkResetHandler = async (c: Context) => {
    const body = getValidated<Required<Pick<RequestForecastDTO, "fg_ids" | "month" | "year">>>(c, "json");
    const actorEmail = (c.get("user") as RequestUser).email;
    void actorEmail;
    const result = await forecastService.bulkReset(body.fg_ids, Number(body.month), Number(body.year));
    await logActivity(
        c,
        "DELETE",
        `Forecast Bulk Reset: ${body.fg_ids.length} FG diminta, ${result.forecast} forecast + ${result.safety_stock} safety-stock terhapus, ${result.skipped_count} dilewati (tidak resettable)`,
    );
    return sendSuccess(c, result, 200);
};

export const getSettingHandler = async (c: Context) => {
    return sendSuccess(c, await forecastService.getSettingResponse(), 200);
};

export const updateSettingHandler = async (c: Context) => {
    const body = getValidated<RequestForecastSettingDTO>(c, "json");
    const actorEmail = (c.get("user") as RequestUser).email;
    const result = await forecastService.updateSetting(body, actorEmail);
    await logActivity(
        c,
        "UPDATE",
        `Forecast Setting: use_lead_time -> ${body.use_lead_time}`,
    );
    return sendSuccess(c, result, 200);
};

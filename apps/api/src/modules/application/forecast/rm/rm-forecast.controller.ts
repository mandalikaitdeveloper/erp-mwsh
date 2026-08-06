import type { Context } from "hono";
import { sendSuccess } from "../../../../lib/api.response.js";
import { getValidated } from "../../../../lib/validator.js";
import { logActivity } from "../../../../lib/activity-logger.js";
import * as rmForecastService from "./rm-forecast.service.js";
import type {
    RequestForecastRmDTO,
    QueryForecastRmDTO,
    ParamForecastRmDTO,
} from "./rm-forecast.schema.js";
import type { RequestUser } from "../../../../types/index.js";

export const listHandler = async (c: Context) => {
    const query = getValidated<QueryForecastRmDTO>(c, "query");
    return sendSuccess(c, await rmForecastService.get(query), 200);
};

export const detailHandler = async (c: Context) => {
    const { rm_slug } = getValidated<ParamForecastRmDTO>(c, "param");
    const q = getValidated<
        Required<Pick<QueryForecastRmDTO, "month" | "year">> &
            Pick<QueryForecastRmDTO, "horizon">
    >(c, "query");
    const month = Number(q.month);
    const year = Number(q.year);
    const result = await rmForecastService.detail(
        rm_slug,
        month,
        year,
        q.horizon !== undefined ? Number(q.horizon) : undefined,
    );
    return sendSuccess(c, result, 200);
};

export const manualUpdateHandler = async (c: Context) => {
    const body = getValidated<
        Required<Pick<RequestForecastRmDTO, "rm_slug" | "month" | "year">> &
            Pick<RequestForecastRmDTO, "final_forecast" | "additional_ratio">
    >(c, "json");
    const actorEmail = (c.get("user") as RequestUser).email;
    const result = await rmForecastService.updateManual(body, actorEmail);
    await logActivity(
        c,
        "UPDATE",
        `Forecast RM Manual Update: RM ${body.rm_slug} untuk ${body.month}/${body.year}`,
    );
    return sendSuccess(c, result, 200);
};

export const safetyRatioHandler = async (c: Context) => {
    const body = getValidated<
        Required<Pick<RequestForecastRmDTO, "rm_slug" | "month" | "year" | "add_ss_ratio">>
    >(c, "json");
    const actorEmail = (c.get("user") as RequestUser).email;
    const result = await rmForecastService.upsertSafetyRatio(body, actorEmail);
    await logActivity(
        c,
        "UPDATE",
        `Forecast RM %SAFETY: RM ${body.rm_slug} -> ${body.add_ss_ratio}%`,
    );
    return sendSuccess(c, result, 200);
};

export const finalizeHandler = async (c: Context) => {
    const body = getValidated<Required<Pick<RequestForecastRmDTO, "month" | "year">>>(c, "json");
    const actorEmail = (c.get("user") as RequestUser).email;
    const result = await rmForecastService.finalize(body, actorEmail);
    await logActivity(
        c,
        "UPDATE",
        `Forecast RM Finalize: ${result.count} record(s) untuk ${body.month}/${body.year}`,
    );
    return sendSuccess(c, result, 200);
};

export const deleteByPeriodHandler = async (c: Context) => {
    const query = getValidated<Required<Pick<QueryForecastRmDTO, "month" | "year">>>(c, "query");
    const actorEmail = (c.get("user") as RequestUser).email;
    const result = await rmForecastService.deleteByPeriod(query, actorEmail);
    await logActivity(c, "DELETE", `Forecast RM Delete Period: ${query.month}/${query.year}`);
    return sendSuccess(c, result, 200);
};

export const resetHandler = async (c: Context) => {
    const { rm_slug } = getValidated<ParamForecastRmDTO>(c, "param");
    const { month, year } = getValidated<Required<Pick<QueryForecastRmDTO, "month" | "year">>>(c, "query");
    const actorEmail = (c.get("user") as RequestUser).email;
    const result = await rmForecastService.resetByRm(
        rm_slug,
        Number(month),
        Number(year),
        actorEmail,
    );
    await logActivity(c, "DELETE", `Forecast RM Reset RM: ${rm_slug} untuk ${month}/${year}`);
    return sendSuccess(c, result, 200);
};

export const bulkResetHandler = async (c: Context) => {
    const body = getValidated<Required<Pick<RequestForecastRmDTO, "rm_slugs" | "month" | "year">>>(c, "json");
    const actorEmail = (c.get("user") as RequestUser).email;
    const result = await rmForecastService.bulkReset(
        body.rm_slugs,
        Number(body.month),
        Number(body.year),
        actorEmail,
    );
    await logActivity(c, "DELETE", `Forecast RM Bulk Reset: ${body.rm_slugs.length} RM untuk ${body.month}/${body.year}`);
    return sendSuccess(c, result, 200);
};
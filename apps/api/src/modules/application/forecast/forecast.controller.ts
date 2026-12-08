import type { RequestForecastOthersReportDTO } from "@erp/shared/forecast/forecast.schema";
import type { RequestForecastPrintReportDTO, RequestForecastReportDTO } from "@erp/shared/forecast/forecast.schema";
import type { Context } from "hono";
import { sendSuccess, csvResponse } from "../../../lib/api.response.js";
import { getValidated } from "../../../lib/validator.js";
import { auditIdentityOf, logActivity } from "../../../lib/activity-logger.js";
import * as forecastService from "./forecast.service.js";
import type {
    RequestForecastDTO,
    QueryForecastDTO,
    ParamForecastDTO,
} from "./forecast.schema.js";
import type { RequestUser } from "../../../types/index.js";

export const listHandler = async (c: Context) => {
    const query = getValidated<QueryForecastDTO>(c, "query");
    return sendSuccess(c, await forecastService.get(query), 200);
};

export const exportCsvHandler = async (c: Context) => {
    const query = getValidated<QueryForecastDTO>(c, "query");
    return csvResponse(await forecastService.exportCsv(query), `forecast-fg-${Date.now()}.csv`);
};

export const detailHandler = async (c: Context) => {
    const { item_id } = getValidated<ParamForecastDTO>(c, "param");
    const q = getValidated<
        Required<Pick<QueryForecastDTO, "month" | "year">> & Pick<QueryForecastDTO, "horizon">
    >(c, "query");
    const month = Number(q.month);
    const year = Number(q.year);
    const result = await forecastService.detail(
        item_id,
        month,
        year,
        q.horizon !== undefined ? Number(q.horizon) : undefined,
    );
    return sendSuccess(c, result, 200);
};

export const manualUpdateHandler = async (c: Context) => {
    const body = getValidated<
        Required<Pick<RequestForecastDTO, "item_id" | "month" | "year">> &
            Pick<RequestForecastDTO, "final_forecast" | "additional_ratio">
    >(c, "json");
    const actorEmail = (c.get("user") as RequestUser).email;
    const result = await forecastService.updateManual(body, actorEmail);
    await logActivity(
        c,
        "UPDATE",
        `Forecast Manual Update: FG ${body.item_id} untuk ${body.month}/${body.year}`,
    );
    return sendSuccess(c, result, 200);
};

export const safetyRatioHandler = async (c: Context) => {
    const body = getValidated<
        Required<Pick<RequestForecastDTO, "item_id" | "month" | "year" | "add_ss_ratio">>
    >(c, "json");
    const actorEmail = (c.get("user") as RequestUser).email;
    const result = await forecastService.upsertSafetyRatio(body, actorEmail);
    await logActivity(
        c,
        "UPDATE",
        `Forecast %SAFETY: FG ${body.item_id} -> ${body.add_ss_ratio}%`,
    );
    return sendSuccess(c, result, 200);
};

export const othersSafetyPercentageHandler = async (c: Context) => {
    const body = getValidated<
        Required<Pick<RequestForecastDTO, "item_id" | "safety_percentage">>
    >(c, "json");
    const actorEmail = (c.get("user") as RequestUser).email;
    const result = await forecastService.updateOthersSafetyPercentage(body, actorEmail);
    await logActivity(
        c,
        "UPDATE",
        `Forecast Others % Safety: FG ${body.item_id} -> ${body.safety_percentage}%`,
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

export const othersFinalizeHandler = async (c: Context) => {
    const body = getValidated<Required<Pick<RequestForecastDTO, "month" | "year">>>(c, "json");
    const actorEmail = (c.get("user") as RequestUser).email;
    const result = await forecastService.finalizeOthers(body, actorEmail);
    await logActivity(
        c,
        "UPDATE",
        `Forecast Others Finalize: ${result.count} record(s) untuk ${body.month}/${body.year}`,
    );
    return sendSuccess(c, result, 200);
};

export const unfinalizeHandler = async (c: Context) => {
    const body = getValidated<Required<Pick<RequestForecastDTO, "month" | "year">>>(c, "json");
    const actorEmail = (c.get("user") as RequestUser).email;
    const result = await forecastService.unfinalize(body, actorEmail);
    await logActivity(
        c,
        "UPDATE",
        `Forecast Unfinalize: ${result.count} record(s) untuk ${body.month}/${body.year}`,
    );
    return sendSuccess(c, result, 200);
};

export const othersUnfinalizeHandler = async (c: Context) => {
    const body = getValidated<Required<Pick<RequestForecastDTO, "month" | "year">>>(c, "json");
    const actorEmail = (c.get("user") as RequestUser).email;
    const result = await forecastService.unfinalizeOthers(body, actorEmail);
    await logActivity(
        c,
        "UPDATE",
        `Forecast Others Unfinalize: ${result.count} record(s) untuk ${body.month}/${body.year}`,
    );
    return sendSuccess(c, result, 200);
};

export const deleteByPeriodHandler = async (c: Context) => {
    const query = getValidated<Required<Pick<QueryForecastDTO, "month" | "year">>>(c, "query");
    const actor = auditIdentityOf(c.get("user") as RequestUser);
    const result = await forecastService.deleteByPeriod(query, actor);
    await logActivity(c, "DELETE", `Forecast Delete Period: ${query.month}/${query.year}`);
    return sendSuccess(c, result, 200);
};

export const resetHandler = async (c: Context) => {
    const { item_id } = getValidated<ParamForecastDTO>(c, "param");
    const { month, year } = getValidated<Required<Pick<QueryForecastDTO, "month" | "year">>>(c, "query");
    const actor = auditIdentityOf(c.get("user") as RequestUser);
    const result = await forecastService.resetByItem(
        item_id,
        Number(month),
        Number(year),
        actor,
    );
    await logActivity(c, "DELETE", `Forecast Reset FG: ${item_id} untuk ${month}/${year}`);
    return sendSuccess(c, result, 200);
};

export const bulkResetHandler = async (c: Context) => {
    const body = getValidated<Required<Pick<RequestForecastDTO, "item_ids" | "month" | "year">>>(c, "json");
    const actor = auditIdentityOf(c.get("user") as RequestUser);
    const result = await forecastService.bulkReset(
        body.item_ids,
        Number(body.month),
        Number(body.year),
        actor,
    );
    await logActivity(c, "DELETE", `Forecast Bulk Reset: ${body.item_ids.length} FG untuk ${body.month}/${body.year}`);
    return sendSuccess(c, result, 200);
};

export const othersBulkResetHandler = async (c: Context) => {
    const body = getValidated<Required<Pick<RequestForecastDTO, "item_ids" | "month" | "year">>>(c, "json");
    const actor = auditIdentityOf(c.get("user") as RequestUser);
    const result = await forecastService.bulkResetOthers(
        body.item_ids,
        Number(body.month),
        Number(body.year),
        actor,
    );
    await logActivity(c, "DELETE", `Forecast Others Bulk Reset: ${body.item_ids.length} FG untuk ${body.month}/${body.year}`);
    return sendSuccess(c, result, 200);
};

export const reportPrintHandler = async (c: Context) => {
    const request = getValidated<RequestForecastPrintReportDTO>(c, "json");
    const data = await forecastService.reportRows(request);
    await logActivity(c, "CREATE", `Report forecast: print, scope=${request.scope}, columns=${request.columns?.length ?? "default"}`);
    return sendSuccess(c, data, 200);
};

export const reportCsvHandler = async (c: Context) => {
    const request = getValidated<RequestForecastReportDTO>(c, "json");
    const data = await forecastService.reportCsv(request);
    await logActivity(c, "CREATE", `Report forecast: csv, scope=${request.scope}, columns=${request.columns?.length ?? "default"}`);
    return csvResponse(data, "forecast-report.csv");
};

export const reportOthersPrintHandler = async (c: Context) => {
    const request = getValidated<RequestForecastOthersReportDTO>(c, "json");
    const data = await forecastService.reportOthersRows(request);
    await logActivity(c, "CREATE", `Report forecast: print, scope=${request.scope}, columns=${request.columns?.length ?? "default"}`);
    return sendSuccess(c, data, 200);
};

export const reportOthersCsvHandler = async (c: Context) => {
    const request = getValidated<RequestForecastOthersReportDTO>(c, "json");
    const data = await forecastService.reportOthersCsv(request);
    await logActivity(c, "CREATE", `Report forecast: csv, scope=${request.scope}, columns=${request.columns?.length ?? "default"}`);
    return csvResponse(data, "forecast-report.csv");
};

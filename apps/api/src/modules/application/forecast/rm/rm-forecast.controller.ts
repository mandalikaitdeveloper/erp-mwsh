import type { RequestForecastRmReportDTO } from "@erp/shared/forecast/rm/rm-forecast.schema";
import type { RequestRmWorkOrderSaveDTO, RequestRmWorkOrderApproveDTO, QueryRmWorkOrderResetDTO } from "@erp/shared/forecast/rm/work-order.schema";
import type { Context } from "hono";
import { sendSuccess, csvResponse } from "../../../../lib/api.response.js";
import { getValidated } from "../../../../lib/validator.js";
import { logActivity } from "../../../../lib/activity-logger.js";
import * as rmForecastService from "./rm-forecast.service.js";
import type {
    RequestForecastRmDTO,
    QueryForecastRmDTO,
    ParamForecastRmDTO,
    ForecastRmWorkOrderQueryDTO,
    ParamForecastRmOpenPoDTO,
    QueryForecastRmOpenPoDTO,
    RequestRmPlanningDTO,
    ParamRmPlanningDTO,
} from "./rm-forecast.schema.js";
import type { RequestUser } from "../../../../types/index.js";

export const listHandler = async (c: Context) => {
    const query = getValidated<QueryForecastRmDTO>(c, "query");
    return sendSuccess(c, await rmForecastService.get(query), 200);
};

export const exportCsvHandler = async (c: Context) => {
    const query = getValidated<QueryForecastRmDTO>(c, "query");
    return csvResponse(await rmForecastService.exportCsv(query), `forecast-rm-${Date.now()}.csv`);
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

export const listOpenPoHandler = async (c: Context) => {
    const { rm_slug } = getValidated<ParamForecastRmOpenPoDTO>(c, "param");
    const query = getValidated<QueryForecastRmOpenPoDTO>(c, "query");
    return sendSuccess(c, await rmForecastService.listOpenPo(rm_slug, query), 200);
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

export const unfinalizeHandler = async (c: Context) => {
    const body = getValidated<Required<Pick<RequestForecastRmDTO, "month" | "year">>>(c, "json");
    const actorEmail = (c.get("user") as RequestUser).email;
    const result = await rmForecastService.unfinalize(body, actorEmail);
    await logActivity(
        c,
        "UPDATE",
        `Forecast RM Unfinalize: ${result.count} record(s) untuk ${body.month}/${body.year}`,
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

export const totalNeedHorizonHandler = async (c: Context) => {
    const body = getValidated<
        Required<Pick<RequestForecastRmDTO, "rm_slug" | "total_need_horizon">>
    >(c, "json");
    const actorEmail = (c.get("user") as RequestUser).email;
    const result = await rmForecastService.upsertTotalNeedHorizon(body, actorEmail);
    await logActivity(
        c,
        "UPDATE",
        `Forecast RM Total Need Horizon: RM ${body.rm_slug} -> ${body.total_need_horizon} bln`,
    );
    return sendSuccess(c, result, 200);
};

export const safetyPercentageHandler = async (c: Context) => {
    const body = getValidated<
        Required<Pick<RequestForecastRmDTO, "rm_slug" | "safety_percentage">>
    >(c, "json");
    const actorEmail = (c.get("user") as RequestUser).email;
    const result = await rmForecastService.upsertSafetyPercentage(body, actorEmail);
    await logActivity(
        c,
        "UPDATE",
        `Forecast RM % Safety: RM ${body.rm_slug} -> ${body.safety_percentage}%`,
    );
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

export const saveWorkOrderHandler = async (c: Context) => {
    const body = getValidated<RequestRmWorkOrderSaveDTO>(c, "json");
    const actorEmail = (c.get("user") as RequestUser).email;
    const result = await rmForecastService.saveWorkOrder(body, actorEmail);
    await logActivity(c, "UPDATE", `Forecast RM Workorder Draft: ${body.rm_slug} ${body.month}/${body.year}`);
    return sendSuccess(c, result, 200);
};

export const approveWorkOrderHandler = async (c: Context) => {
    const body = getValidated<RequestRmWorkOrderApproveDTO>(c, "json");
    const actorEmail = (c.get("user") as RequestUser).email;
    const result = await rmForecastService.approveWorkOrder(body, actorEmail);
    await logActivity(c, "UPDATE", `Forecast RM Workorder Approved: ${body.rm_slug} ${body.month}/${body.year}`);
    return sendSuccess(c, result, 200);
};

export const resetWorkOrderHandler = async (c: Context) => {
    const { rm_slug } = getValidated<ParamForecastRmDTO>(c, "param");
    const { month, year, work_order_id, expected_version } = getValidated<QueryRmWorkOrderResetDTO>(c, "query");
    const actorEmail = (c.get("user") as RequestUser).email;
    const result = await rmForecastService.resetWorkOrder(rm_slug, month, year, work_order_id, expected_version, actorEmail);
    await logActivity(c, "DELETE", `Forecast RM Workorder Reset: ${rm_slug} ${month}/${year}`);
    return sendSuccess(c, result, 200);
};

export const listWorkOrdersHandler = async (c: Context) => {
    const query = getValidated<ForecastRmWorkOrderQueryDTO>(c, "query");
    return sendSuccess(c, await rmForecastService.listWorkOrders(query), 200);
};

export const planningHorizonHandler = async (c: Context) => {
    const body = getValidated<
        Required<Pick<RequestRmPlanningDTO, "rm_slugs" | "total_need_horizon">>
    >(c, "json");
    const actorEmail = (c.get("user") as RequestUser).email;
    const result = await rmForecastService.setPlanningHorizon(body, actorEmail);
    await logActivity(
        c,
        "UPDATE",
        `Forecast RM Planning Horizon: ${body.rm_slugs.length} RM -> ${body.total_need_horizon} bln`,
    );
    return sendSuccess(c, result, 200);
};

export const planningOverrideHandler = async (c: Context) => {
    const body = getValidated<
        Required<Pick<RequestRmPlanningDTO, "rm_slug" | "month" | "year" | "quantity">>
    >(c, "json");
    const actorEmail = (c.get("user") as RequestUser).email;
    const result = await rmForecastService.savePlanningOverride(body, actorEmail);
    await logActivity(
        c,
        "UPDATE",
        `Forecast RM Need Override: RM ${body.rm_slug} ${body.month}/${body.year} = ${body.quantity}`,
    );
    return sendSuccess(c, result, 200);
};

export const planningOverrideResetHandler = async (c: Context) => {
    const { rm_slug } = getValidated<ParamRmPlanningDTO>(c, "param");
    const { month, year } = getValidated<
        Required<Pick<QueryForecastRmDTO, "month" | "year">>
    >(c, "query");
    const actorEmail = (c.get("user") as RequestUser).email;
    const result = await rmForecastService.resetPlanningOverride(
        { rm_slug, month: Number(month), year: Number(year) },
        actorEmail,
    );
    await logActivity(c, "DELETE", `Forecast RM Need Override Reset: ${rm_slug} ${month}/${year}`);
    return sendSuccess(c, result, 200);
};

export const planningVisibilityHandler = async (c: Context) => {
    const body = getValidated<
        Required<Pick<RequestRmPlanningDTO, "rm_slugs" | "month" | "year" | "hidden">>
    >(c, "json");
    const actorEmail = (c.get("user") as RequestUser).email;
    const result = await rmForecastService.setPlanningVisibility(body, actorEmail);
    await logActivity(
        c,
        "UPDATE",
        `Forecast RM Planning Visibility: ${body.rm_slugs.length} RM ${body.month}/${body.year} -> ${body.hidden ? "HIDDEN" : "VISIBLE"}`,
    );
    return sendSuccess(c, result, 200);
};

export const planningReportHandler = async (c: Context) => {
    const query = getValidated<QueryForecastRmDTO>(c, "query");
    return sendSuccess(c, await rmForecastService.planningReport(query), 200);
};

export const reportPrintHandler = async (c: Context) => {
    const request = getValidated<RequestForecastRmReportDTO>(c, "json");
    const data = await rmForecastService.reportRows(request);
    await logActivity(c, "CREATE", `Report rmForecast: print, scope=${request.scope}, columns=${request.columns?.length ?? "default"}`);
    return sendSuccess(c, data, 200);
};

export const reportCsvHandler = async (c: Context) => {
    const request = getValidated<RequestForecastRmReportDTO>(c, "json");
    const data = await rmForecastService.reportCsv(request);
    await logActivity(c, "CREATE", `Report rmForecast: csv, scope=${request.scope}, columns=${request.columns?.length ?? "default"}`);
    return csvResponse(data, "rmForecast-report.csv");
};

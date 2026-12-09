import type { RequestForecastRmPrintReportDTO, RequestForecastRmReportDTO } from "@erp/shared/forecast/rm/rm-forecast.schema";
import type { RequestRmWorkOrderSaveDTO, QueryRmWorkOrderResetDTO } from "@erp/shared/forecast/rm/work-order.schema";
import type { Context } from "hono";
import { sendSuccess, csvResponse } from "../../../../lib/api.response.js";
import { getValidated } from "../../../../lib/validator.js";
import { auditIdentityOf, logActivity } from "../../../../lib/activity-logger.js";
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
import type {
    RequestPurchaseRmCandidateApproveDTO,
    RequestPurchaseRmCandidateCorrectionDeleteDTO,
    RequestPurchaseRmCandidateCorrectionDTO,
} from "@erp/shared/purchase/po/candidates/candidates.schema";
import type { RequestUser } from "../../../../types/index.js";

/**
 * S02: the activity log names the SKU of each item; an unknown id falls back to the id.
 * The read runs after the write commits. A failed read falls back to the ids, so a saved write never answers 500 (F1).
 */
const skuLabel = async (itemIds: readonly string[]): Promise<string> => {
    const skus = await rmForecastService.skusOf(itemIds).catch(() => new Map<string, string>());
    return itemIds.map((id) => skus.get(id) ?? id).join(", ");
};

export const listHandler = async (c: Context) => {
    const query = getValidated<QueryForecastRmDTO>(c, "query");
    return sendSuccess(c, await rmForecastService.get(query), 200);
};

export const exportCsvHandler = async (c: Context) => {
    const query = getValidated<QueryForecastRmDTO>(c, "query");
    return csvResponse(await rmForecastService.exportCsv(query), `forecast-rm-${Date.now()}.csv`);
};

export const detailHandler = async (c: Context) => {
    const { item_id } = getValidated<ParamForecastRmDTO>(c, "param");
    const q = getValidated<
        Required<Pick<QueryForecastRmDTO, "month" | "year">> &
            Pick<QueryForecastRmDTO, "horizon" | "temporary_view">
    >(c, "query");
    const month = Number(q.month);
    const year = Number(q.year);
    const result = await rmForecastService.detail(
        item_id,
        month,
        year,
        q.horizon !== undefined ? Number(q.horizon) : undefined,
        q.temporary_view === true,
    );
    return sendSuccess(c, result, 200);
};

export const listOpenPoHandler = async (c: Context) => {
    const { item_id } = getValidated<ParamForecastRmOpenPoDTO>(c, "param");
    const query = getValidated<QueryForecastRmOpenPoDTO>(c, "query");
    return sendSuccess(c, await rmForecastService.listOpenPo(item_id, query), 200);
};

export const manualUpdateHandler = async (c: Context) => {
    const body = getValidated<
        Required<Pick<RequestForecastRmDTO, "item_id" | "month" | "year">> &
            Pick<RequestForecastRmDTO, "final_forecast" | "additional_ratio">
    >(c, "json");
    const actorEmail = (c.get("user") as RequestUser).email;
    const result = await rmForecastService.updateManual(body, actorEmail);
    await logActivity(
        c,
        "UPDATE",
        `Forecast RM Manual Update: SKU ${await skuLabel([body.item_id])} untuk ${body.month}/${body.year}`,
    );
    return sendSuccess(c, result, 200);
};

export const safetyRatioHandler = async (c: Context) => {
    const body = getValidated<
        Required<Pick<RequestForecastRmDTO, "item_id" | "month" | "year" | "add_ss_ratio">>
    >(c, "json");
    const actorEmail = (c.get("user") as RequestUser).email;
    const result = await rmForecastService.upsertSafetyRatio(body, actorEmail);
    await logActivity(
        c,
        "UPDATE",
        `Forecast RM %SAFETY: SKU ${await skuLabel([body.item_id])} -> ${body.add_ss_ratio}%`,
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
    const actor = auditIdentityOf(c.get("user") as RequestUser);
    const result = await rmForecastService.deleteByPeriod(query, actor);
    await logActivity(c, "DELETE", `Forecast RM Delete Period: ${query.month}/${query.year}`);
    return sendSuccess(c, result, 200);
};

export const resetHandler = async (c: Context) => {
    const { item_id } = getValidated<ParamForecastRmDTO>(c, "param");
    const { month, year } = getValidated<Required<Pick<QueryForecastRmDTO, "month" | "year">>>(c, "query");
    const actor = auditIdentityOf(c.get("user") as RequestUser);
    const result = await rmForecastService.resetByRm(
        item_id,
        Number(month),
        Number(year),
        actor,
    );
    await logActivity(c, "DELETE", `Forecast RM Reset RM: SKU ${await skuLabel([item_id])} untuk ${month}/${year}`);
    return sendSuccess(c, result, 200);
};

export const totalNeedHorizonHandler = async (c: Context) => {
    const body = getValidated<
        Required<Pick<RequestForecastRmDTO, "item_id" | "total_need_horizon">>
    >(c, "json");
    const actorEmail = (c.get("user") as RequestUser).email;
    const result = await rmForecastService.upsertTotalNeedHorizon(body, actorEmail);
    await logActivity(
        c,
        "UPDATE",
        `Forecast RM Total Need Horizon: SKU ${await skuLabel([body.item_id])} -> ${body.total_need_horizon} bln`,
    );
    return sendSuccess(c, result, 200);
};

export const safetyPercentageHandler = async (c: Context) => {
    const body = getValidated<
        Required<Pick<RequestForecastRmDTO, "item_id" | "safety_percentage">>
    >(c, "json");
    const actorEmail = (c.get("user") as RequestUser).email;
    const result = await rmForecastService.upsertSafetyPercentage(body, actorEmail);
    await logActivity(
        c,
        "UPDATE",
        `Forecast RM % Safety: SKU ${await skuLabel([body.item_id])} -> ${body.safety_percentage}%`,
    );
    return sendSuccess(c, result, 200);
};

export const bulkResetHandler = async (c: Context) => {
    const body = getValidated<Required<Pick<RequestForecastRmDTO, "item_ids" | "month" | "year">>>(c, "json");
    const actor = auditIdentityOf(c.get("user") as RequestUser);
    const result = await rmForecastService.bulkReset(
        body.item_ids,
        Number(body.month),
        Number(body.year),
        actor,
    );
    await logActivity(c, "DELETE", `Forecast RM Bulk Reset: ${await skuLabel(body.item_ids)} untuk ${body.month}/${body.year}`);
    return sendSuccess(c, result, 200);
};

export const saveWorkOrderHandler = async (c: Context) => {
    const body = getValidated<RequestRmWorkOrderSaveDTO>(c, "json");
    const actorEmail = (c.get("user") as RequestUser).email;
    const result = await rmForecastService.saveWorkOrder(body, actorEmail);
    await logActivity(c, "UPDATE", `Forecast RM Workorder Draft: SKU ${await skuLabel([body.item_id])} ${body.month}/${body.year}`);
    return sendSuccess(c, result, 200);
};

export const resetWorkOrderHandler = async (c: Context) => {
    const { item_id } = getValidated<ParamForecastRmDTO>(c, "param");
    const { month, year, work_order_id, expected_version } = getValidated<QueryRmWorkOrderResetDTO>(c, "query");
    const actorEmail = (c.get("user") as RequestUser).email;
    const result = await rmForecastService.resetWorkOrder(item_id, month, year, work_order_id, expected_version, actorEmail);
    await logActivity(c, "DELETE", `Forecast RM Workorder Reset: SKU ${await skuLabel([item_id])} ${month}/${year}`);
    return sendSuccess(c, result, 200);
};

export const approveWorkOrderHandler = async (c: Context) => {
    const { item_id } = getValidated<ParamForecastRmDTO>(c, "param");
    const body = getValidated<RequestPurchaseRmCandidateApproveDTO>(c, "json");
    const actor = c.get("user") as RequestUser;
    const result = await rmForecastService.approveItemWorkOrder(item_id, body, actor, actor.email);
    await logActivity(c, "UPDATE", `Forecast RM Workorder Approve: SKU ${await skuLabel([item_id])} ${body.month}/${body.year}`);
    return sendSuccess(c, result, 200);
};

export const saveCorrectionHandler = async (c: Context) => {
    const { item_id } = getValidated<ParamForecastRmDTO>(c, "param");
    const body = getValidated<RequestPurchaseRmCandidateCorrectionDTO>(c, "json");
    const actor = c.get("user") as RequestUser;
    const result = await rmForecastService.saveItemCorrection(item_id, body, actor, actor.email);
    await logActivity(c, "UPDATE", `Forecast RM Koreksi Rekomendasi: SKU ${await skuLabel([item_id])} ${body.month}/${body.year}`);
    return sendSuccess(c, result, 200);
};

export const deleteCorrectionHandler = async (c: Context) => {
    const { item_id } = getValidated<ParamForecastRmDTO>(c, "param");
    const body = getValidated<RequestPurchaseRmCandidateCorrectionDeleteDTO>(c, "json");
    const actor = c.get("user") as RequestUser;
    const result = await rmForecastService.deleteItemCorrection(item_id, body, actor, actor.email);
    await logActivity(c, "DELETE", `Forecast RM Koreksi Rekomendasi Hapus: SKU ${await skuLabel([item_id])} ${body.month}/${body.year}`);
    return sendSuccess(c, result, 200);
};

export const listWorkOrdersHandler = async (c: Context) => {
    const query = getValidated<ForecastRmWorkOrderQueryDTO>(c, "query");
    return sendSuccess(c, await rmForecastService.listWorkOrders(query), 200);
};

export const planningHorizonHandler = async (c: Context) => {
    const body = getValidated<
        Required<Pick<RequestRmPlanningDTO, "item_ids" | "total_need_horizon">>
    >(c, "json");
    const actorEmail = (c.get("user") as RequestUser).email;
    const result = await rmForecastService.setPlanningHorizon(body, actorEmail);
    await logActivity(
        c,
        "UPDATE",
        `Forecast RM Planning Horizon: ${await skuLabel(body.item_ids)} -> ${body.total_need_horizon} bln`,
    );
    return sendSuccess(c, result, 200);
};

export const planningOverrideHandler = async (c: Context) => {
    const body = getValidated<
        Required<Pick<RequestRmPlanningDTO, "item_id" | "month" | "year" | "quantity">>
    >(c, "json");
    const actorEmail = (c.get("user") as RequestUser).email;
    const result = await rmForecastService.savePlanningOverride(body, actorEmail);
    await logActivity(
        c,
        "UPDATE",
        `Forecast RM Need Override: SKU ${await skuLabel([body.item_id])} ${body.month}/${body.year} = ${body.quantity}`,
    );
    return sendSuccess(c, result, 200);
};

export const planningOverrideResetHandler = async (c: Context) => {
    const { item_id } = getValidated<ParamRmPlanningDTO>(c, "param");
    const { month, year } = getValidated<
        Required<Pick<QueryForecastRmDTO, "month" | "year">>
    >(c, "query");
    const actorEmail = (c.get("user") as RequestUser).email;
    const result = await rmForecastService.resetPlanningOverride(
        { item_id, month: Number(month), year: Number(year) },
        actorEmail,
    );
    await logActivity(c, "DELETE", `Forecast RM Need Override Reset: SKU ${await skuLabel([item_id])} ${month}/${year}`);
    return sendSuccess(c, result, 200);
};

export const planningVisibilityHandler = async (c: Context) => {
    const body = getValidated<
        Required<Pick<RequestRmPlanningDTO, "item_ids" | "month" | "year" | "hidden">>
    >(c, "json");
    const actorEmail = (c.get("user") as RequestUser).email;
    const result = await rmForecastService.setPlanningVisibility(body, actorEmail);
    await logActivity(
        c,
        "UPDATE",
        `Forecast RM Planning Visibility: ${await skuLabel(body.item_ids)} ${body.month}/${body.year} -> ${body.hidden ? "HIDDEN" : "VISIBLE"}`,
    );
    return sendSuccess(c, result, 200);
};

export const planningReportHandler = async (c: Context) => {
    const query = getValidated<QueryForecastRmDTO>(c, "query");
    return sendSuccess(c, await rmForecastService.planningReport(query), 200);
};

export const reportPrintHandler = async (c: Context) => {
    const request = getValidated<RequestForecastRmPrintReportDTO>(c, "json");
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

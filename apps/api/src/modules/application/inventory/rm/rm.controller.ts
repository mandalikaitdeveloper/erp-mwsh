import type { RequestRMReportDTO } from "./rm.schema.js";
import type { Context } from "hono";
import { sendSuccess, csvResponse } from "../../../../lib/api.response.js";
import { getValidated, hasPerm } from "../../../../lib/validator.js";
import { logActivity } from "../../../../lib/activity-logger.js";
import * as rmService from "./rm.service.js";
import * as exchangeRateService from "../../master/exchange-rate/exchange-rate.service.js";
import type { RequestRMDTO, RequestRMUpdateDTO, QueryRMDTO, ParamRMDTO, RequestRMBulkForecastDTO, ResponseRMDTO } from "./rm.schema.js";
import type { RequestUser } from "../../../../types/index.js";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import { assertForecastParameterWrite } from "../../../../lib/forecast-permission.js";

const supplierAccess = (c: Context): rmService.SupplierReadAccess => ({ general: hasPerm(c, "supplier:read"), fragrance: hasPerm(c, "supplier:fragrance:read") });

const stripForecastParam = (item: ResponseRMDTO, can: boolean): ResponseRMDTO => ({
    ...item,
    z_value: can ? item.z_value : null,
});

export const listHandler = async (c: Context) => {
    const query = getValidated<QueryRMDTO>(c, "query");
    const can = hasPerm(c, "inventory:rm-forecast:read");
    const data = await rmService.list(query, supplierAccess(c));
    return sendSuccess(c, { ...data, items: data.items.map((item) => stripForecastParam(item, can)) }, 200);
};

export const detailHandler = async (c: Context) => {
    const { slug } = getValidated<ParamRMDTO>(c, "param");
    const can = hasPerm(c, "inventory:rm-forecast:read");
    return sendSuccess(c, stripForecastParam(await rmService.detail(slug, supplierAccess(c)), can), 200);
};

export const createHandler = async (c: Context) => {
    const body       = getValidated<RequestRMDTO>(c, "json");
    assertForecastParameterWrite(c, [body.z_value], PERMISSIONS.inventory.rmForecastWrite);
    const actorEmail = (c.get("user") as RequestUser).email;
    const can        = hasPerm(c, "inventory:rm-forecast:read");
    const data       = await rmService.create(body, actorEmail, supplierAccess(c));
    await logActivity(c, "CREATE", `RM: ${data.name}`);
    return sendSuccess(c, stripForecastParam(data, can), 201);
};

export const updateHandler = async (c: Context) => {
    const { slug }   = getValidated<ParamRMDTO>(c, "param");
    const body       = getValidated<RequestRMUpdateDTO>(c, "json");
    assertForecastParameterWrite(c, [body.z_value], PERMISSIONS.inventory.rmForecastWrite);
    const actorEmail = (c.get("user") as RequestUser).email;
    const can        = hasPerm(c, "inventory:rm-forecast:read");
    const data       = await rmService.update(slug, body, actorEmail, supplierAccess(c));
    await logActivity(c, "UPDATE", `RM #${slug}: ${data.name}`);
    return sendSuccess(c, stripForecastParam(data, can), 200);
};

export const setForecastEligibilityHandler = async (c: Context) => {
    const body = getValidated<RequestRMBulkForecastDTO>(c, "json");
    const actorEmail = (c.get("user") as RequestUser).email;
    const data = await rmService.setForecastEligibility(body.slugs, body.is_others, actorEmail, supplierAccess(c));
    await logActivity(c, "UPDATE", `Set is_others=${body.is_others} for ${data.affected} RM`);
    return sendSuccess(c, data, 200);
};

export const softDeleteHandler = async (c: Context) => {
    const { slug }   = getValidated<ParamRMDTO>(c, "param");
    const actorEmail = (c.get("user") as RequestUser).email;
    const { deleted, removed_anchor_group_item: item } = await rmService.softDelete(slug, actorEmail);
    // Anchor group BR18: the removed item is not stored anywhere else, so the log keeps it.
    const removed = item
        ? `; removed from anchor group "${item.group_name}" (${item.role}${item.yield_per_anchor_unit === null ? "" : `, yield ${item.yield_per_anchor_unit}`})`
        : "";
    await logActivity(c, "DELETE", `Soft-delete RM #${slug}${removed}`);
    return sendSuccess(c, { deleted }, 200);
};

export const restoreHandler = async (c: Context) => {
    const { slug }   = getValidated<ParamRMDTO>(c, "param");
    const actorEmail = (c.get("user") as RequestUser).email;
    const data       = await rmService.restore(slug, actorEmail);
    await logActivity(c, "UPDATE", `Restore RM #${slug}`);
    return sendSuccess(c, data, 200);
};

export const forceDeleteHandler = async (c: Context) => {
    const { slug }   = getValidated<ParamRMDTO>(c, "param");
    const actorEmail = (c.get("user") as RequestUser).email;
    const data       = await rmService.forceDelete(slug, actorEmail);
    await logActivity(c, "DELETE", `Hard-delete RM #${slug}`);
    return sendSuccess(c, data, 200);
};

export const cleanHandler = async (c: Context) => {
    const actorEmail = (c.get("user") as RequestUser).email;
    const data       = await rmService.clean(actorEmail);
    await logActivity(c, "CLEAN", "RM");
    return sendSuccess(c, data, 200);
};

export const exportCsvHandler = async (c: Context) => {
    const query  = getValidated<QueryRMDTO>(c, "query");
    const includeForecast = hasPerm(c, "inventory:rm-forecast:read");
    const er     = await exchangeRateService.getLatest();
    const buffer = await rmService.exportCsv(query, er.rates, { includeForecast, supplierAccess: supplierAccess(c) });
    return csvResponse(buffer, `rm-export-${Date.now()}.csv`);
};

export const exportRowsHandler = async (c: Context) => {
    const query = getValidated<QueryRMDTO>(c, "query");
    const includeForecast = hasPerm(c, "inventory:rm-forecast:read");
    const er    = await exchangeRateService.getLatest();
    const data  = await rmService.exportRows(query, er.rates, { includeForecast, supplierAccess: supplierAccess(c) });
    return sendSuccess(c, data, 200);
};

export const reportPrintHandler = async (c: Context) => {
    const request = getValidated<RequestRMReportDTO>(c, "json");
    const includeForecast = hasPerm(c, "inventory:rm-forecast:read");
    const er = await exchangeRateService.getLatest();
    const data = await rmService.reportRows(request, er.rates, { includeForecast, supplierAccess: supplierAccess(c) });
    await logActivity(c, "CREATE", `Report rm: print, scope=${request.scope}, columns=${request.columns?.length ?? "default"}`);
    return sendSuccess(c, data, 200);
};

export const reportCsvHandler = async (c: Context) => {
    const request = getValidated<RequestRMReportDTO>(c, "json");
    const includeForecast = hasPerm(c, "inventory:rm-forecast:read");
    const er = await exchangeRateService.getLatest();
    const data = await rmService.reportCsv(request, er.rates, { includeForecast, supplierAccess: supplierAccess(c) });
    await logActivity(c, "CREATE", `Report rm: csv, scope=${request.scope}, columns=${request.columns?.length ?? "default"}`);
    return csvResponse(data, "rm-report.csv");
};

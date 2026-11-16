import type { RequestRMReportDTO } from "./rm.schema.js";
import type { Context } from "hono";
import { sendSuccess, csvResponse } from "../../../../lib/api.response.js";
import { getValidated, hasPerm } from "../../../../lib/validator.js";
import { logActivity } from "../../../../lib/activity-logger.js";
import * as rmService from "./rm.service.js";
import * as exchangeRateService from "../../master/exchange-rate/exchange-rate.service.js";
import type { RequestRMDTO, QueryRMDTO, ParamRMDTO, RequestRMBulkForecastDTO, RequestRMStatusDTO, ResponseRMDTO } from "./rm.schema.js";
import type { RequestUser } from "../../../../types/index.js";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import { assertForecastParameterWrite } from "../../../../lib/forecast-permission.js";
import type { ItemActor } from "../shared/item-access.shared.js";

const supplierAccess = (c: Context): rmService.SupplierReadAccess => ({ general: hasPerm(c, "supplier:read"), fragrance: hasPerm(c, "supplier:fragrance:read") });

/** The acting user for the item rules (IM5, IM19): email and the key check with the is_system bypass. */
const actorOf = (c: Context): ItemActor => ({
    email: (c.get("user") as RequestUser).email,
    can: (key) => hasPerm(c, key),
});

// S26: a SKU or a slug may hold control characters inside the value; strip them in every log line.
const withoutControlChars = (value: string): string => value.replace(/[\u0000-\u001f\u007f]/gu, "");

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
    const can        = hasPerm(c, "inventory:rm-forecast:read");
    const data       = await rmService.create(body, actorOf(c));
    await logActivity(c, "CREATE", `RM ${withoutControlChars(data.sku)}: ${data.name}`);
    return sendSuccess(c, stripForecastParam(data, can), 201);
};

export const updateHandler = async (c: Context) => {
    const { slug }   = getValidated<ParamRMDTO>(c, "param");
    const body       = getValidated<Partial<RequestRMDTO>>(c, "json");
    assertForecastParameterWrite(c, [body.z_value], PERMISSIONS.inventory.rmForecastWrite);
    const can        = hasPerm(c, "inventory:rm-forecast:read");
    const data       = await rmService.update(slug, body, actorOf(c));
    await logActivity(c, "UPDATE", `RM #${withoutControlChars(slug)} (${withoutControlChars(data.sku)}): ${data.name}`);
    return sendSuccess(c, stripForecastParam(data, can), 200);
};

export const changeStatusHandler = async (c: Context) => {
    const { slug }   = getValidated<ParamRMDTO>(c, "param");
    const { status } = getValidated<RequestRMStatusDTO>(c, "json");
    const can        = hasPerm(c, "inventory:rm-forecast:read");
    const data       = await rmService.changeStatus(slug, status, actorOf(c));
    await logActivity(c, "UPDATE", `Changed RM ${withoutControlChars(data.sku)} status to ${status}`);
    return sendSuccess(c, stripForecastParam(data, can), 200);
};

export const setForecastEligibilityHandler = async (c: Context) => {
    const body = getValidated<RequestRMBulkForecastDTO>(c, "json");
    const data = await rmService.setForecastEligibility(body.slugs, body.is_others, actorOf(c));
    await logActivity(c, "UPDATE", `Set is_others=${body.is_others} for ${data.affected} RM`);
    return sendSuccess(c, data, 200);
};

export const softDeleteHandler = async (c: Context) => {
    const { slug }   = getValidated<ParamRMDTO>(c, "param");
    const { deleted, removed_anchor_group_item: item } = await rmService.softDelete(slug, actorOf(c));
    // Anchor group BR18: the removed item is not stored anywhere else, so the log keeps it.
    const removed = item
        ? `; removed from anchor group "${item.group_name}" (${item.role}${item.yield_per_anchor_unit === null ? "" : `, yield ${item.yield_per_anchor_unit}`})`
        : "";
    await logActivity(c, "DELETE", `Soft-delete RM #${withoutControlChars(slug)}${removed}`);
    return sendSuccess(c, { deleted }, 200);
};

export const restoreHandler = async (c: Context) => {
    const { slug }   = getValidated<ParamRMDTO>(c, "param");
    const data       = await rmService.restore(slug, actorOf(c));
    await logActivity(c, "UPDATE", `Restore RM #${withoutControlChars(slug)}`);
    return sendSuccess(c, data, 200);
};

export const forceDeleteHandler = async (c: Context) => {
    const { slug }   = getValidated<ParamRMDTO>(c, "param");
    const { deleted, sku } = await rmService.forceDelete(slug, actorOf(c));
    await logActivity(c, "DELETE", `Hard-delete RM #${withoutControlChars(slug)} (${withoutControlChars(sku)})`);
    return sendSuccess(c, { deleted }, 200);
};

export const cleanHandler = async (c: Context) => {
    const data       = await rmService.clean(actorOf(c));
    await logActivity(c, "CLEAN", `RM: ${data.deleted} deleted, ${data.skipped_count} skipped`);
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

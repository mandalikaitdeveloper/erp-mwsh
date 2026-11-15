import type { RequestFGReportDTO } from "./fg.schema.js";
import type { RequestFGGroupingChangeDTO } from "@erp/shared/inventory/fg/grouping/grouping.schema";
import type { Context } from "hono";
import type { ItemStatus } from "@prisma/client";
import { sendSuccess, csvResponse } from "../../../../lib/api.response.js";
import { logActivity } from "../../../../lib/activity-logger.js";
import { getValidated, hasPerm } from "../../../../lib/validator.js";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import * as fgService from "./fg.service.js";
import type { RequestFGDTO, QueryFGDTO, ParamFGDTO, ResponseFGDTO, ResponseFGDeleteDTO, RequestFGBulkForecastDTO, RequestFGBulkStatusDTO } from "./fg.schema.js";
import type { RequestUser } from "../../../../types/index.js";
import { ForbiddenError } from "../../../../lib/errors.js";
import { assertForecastParameterWrite } from "../../../../lib/forecast-permission.js";
import type { ItemActor } from "../shared/item-access.shared.js";

// S26: a SKU or a slug may hold control characters inside the value; strip them in every log line.
const withoutControlChars = (value: string): string => value.replace(/[\u0000-\u001f\u007f]/gu, "");

/** The acting user for the item rules (IM5, IM19): email and the key check with the is_system bypass. */
const actorOf = (c: Context): ItemActor => ({
    email: (c.get("user") as RequestUser).email,
    can: (key) => hasPerm(c, key),
});

const stripForecast = (item: ResponseFGDTO, can: boolean): ResponseFGDTO => ({
    ...item,
    forecast_param: can ? item.forecast_param : null,
});

export const listHandler = async (c: Context) => {
    const query = getValidated<QueryFGDTO>(c, "query");
    const can = hasPerm(c, PERMISSIONS.inventory.fgForecastRead);
    const data = await fgService.list(query);
    return sendSuccess(c, { ...data, items: data.items.map(item => stripForecast(item, can)) }, 200);
};

export const detailHandler = async (c: Context) => {
    const { slug } = getValidated<ParamFGDTO>(c, "param");
    const can = hasPerm(c, PERMISSIONS.inventory.fgForecastRead);
    const data = await fgService.detail(slug);
    return sendSuccess(c, stripForecast(data, can), 200);
};

export const createHandler = async (c: Context) => {
    const body = getValidated<RequestFGDTO>(c, "json");
    assertForecastParameterWrite(c, [body.z_value, body.lead_time, body.distribution_percentage, body.safety_percentage], PERMISSIONS.inventory.fgForecastWrite);
    if (body.forecast_group && (!hasPerm(c, PERMISSIONS.forecast.read) || !hasPerm(c, PERMISSIONS.forecast.settingsManage))) {
        throw new ForbiddenError("Akses ditolak: grouping membutuhkan permission forecast:read dan forecast:settings");
    }
    const can = hasPerm(c, PERMISSIONS.inventory.fgForecastRead);
    const data = await fgService.create(body, actorOf(c));
    await logActivity(c, "CREATE", `Created FG ${withoutControlChars(data.sku)}`);
    return sendSuccess(c, stripForecast(data, can), 201);
};

export const updateHandler = async (c: Context) => {
    const { slug } = getValidated<ParamFGDTO>(c, "param");
    const body = getValidated<Partial<RequestFGDTO> & { forecast_group_change?: RequestFGGroupingChangeDTO }>(c, "json");
    assertForecastParameterWrite(c, [body.z_value, body.lead_time, body.distribution_percentage, body.safety_percentage], PERMISSIONS.inventory.fgForecastWrite);
    if (body.forecast_group_change !== undefined && (!hasPerm(c, PERMISSIONS.forecast.read) || !hasPerm(c, PERMISSIONS.forecast.settingsManage))) {
        throw new ForbiddenError("Akses ditolak: grouping membutuhkan permission forecast:read dan forecast:settings");
    }
    const can = hasPerm(c, PERMISSIONS.inventory.fgForecastRead);
    const data = await fgService.update(slug, body, actorOf(c));
    await logActivity(c, "UPDATE", `Updated FG ${withoutControlChars(data.sku)}`);
    return sendSuccess(c, stripForecast(data, can), 200);
};

export const changeStatusHandler = async (c: Context) => {
    const { slug } = getValidated<ParamFGDTO>(c, "param");
    const { status } = getValidated<{ status: ItemStatus }>(c, "query");
    const data = await fgService.changeStatus(slug, status, actorOf(c));
    await logActivity(c, "UPDATE", `Changed FG ${withoutControlChars(data.sku)} status to ${status}`);
    return sendSuccess(c, data, 200);
};

export const changeBulkStatusHandler = async (c: Context) => {
    const body = getValidated<RequestFGBulkStatusDTO>(c, "json");
    const { changed_count, firstChangedSlug } = await fgService.changeBulkStatus(body, actorOf(c));
    const sample = firstChangedSlug ? ` (first: ${withoutControlChars(firstChangedSlug)})` : "";
    await logActivity(c, "UPDATE", `Changed FG bulk status to ${body.status}, ${changed_count} updated${sample}`);
    return sendSuccess(c, { changed_count }, 200);
};

export const setForecastEligibilityHandler = async (c: Context) => {
    const body = getValidated<RequestFGBulkForecastDTO>(c, "json");
    const data = await fgService.setForecastEligibility(body.slugs, body.is_others, actorOf(c));
    await logActivity(c, "UPDATE", `Set is_others=${body.is_others} for ${data.affected} FG`);
    return sendSuccess(c, data, 200);
};

export const softDeleteHandler = async (c: Context) => {
    const { slug } = getValidated<ParamFGDTO>(c, "param");
    const result = await fgService.softDelete(slug, actorOf(c));
    const item = result.removed_anchor_group_item;
    // Anchor group BR18: the removed item is not stored anywhere else, so the log keeps it (RM handler format).
    const removed = item
        ? `; removed from anchor group "${withoutControlChars(item.group_name)}" (${item.role}${item.yield_per_anchor_unit === null ? "" : `, yield ${item.yield_per_anchor_unit}`})`
        : "";
    await logActivity(c, "DELETE", `Soft deleted FG ${withoutControlChars(result.sku)}${removed}`);
    const data: ResponseFGDeleteDTO = { slug: result.slug };
    return sendSuccess(c, data, 200);
};

export const restoreHandler = async (c: Context) => {
    const { slug } = getValidated<ParamFGDTO>(c, "param");
    const fg = await fgService.restore(slug, actorOf(c));
    await logActivity(c, "UPDATE", `Restored FG ${withoutControlChars(fg.sku)}`);
    return sendSuccess(c, fg, 200);
};

export const cleanHandler = async (c: Context) => {
    const result = await fgService.clean(actorOf(c));
    await logActivity(
        c,
        "CLEAN",
        `Cleaned ${result.count} deleted FG records, skipped ${result.skipped_count} with history or another role key`,
    );
    return sendSuccess(c, result, 200);
};

export const exportCsvHandler = async (c: Context) => {
    const query = getValidated<QueryFGDTO>(c, "query");
    const includeForecast = hasPerm(c, PERMISSIONS.inventory.fgForecastRead);
    const buffer = await fgService.exportCsv(query, { includeForecast });
    return csvResponse(buffer, `fg-export-${Date.now()}.csv`);
};

export const exportRowsHandler = async (c: Context) => {
    const query = getValidated<QueryFGDTO>(c, "query");
    const includeForecast = hasPerm(c, PERMISSIONS.inventory.fgForecastRead);
    const data = await fgService.exportRows(query, { includeForecast });
    return sendSuccess(c, data, 200);
};

export const reportPrintHandler = async (c: Context) => {
    const request = getValidated<RequestFGReportDTO>(c, "json");
    const includeForecast = hasPerm(c, PERMISSIONS.inventory.fgForecastRead);
    const data = await fgService.reportRows(request, { includeForecast });
    await logActivity(c, "CREATE", `Report fg: print, scope=${request.scope}, columns=${request.columns?.length ?? "default"}`);
    return sendSuccess(c, data, 200);
};

export const reportCsvHandler = async (c: Context) => {
    const request = getValidated<RequestFGReportDTO>(c, "json");
    const includeForecast = hasPerm(c, PERMISSIONS.inventory.fgForecastRead);
    const data = await fgService.reportCsv(request, { includeForecast });
    await logActivity(c, "CREATE", `Report fg: csv, scope=${request.scope}, columns=${request.columns?.length ?? "default"}`);
    return csvResponse(data, "fg-report.csv");
};

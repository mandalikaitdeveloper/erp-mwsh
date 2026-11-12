import type { RequestFGReportDTO } from "./fg.schema.js";
import type { RequestFGGroupingChangeDTO } from "@erp/shared/inventory/fg/grouping/grouping.schema";
import type { Context } from "hono";
import { sendSuccess, csvResponse } from "../../../../lib/api.response.js";
import { logActivity } from "../../../../lib/activity-logger.js";
import { getValidated, hasPerm } from "../../../../lib/validator.js";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import * as fgService from "./fg.service.js";
import type { RequestFGDTO, QueryFGDTO, QueryFGDeleteDTO, ParamFGDTO, ResponseFGDTO, ResponseFGDeleteDTO, RequestFGBulkForecastDTO, RequestFGBulkStatusDTO } from "./fg.schema.js";
import { assertPairPerms, pairLogDetail, withoutControlChars } from "./paired-rm/paired-rm.controller.js";
import type { RequestUser } from "../../../../types/index.js";
import type { FGStatus } from "@prisma/client";
import { ForbiddenError } from "../../../../lib/errors.js";
import { assertForecastParameterWrite } from "../../../../lib/forecast-permission.js";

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
    // README PC1: a pair at create needs the keys of the pair route, checked after validation.
    if (body.paired_rm) assertPairPerms(c, body.paired_rm);
    const actorEmail = (c.get("user") as RequestUser).email;
    const can = hasPerm(c, PERMISSIONS.inventory.fgForecastRead);
    const { fg: data, pair } = await fgService.createWithOutcome(body, actorEmail, { canReadRm: hasPerm(c, PERMISSIONS.inventory.rmRead) });
    // FG README F3: the create log names the paired FG stock setting.
    await logActivity(c, "CREATE", `Created FG ${withoutControlChars(data.code)}, count_fg_stock_in_rm_planning=${data.count_fg_stock_in_rm_planning}${pair ? `; paired ${pairLogDetail(pair)}` : ""}`);
    return sendSuccess(c, stripForecast(data, can), 201);
};

export const updateHandler = async (c: Context) => {
    const { slug } = getValidated<ParamFGDTO>(c, "param");
    const body = getValidated<Partial<RequestFGDTO> & { forecast_group_change?: RequestFGGroupingChangeDTO }>(c, "json");
    assertForecastParameterWrite(c, [body.z_value, body.lead_time, body.distribution_percentage, body.safety_percentage], PERMISSIONS.inventory.fgForecastWrite);
    if (body.forecast_group_change !== undefined && (!hasPerm(c, PERMISSIONS.forecast.read) || !hasPerm(c, PERMISSIONS.forecast.settingsManage))) {
        throw new ForbiddenError("Akses ditolak: grouping membutuhkan permission forecast:read dan forecast:settings");
    }
    const actorEmail = (c.get("user") as RequestUser).email;
    const can = hasPerm(c, PERMISSIONS.inventory.fgForecastRead);
    const { fg: data, countFgStockInRmPlanningChange: change } = await fgService.updateWithSettingChange(slug, body, actorEmail);
    // FG README F3: old → new only when the setting changes.
    const setting = change ? `, count_fg_stock_in_rm_planning ${change.from} -> ${change.to}` : "";
    await logActivity(c, "UPDATE", `Updated FG ${slug}${setting}`);
    return sendSuccess(c, stripForecast(data, can), 200);
};

export const changeStatusHandler = async (c: Context) => {
    const { slug } = getValidated<ParamFGDTO>(c, "param");
    const { status } = getValidated<{ status: FGStatus }>(c, "query");
    const actorEmail = (c.get("user") as RequestUser).email;
    const data = await fgService.changeStatus(slug, status, actorEmail);
    await logActivity(c, "UPDATE", `Changed FG ${slug} status to ${status}`);
    return sendSuccess(c, data, 200);
};

export const changeBulkStatusHandler = async (c: Context) => {
    const body = getValidated<RequestFGBulkStatusDTO>(c, "json");
    const actorEmail = (c.get("user") as RequestUser).email;
    const { changed_count, firstChangedSlug } = await fgService.changeBulkStatus(body, actorEmail);
    const sample = firstChangedSlug ? ` (first: ${firstChangedSlug})` : "";
    await logActivity(c, "UPDATE", `Changed FG bulk status to ${body.status}, ${changed_count} updated${sample}`);
    return sendSuccess(c, { changed_count }, 200);
};

export const setForecastEligibilityHandler = async (c: Context) => {
    const body = getValidated<RequestFGBulkForecastDTO>(c, "json");
    const actorEmail = (c.get("user") as RequestUser).email;
    const data = await fgService.setForecastEligibility(body.slugs, body.is_others, actorEmail);
    await logActivity(c, "UPDATE", `Set is_others=${body.is_others} for ${data.affected} FG`);
    return sendSuccess(c, data, 200);
};

// The log cuts after 252 characters, and an RM slug can have 255. So the RM is named by id and barcode,
// and the identity part comes first (max 225 characters); a cut removes only anchor group detail (plan N5).
const pairedRmLabel = (rm: { id: string; barcode: string | null }): string =>
    `${rm.id} (${rm.barcode === null ? "-" : withoutControlChars(rm.barcode)})`;

export const softDeleteHandler = async (c: Context) => {
    const { slug } = getValidated<ParamFGDTO>(c, "param");
    const { trash_paired_rm } = getValidated<QueryFGDeleteDTO>(c, "query");
    const actorEmail = (c.get("user") as RequestUser).email;
    const result = await fgService.softDelete(slug, actorEmail, { trashPairedRm: trash_paired_rm });
    const item = result.removed_anchor_group_item;
    const trashed = result.paired_rm ? `; trashed paired RM ${pairedRmLabel(result.paired_rm)}` : "";
    const released = result.released_rm ? `; released paired RM ${pairedRmLabel(result.released_rm)}` : "";
    // Anchor group BR18: the removed item is not stored anywhere else, so the log keeps it (RM handler format).
    const removed = item
        ? `; removed from anchor group "${item.group_name}" (${item.role}${item.yield_per_anchor_unit === null ? "" : `, yield ${item.yield_per_anchor_unit}`})`
        : "";
    // S26: an FG code and an RM barcode may hold control characters inside the value.
    await logActivity(c, "DELETE", `Soft deleted FG ${withoutControlChars(result.fg_code)}${trashed}${released}${removed}`);
    const data: ResponseFGDeleteDTO = {
        slug: result.slug,
        paired_rm: result.paired_rm
            ? { slug: result.paired_rm.slug, barcode: result.paired_rm.barcode, name: result.paired_rm.name }
            : null,
        released_rm: result.released_rm
            ? { slug: result.released_rm.slug, barcode: result.released_rm.barcode, name: result.released_rm.name }
            : null,
    };
    return sendSuccess(c, data, 200);
};

export const restoreHandler = async (c: Context) => {
    const { slug } = getValidated<ParamFGDTO>(c, "param");
    const actorEmail = (c.get("user") as RequestUser).email;
    const { fg, restored_rm } = await fgService.restore(slug, actorEmail);
    const restoredRm = restored_rm ? `; restored paired RM ${pairedRmLabel(restored_rm)}` : "";
    await logActivity(c, "UPDATE", `Restored FG ${withoutControlChars(fg.code)}${restoredRm}`);
    return sendSuccess(c, fg, 200);
};

export const cleanHandler = async (c: Context) => {
    const result = await fgService.clean();
    await logActivity(
        c,
        "CLEAN",
        `Cleaned ${result.count} deleted FG records, skipped ${result.skipped_count} with finalized forecast`,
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

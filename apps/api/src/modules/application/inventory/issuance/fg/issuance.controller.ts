import type { RequestFGIssuanceReportDTO, RequestFGIssuanceRekapReportDTO } from "./issuance.schema.js";
import type { Context } from "hono";
import { csvResponse, sendSuccess } from "../../../../../lib/api.response.js";
import { getValidated } from "../../../../../lib/validator.js";
import { logActivity } from "../../../../../lib/activity-logger.js";
import * as issuanceService from "./issuance.service.js";
import type {
    RequestFGIssuanceDTO, QueryFGIssuanceDTO, QueryFGIssuanceRekapDTO,
    RequestFGIssuanceLockDTO,
} from "./issuance.schema.js";
import type { RequestUser } from "../../../../../types/index.js";

type IssuanceContext = Context<{ Variables: { user: RequestUser } }>;

export const listHandler = async (c: IssuanceContext) => {
    const query = getValidated<QueryFGIssuanceDTO>(c, "query");
    return sendSuccess(c, await issuanceService.list(query), 200);
};

export const rekapHandler = async (c: IssuanceContext) => {
    const query = getValidated<QueryFGIssuanceRekapDTO>(c, "query");
    return sendSuccess(c, await issuanceService.rekap(query), 200);
};

export const bulkUpsertHandler = async (c: IssuanceContext) => {
    const body = getValidated<RequestFGIssuanceDTO>(c, "json");
    const actorEmail = c.get("user").email;
    const data = await issuanceService.bulkUpsert(body, actorEmail);
    await logActivity(c, "CREATE", `Issuance FG ${body.fg_slug} ${body.year}-${body.month} (${body.channels.length} items)`);
    return sendSuccess(c, data, 200);
};

export const lockHandler = async (c: IssuanceContext) => {
    const body = getValidated<RequestFGIssuanceLockDTO>(c, "json");
    const actorEmail = c.get("user").email;
    const data = await issuanceService.lock(body, actorEmail);
    await logActivity(c, "UPDATE", `${body.action} issuance FG ${body.fg_slug} ${body.year}-${body.month}`);
    return sendSuccess(c, data, 200);
};

export const exportCsvHandler = async (c: IssuanceContext) => {
    const query = getValidated<QueryFGIssuanceDTO>(c, "query");
    const buffer = await issuanceService.exportCsv(query);
    return csvResponse(buffer, `fg-issuance-${Date.now()}.csv`);
};

export const exportRekapCsvHandler = async (c: IssuanceContext) => {
    const query = getValidated<QueryFGIssuanceRekapDTO>(c, "query");
    const buffer = await issuanceService.exportRekapCsv(query);
    return csvResponse(buffer, `fg-issuance-rekap-${query.year}-${query.month}.csv`);
};

export const reportPrintHandler = async (c: Context) => {
    const request = getValidated<RequestFGIssuanceReportDTO>(c, "json");
    const data = await issuanceService.report(request);
    await logActivity(c, "CREATE", `Report FGIssuance: print, scope=${request.scope}, columns=${request.columns?.length ?? "default"}`);
    return sendSuccess(c, data, 200);
};
export const reportCsvHandler = async (c: Context) => {
    const request = getValidated<RequestFGIssuanceReportDTO>(c, "json");
    const data = await issuanceService.reportCsv(request);
    await logActivity(c, "CREATE", `Report FGIssuance: csv, scope=${request.scope}, columns=${request.columns?.length ?? "default"}`);
    return csvResponse(data, "fgissuance-report.csv");
};

export const reportRekapPrintHandler = async (c: Context) => {
    const request = getValidated<RequestFGIssuanceRekapReportDTO>(c, "json");
    const data = await issuanceService.reportRekap(request);
    await logActivity(c, "CREATE", `Report FGIssuanceRekap: print, scope=${request.scope}, columns=${request.columns?.length ?? "default"}`);
    return sendSuccess(c, data, 200);
};
export const reportRekapCsvHandler = async (c: Context) => {
    const request = getValidated<RequestFGIssuanceRekapReportDTO>(c, "json");
    const data = await issuanceService.reportRekapCsv(request);
    await logActivity(c, "CREATE", `Report FGIssuanceRekap: csv, scope=${request.scope}, columns=${request.columns?.length ?? "default"}`);
    return csvResponse(data, "fgissuancerekap-report.csv");
};

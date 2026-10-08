import type { RequestRMIssuanceReportDTO, RequestRMIssuanceRekapReportDTO } from "./issuance.schema.js";
import type { Context } from "hono";
import { csvResponse, sendSuccess } from "../../../../../lib/api.response.js";
import { getValidated } from "../../../../../lib/validator.js";
import { logActivity } from "../../../../../lib/activity-logger.js";
import * as rmIssuanceService from "./issuance.service.js";
import type {
    RequestRMIssuanceDTO, QueryRMIssuanceDTO, QueryRMIssuanceRekapDTO,
    RequestRMIssuanceLockDTO,
} from "./issuance.schema.js";
import type { RequestUser } from "../../../../../types/index.js";

type RMIssuanceContext = Context<{ Variables: { user: RequestUser } }>;

export const listHandler = async (c: RMIssuanceContext) => {
    const query = getValidated<QueryRMIssuanceDTO>(c, "query");
    return sendSuccess(c, await rmIssuanceService.list(query), 200);
};

export const rekapHandler = async (c: RMIssuanceContext) => {
    const query = getValidated<QueryRMIssuanceRekapDTO>(c, "query");
    return sendSuccess(c, await rmIssuanceService.rekap(query), 200);
};

export const bulkUpsertHandler = async (c: RMIssuanceContext) => {
    const body = getValidated<RequestRMIssuanceDTO>(c, "json");
    const actorEmail = c.get("user").email;
    const data = await rmIssuanceService.bulkUpsert(body, actorEmail);
    await logActivity(c, "CREATE", `Issuance RM ${body.rm_slug} ${body.year}-${body.month} (${body.channels.length} items)`);
    return sendSuccess(c, data, 200);
};

export const lockHandler = async (c: RMIssuanceContext) => {
    const body = getValidated<RequestRMIssuanceLockDTO>(c, "json");
    const actorEmail = c.get("user").email;
    const data = await rmIssuanceService.lock(body, actorEmail);
    await logActivity(c, "UPDATE", `${body.action} issuance RM ${body.rm_slug} ${body.year}-${body.month}`);
    return sendSuccess(c, data, 200);
};

export const exportCsvHandler = async (c: RMIssuanceContext) => {
    const query = getValidated<QueryRMIssuanceDTO>(c, "query");
    const buffer = await rmIssuanceService.exportCsv(query);
    return csvResponse(buffer, `rm-issuance-${Date.now()}.csv`);
};

export const exportRekapCsvHandler = async (c: RMIssuanceContext) => {
    const query = getValidated<QueryRMIssuanceRekapDTO>(c, "query");
    const buffer = await rmIssuanceService.exportRekapCsv(query);
    return csvResponse(buffer, `rm-issuance-rekap-${query.year}-${query.month}.csv`);
};

export const reportPrintHandler = async (c: Context) => {
    const request = getValidated<RequestRMIssuanceReportDTO>(c, "json");
    const data = await rmIssuanceService.report(request);
    await logActivity(c, "CREATE", `Report RMIssuance: print, scope=${request.scope}, columns=${request.columns?.length ?? "default"}`);
    return sendSuccess(c, data, 200);
};
export const reportCsvHandler = async (c: Context) => {
    const request = getValidated<RequestRMIssuanceReportDTO>(c, "json");
    const data = await rmIssuanceService.reportCsv(request);
    await logActivity(c, "CREATE", `Report RMIssuance: csv, scope=${request.scope}, columns=${request.columns?.length ?? "default"}`);
    return csvResponse(data, "rmissuance-report.csv");
};

export const reportRekapPrintHandler = async (c: Context) => {
    const request = getValidated<RequestRMIssuanceRekapReportDTO>(c, "json");
    const data = await rmIssuanceService.reportRekap(request);
    await logActivity(c, "CREATE", `Report RMIssuanceRekap: print, scope=${request.scope}, columns=${request.columns?.length ?? "default"}`);
    return sendSuccess(c, data, 200);
};
export const reportRekapCsvHandler = async (c: Context) => {
    const request = getValidated<RequestRMIssuanceRekapReportDTO>(c, "json");
    const data = await rmIssuanceService.reportRekapCsv(request);
    await logActivity(c, "CREATE", `Report RMIssuanceRekap: csv, scope=${request.scope}, columns=${request.columns?.length ?? "default"}`);
    return csvResponse(data, "rmissuancerekap-report.csv");
};

import type { Context } from "hono";
import { csvResponse, sendSuccess } from "../../../../../lib/api.response.js";
import { getValidated } from "../../../../../lib/validator.js";
import { logActivity } from "../../../../../lib/activity-logger.js";
import * as issuanceService from "./issuance.service.js";
import type {
    RequestIssuanceBulkDTO, QueryIssuanceDTO, QueryIssuanceRekapDTO,
    LockIssuanceDTO, DeleteIssuanceQueryDTO,
} from "./issuance.schema.js";
import type { RequestUser } from "../../../../../types/index.js";

export const listHandler = async (c: Context) => {
    const query = getValidated<QueryIssuanceDTO>(c, "query");
    return sendSuccess(c, await issuanceService.list(query), 200);
};

export const rekapHandler = async (c: Context) => {
    const query = getValidated<QueryIssuanceRekapDTO>(c, "query");
    return sendSuccess(c, await issuanceService.rekap(query), 200);
};

export const bulkUpsertHandler = async (c: Context) => {
    const body = getValidated<RequestIssuanceBulkDTO>(c, "json");
    const actorEmail = (c.get("user") as RequestUser).email;
    const data = await issuanceService.bulkUpsert(body, actorEmail);
    await logActivity(c, "CREATE", `Issuance FG ${body.fg_slug} ${body.year}-${body.month} (${body.items.length} items)`);
    return sendSuccess(c, data, 200);
};

export const lockHandler = async (c: Context) => {
    const body = getValidated<LockIssuanceDTO>(c, "json");
    const actorEmail = (c.get("user") as RequestUser).email;
    const data = await issuanceService.lock(body, actorEmail);
    await logActivity(c, "UPDATE", `${body.action} issuance FG ${body.fg_slug} ${body.year}-${body.month}`);
    return sendSuccess(c, data, 200);
};

export const deleteHandler = async (c: Context) => {
    const query = getValidated<DeleteIssuanceQueryDTO>(c, "query");
    const data = await issuanceService.remove(query);
    await logActivity(c, "DELETE", `Deleted issuance FG ${query.fg_slug} ${query.year}-${query.month} ${query.channel_code}`);
    return sendSuccess(c, data, 200);
};

export const exportCsvHandler = async (c: Context) => {
    const query = getValidated<QueryIssuanceDTO>(c, "query");
    const buffer = await issuanceService.exportCsv(query);
    return csvResponse(buffer, `fg-issuance-${Date.now()}.csv`);
};

export const exportRekapCsvHandler = async (c: Context) => {
    const query = getValidated<QueryIssuanceRekapDTO>(c, "query");
    const buffer = await issuanceService.exportRekapCsv(query);
    return csvResponse(buffer, `fg-issuance-rekap-${query.year}-${query.month}.csv`);
};

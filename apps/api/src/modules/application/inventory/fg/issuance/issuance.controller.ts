import type { Context } from "hono";
import { sendSuccess } from "../../../../../lib/api.response.js";
import { getValidated } from "../../../../../lib/validator.js";
import { logActivity } from "../../../../../lib/activity-logger.js";
import * as issuanceService from "./issuance.service.js";
import type {
    RequestIssuanceBulkDTO, QueryIssuanceDTO, QueryIssuanceRekapDTO,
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

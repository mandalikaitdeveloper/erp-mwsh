import type { Context } from "hono";
import { logActivity } from "../../../../lib/activity-logger.js";
import { sendSuccess } from "../../../../lib/api.response.js";
import { getValidated } from "../../../../lib/validator.js";
import type { RequestUser } from "../../../../types/index.js";
import type {
    QueryItemIssuanceDTO,
    QueryItemIssuanceEntryDTO,
    QueryItemIssuanceItemsDTO,
    QueryItemIssuanceRekapDTO,
    RequestItemIssuanceLockDTO,
    RequestSaveItemIssuanceFgDTO,
} from "./issuance.schema.js";
import * as issuanceService from "./issuance.service.js";
import type { IssuanceType } from "./issuance.service.js";

// One handler set for FG and RM item issuance. The route passes the type; no body field sets it (BR2).
// Every mutation writes the activity log here (BR17, A04).
export const createIssuanceHandlers = (type: IssuanceType) => ({
    list: async (c: Context) => {
        const query = getValidated<QueryItemIssuanceDTO>(c, "query");
        return sendSuccess(c, await issuanceService.listItemIssuance(type, query), 200);
    },

    rekap: async (c: Context) => {
        const query = getValidated<QueryItemIssuanceRekapDTO>(c, "query");
        return sendSuccess(c, await issuanceService.rekapItemIssuance(type, query), 200);
    },

    entry: async (c: Context) => {
        const query = getValidated<QueryItemIssuanceEntryDTO>(c, "query");
        return sendSuccess(c, await issuanceService.getItemIssuanceEntry(type, query), 200);
    },

    items: async (c: Context) => {
        const query = getValidated<QueryItemIssuanceItemsDTO>(c, "query");
        return sendSuccess(c, await issuanceService.listEligibleIssuanceItems(type, query), 200);
    },

    save: async (c: Context) => {
        const body = getValidated<RequestSaveItemIssuanceFgDTO>(c, "json");
        const actorEmail = (c.get("user") as RequestUser).email;
        const data = await issuanceService.saveItemIssuance(type, body, actorEmail);
        await logActivity(c, "CREATE", `Item issuance ${type} ${data.sku} ${body.year}-${body.month} (${body.channels.length} channels)`);
        return sendSuccess(c, data, 200);
    },

    lock: async (c: Context) => {
        const body = getValidated<RequestItemIssuanceLockDTO>(c, "json");
        const actorEmail = (c.get("user") as RequestUser).email;
        const data = await issuanceService.lockItemIssuance(type, body, actorEmail);
        await logActivity(
            c,
            "UPDATE",
            `${body.action} item issuance ${type} item ${body.item_id} ${body.year}-${body.month}${body.channel_code ? ` channel ${body.channel_code}` : ""}`,
        );
        return sendSuccess(c, data, 200);
    },
});

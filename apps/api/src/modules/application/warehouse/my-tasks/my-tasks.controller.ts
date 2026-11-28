import type { Context } from "hono";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import { sendSuccess } from "../../../../lib/api.response.js";
import { hasPerm } from "../../../../lib/validator.js";
import type { RequestUser } from "../../../../types/index.js";
import * as myTasksService from "./my-tasks.service.js";

const P = PERMISSIONS.warehouse;

// GET only: no activity log (S02 writes it for mutations). The keys decide which counts the body holds.
export const myTasksCountHandler = async (c: Context) => {
    const actor = c.get("user") as RequestUser;
    const data = await myTasksService.myTasksCount(actor, {
        transfer: hasPerm(c, P.transferRead),
        opname: hasPerm(c, P.opnameRead),
    });
    return sendSuccess(c, data, 200);
};

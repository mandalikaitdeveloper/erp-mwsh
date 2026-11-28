import type { Context } from "hono";
import { sendSuccess } from "../../../lib/api.response.js";
import { getValidated } from "../../../lib/validator.js";
import { logActivity } from "../../../lib/activity-logger.js";
import { warehouseScopeOf } from "@erp/shared/rbac/warehouse-access";
import * as outletService from "./outlet.service.js";
import type {
    RequestOutletCreateDTO, UpdateOutletDTO, QueryOutletDTO, ParamOutletDTO,
} from "./outlet.schema.js";
import type { RequestUser } from "../../../types/index.js";

export const listHandler = async (c: Context) => {
    const query = getValidated<QueryOutletDTO>(c, "query");
    return sendSuccess(c, await outletService.list(query), 200);
};

export const detailHandler = async (c: Context) => {
    const { slug } = getValidated<ParamOutletDTO>(c, "param");
    return sendSuccess(c, await outletService.detail(slug), 200);
};

export const createHandler = async (c: Context) => {
    const body       = getValidated<RequestOutletCreateDTO>(c, "json");
    const actor      = c.get("user") as RequestUser;
    // SEC-7 (S05): the Warehouses that the create names must be in the actor's Warehouse scope.
    const data       = await outletService.create(body, actor.email, warehouseScopeOf(actor.perms, actor.is_system));
    await logActivity(c, "CREATE", `Outlet: ${data.name}`);
    return sendSuccess(c, data, 201);
};

export const updateHandler = async (c: Context) => {
    const { slug }   = getValidated<ParamOutletDTO>(c, "param");
    const body       = getValidated<UpdateOutletDTO>(c, "json");
    const actorEmail = (c.get("user") as RequestUser).email;
    const data       = await outletService.update(slug, body, actorEmail);
    await logActivity(c, "UPDATE", `Outlet #${slug}: ${data.name}`);
    return sendSuccess(c, data, 200);
};

export const softDeleteHandler = async (c: Context) => {
    const { slug }   = getValidated<ParamOutletDTO>(c, "param");
    const actorEmail = (c.get("user") as RequestUser).email;
    const data       = await outletService.softDelete(slug, actorEmail);
    await logActivity(c, "DELETE", `Soft-delete Outlet #${slug}`);
    return sendSuccess(c, data, 200);
};

export const restoreHandler = async (c: Context) => {
    const { slug }   = getValidated<ParamOutletDTO>(c, "param");
    const actorEmail = (c.get("user") as RequestUser).email;
    const data       = await outletService.restore(slug, actorEmail);
    await logActivity(c, "UPDATE", `Restore Outlet #${slug}`);
    return sendSuccess(c, data, 200);
};

export const cleanHandler = async (c: Context) => {
    const actorEmail = (c.get("user") as RequestUser).email;
    const data       = await outletService.clean(actorEmail);
    await logActivity(c, "CLEAN", "Outlet");
    return sendSuccess(c, data, 200);
};

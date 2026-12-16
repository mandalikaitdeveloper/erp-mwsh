import type { Context } from "hono";
import { sendSuccess } from "../../../lib/api.response.js";
import { getValidated, hasPerm } from "../../../lib/validator.js";
import { logActivity } from "../../../lib/activity-logger.js";
import * as warehouseService from "./warehouse.service.js";
import { resolveWarehouseScope, supplyActivityLines } from "./warehouse.shared.js";
import type { RequestWarehouseDTO, RequestWarehouseMainDTO, UpdateWarehouseDTO, QueryWarehouseDTO, ParamWarehouseDTO } from "./warehouse.schema.js";
import type { RequestUser } from "../../../types/index.js";

const scopeOf = (c: Context) => resolveWarehouseScope(c.get("user") as RequestUser);

export const listHandler = async (c: Context) => {
    const query = getValidated<QueryWarehouseDTO>(c, "query");
    // BR2: the transfer count reaches only a holder of warehouse:transfer:read (hasPerm bypasses for a system position).
    const transfers = hasPerm(c, "warehouse:transfer:read");
    return sendSuccess(c, await warehouseService.list(query, scopeOf(c), { transfers }), 200);
};

export const detailHandler = async (c: Context) => {
    const { slug } = getValidated<ParamWarehouseDTO>(c, "param");
    return sendSuccess(c, await warehouseService.detail(slug, scopeOf(c)), 200);
};

export const createHandler = async (c: Context) => {
    const body       = getValidated<RequestWarehouseDTO>(c, "json");
    const actorEmail = (c.get("user") as RequestUser).email;
    const data       = await warehouseService.create(body, actorEmail);
    await logActivity(c, "CREATE", `Warehouse: ${data.name}`);
    return sendSuccess(c, data, 201);
};

export const updateHandler = async (c: Context) => {
    const { slug }   = getValidated<ParamWarehouseDTO>(c, "param");
    const body       = getValidated<UpdateWarehouseDTO>(c, "json");
    const actorEmail = (c.get("user") as RequestUser).email;
    const { data, change } = await warehouseService.updateWithSupplyChange(slug, body, actorEmail, scopeOf(c));
    // S14: every slug removed or added by a relation save is recorded, in further rows when one row is too short.
    for (const line of supplyActivityLines(slug, data.name, change)) await logActivity(c, "UPDATE", line);
    return sendSuccess(c, data, 200);
};

export const setMainHandler = async (c: Context) => {
    const { slug }   = getValidated<ParamWarehouseDTO>(c, "param");
    const body       = getValidated<RequestWarehouseMainDTO>(c, "json");
    const actorEmail = (c.get("user") as RequestUser).email;
    const { data, previous, changed } = await warehouseService.setMain(slug, body, actorEmail, scopeOf(c));
    // S02: one row for the new holder and one for the old holder, with the mark before and after. A repeat move writes none.
    if (changed) {
        await logActivity(c, "UPDATE", `Warehouse #${slug}: main_kind null -> ${body.main_kind}`);
        if (previous) await logActivity(c, "UPDATE", `Warehouse #${previous.slug}: main_kind ${body.main_kind} -> null`);
    }
    return sendSuccess(c, data, 200);
};

export const softDeleteHandler =async (c: Context) => {
    const { slug }   = getValidated<ParamWarehouseDTO>(c, "param");
    const actorEmail = (c.get("user") as RequestUser).email;
    const data       = await warehouseService.softDelete(slug, actorEmail, scopeOf(c));
    await logActivity(c, "DELETE", `Soft-delete Warehouse #${slug}`);
    return sendSuccess(c, data, 200);
};

export const restoreHandler = async (c: Context) => {
    const { slug }   = getValidated<ParamWarehouseDTO>(c, "param");
    const actorEmail = (c.get("user") as RequestUser).email;
    const data       = await warehouseService.restore(slug, actorEmail, scopeOf(c));
    await logActivity(c, "UPDATE", `Restore Warehouse #${slug}`);
    return sendSuccess(c, data, 200);
};

export const cleanHandler = async (c: Context) => {
    const actorEmail = (c.get("user") as RequestUser).email;
    const data       = await warehouseService.clean(actorEmail);
    await logActivity(c, "CLEAN", `Warehouse: deleted ${data.deleted}, skipped ${data.skipped}`);
    return sendSuccess(c, data, 200);
};

import type { Context } from "hono";
import { sendSuccess } from "../../../../lib/api.response.js";
import { logActivity } from "../../../../lib/activity-logger.js";
import { getValidated, hasPerm } from "../../../../lib/validator.js";
import type { SupplierRowsActor } from "../../../../lib/item-supplier-rows.js";
import type { RequestUser } from "../../../../types/index.js";
import * as generalItemService from "./general-item.service.js";
import type {
    ParamGeneralItemDTO,
    QueryGeneralItemDTO,
    RequestGeneralItemDTO,
    RequestGeneralItemStatusDTO,
    RequestGeneralItemSuppliersDTO,
} from "./general-item.schema.js";

const emailOf = (c: Context): string => (c.get("user") as RequestUser).email;

/** The key check with the is_system bypass, for the supplier filters (IM19) and the fragrance guard. */
const actorOf = (c: Context): SupplierRowsActor => ({ can: (key) => hasPerm(c, key) });

// S26: a SKU or a slug may hold control characters inside the value; the log keeps none.
const clean = (value: string): string => value.replace(/[\u0000-\u001f\u007f]/gu, "");

export const listHandler = async (c: Context) => {
    const query = getValidated<QueryGeneralItemDTO>(c, "query");
    return sendSuccess(c, await generalItemService.list(query), 200);
};

export const detailHandler = async (c: Context) => {
    const { slug } = getValidated<ParamGeneralItemDTO>(c, "param");
    return sendSuccess(c, await generalItemService.detail(slug), 200);
};

export const createHandler = async (c: Context) => {
    const body = getValidated<RequestGeneralItemDTO>(c, "json");
    const data = await generalItemService.create(body, emailOf(c));
    await logActivity(c, "CREATE", `Created general item ${clean(data.sku)}: ${clean(data.name)}`);
    return sendSuccess(c, data, 201);
};

export const updateHandler = async (c: Context) => {
    const { slug } = getValidated<ParamGeneralItemDTO>(c, "param");
    const body = getValidated<generalItemService.GeneralItemUpdate>(c, "json");
    const data = await generalItemService.update(slug, body, emailOf(c));
    await logActivity(c, "UPDATE", `Updated general item #${clean(slug)} (${clean(data.sku)}): ${clean(data.name)}`);
    return sendSuccess(c, data, 200);
};

export const changeStatusHandler = async (c: Context) => {
    const { slug } = getValidated<ParamGeneralItemDTO>(c, "param");
    const body = getValidated<RequestGeneralItemStatusDTO>(c, "json");
    const data = await generalItemService.changeStatus(slug, body, emailOf(c));
    await logActivity(c, "UPDATE", `Changed general item ${clean(data.sku)} status to ${data.status}`);
    return sendSuccess(c, data, 200);
};

export const softDeleteHandler = async (c: Context) => {
    const { slug } = getValidated<ParamGeneralItemDTO>(c, "param");
    const { deleted, sku } = await generalItemService.softDelete(slug, emailOf(c));
    await logActivity(c, "DELETE", `Soft-delete general item #${clean(slug)} (${clean(sku)})`);
    return sendSuccess(c, { deleted }, 200);
};

export const restoreHandler = async (c: Context) => {
    const { slug } = getValidated<ParamGeneralItemDTO>(c, "param");
    const { restored, sku } = await generalItemService.restore(slug, emailOf(c));
    await logActivity(c, "UPDATE", `Restore general item #${clean(slug)} (${clean(sku)})`);
    return sendSuccess(c, { restored }, 200);
};

export const cleanHandler = async (c: Context) => {
    const data = await generalItemService.clean();
    await logActivity(c, "CLEAN", `General items clean: ${data.deleted} deleted, ${data.skipped_count} skipped`);
    return sendSuccess(c, data, 200);
};

export const getSuppliersHandler = async (c: Context) => {
    const { slug } = getValidated<ParamGeneralItemDTO>(c, "param");
    return sendSuccess(c, await generalItemService.getSuppliers(slug, actorOf(c)), 200);
};

export const saveSuppliersHandler = async (c: Context) => {
    const { slug } = getValidated<ParamGeneralItemDTO>(c, "param");
    const body = getValidated<RequestGeneralItemSuppliersDTO>(c, "json");
    const { sku, ...data } = await generalItemService.saveSuppliers(slug, body, actorOf(c));
    await logActivity(c, "UPDATE", `Updated suppliers of general item #${clean(slug)} (${clean(sku)}): ${data.suppliers.length} rows visible`);
    return sendSuccess(c, data, 200);
};

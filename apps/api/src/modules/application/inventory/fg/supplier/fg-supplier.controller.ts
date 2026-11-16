import type { Context } from "hono";
import { sendSuccess } from "../../../../../lib/api.response.js";
import { logActivity } from "../../../../../lib/activity-logger.js";
import { getValidated, hasPerm } from "../../../../../lib/validator.js";
import type { SupplierRowsActor } from "../../../../../lib/item-supplier-rows.js";
import * as fgSupplierService from "./fg-supplier.service.js";
import type { ParamFGSupplierDTO, RequestFGSuppliersDTO } from "./fg-supplier.schema.js";

/** The key check with the is_system bypass, for the supplier filters (IM19) and the fragrance guard. */
const actorOf = (c: Context): SupplierRowsActor => ({ can: (key) => hasPerm(c, key) });

// S26: a SKU or a slug may hold control characters inside the value; the log keeps none.
const clean = (value: string): string => value.replace(/[\u0000-\u001f\u007f]/gu, "");

export const getSuppliersHandler = async (c: Context) => {
    const { slug } = getValidated<ParamFGSupplierDTO>(c, "param");
    return sendSuccess(c, await fgSupplierService.getSuppliers(slug, actorOf(c)), 200);
};

export const saveSuppliersHandler = async (c: Context) => {
    const { slug } = getValidated<ParamFGSupplierDTO>(c, "param");
    const body = getValidated<RequestFGSuppliersDTO>(c, "json");
    const { sku, ...data } = await fgSupplierService.saveSuppliers(slug, body, actorOf(c));
    await logActivity(c, "UPDATE", `Updated suppliers of FG #${clean(slug)} (${clean(sku)}): ${data.suppliers.length} rows visible`);
    return sendSuccess(c, data, 200);
};

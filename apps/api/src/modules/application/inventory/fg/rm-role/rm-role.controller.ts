import type { Context } from "hono";
import { sendSuccess } from "../../../../../lib/api.response.js";
import { logActivity } from "../../../../../lib/activity-logger.js";
import { getValidated, hasPerm } from "../../../../../lib/validator.js";
import type { ItemActor } from "../../shared/item-access.shared.js";
import type { RequestUser } from "../../../../../types/index.js";
import * as rmRoleService from "./rm-role.service.js";
import type { ParamItemRoleDTO, RequestAddRMRoleDTO } from "./rm-role.schema.js";

const actorOf = (c: Context): ItemActor => ({
    email: (c.get("user") as RequestUser).email,
    can: (key) => hasPerm(c, key),
});

// S26: a SKU may hold control characters inside the value; the log keeps none.
const clean = (value: string): string => value.replace(/[\u0000-\u001f\u007f]/gu, "");

export const addRMRoleHandler = async (c: Context) => {
    const { slug } = getValidated<ParamItemRoleDTO>(c, "param");
    const body = getValidated<RequestAddRMRoleDTO>(c, "json");
    const data = await rmRoleService.addRMRole(slug, body, actorOf(c));
    await logActivity(c, "UPDATE", `Added RM role to item ${clean(data.sku)}`);
    return sendSuccess(c, data, 201);
};

export const removeRMRoleHandler = async (c: Context) => {
    const { slug } = getValidated<ParamItemRoleDTO>(c, "param");
    const data = await rmRoleService.removeRMRole(slug, actorOf(c));
    await logActivity(c, "DELETE", `Removed RM role from item ${clean(data.sku)}`);
    return sendSuccess(c, data, 200);
};

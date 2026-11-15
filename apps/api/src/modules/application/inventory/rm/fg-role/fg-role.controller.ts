import type { Context } from "hono";
import { sendSuccess } from "../../../../../lib/api.response.js";
import { logActivity } from "../../../../../lib/activity-logger.js";
import { getValidated, hasPerm } from "../../../../../lib/validator.js";
import type { ItemActor } from "../../shared/item-access.shared.js";
import type { RequestUser } from "../../../../../types/index.js";
import * as fgRoleService from "./fg-role.service.js";
import type { ParamItemRoleDTO, RequestAddFGRoleDTO } from "./fg-role.schema.js";

const actorOf = (c: Context): ItemActor => ({
    email: (c.get("user") as RequestUser).email,
    can: (key) => hasPerm(c, key),
});

// S26: a SKU may hold control characters inside the value; the log keeps none.
const clean = (value: string): string => value.replace(/[\u0000-\u001f\u007f]/gu, "");

export const addFGRoleHandler = async (c: Context) => {
    const { slug } = getValidated<ParamItemRoleDTO>(c, "param");
    const body = getValidated<RequestAddFGRoleDTO>(c, "json");
    const data = await fgRoleService.addFGRole(slug, body, actorOf(c));
    await logActivity(c, "UPDATE", `Added FG role to item ${clean(data.sku)}`);
    return sendSuccess(c, data, 201);
};

export const removeFGRoleHandler = async (c: Context) => {
    const { slug } = getValidated<ParamItemRoleDTO>(c, "param");
    const data = await fgRoleService.removeFGRole(slug, actorOf(c));
    await logActivity(c, "DELETE", `Removed FG role from item ${clean(data.sku)}`);
    return sendSuccess(c, data, 200);
};

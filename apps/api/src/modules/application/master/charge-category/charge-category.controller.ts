import type { Context } from "hono";
import { sendSuccess } from "../../../../lib/api.response.js";
import { getValidated } from "../../../../lib/validator.js";
import { logActivity } from "../../../../lib/activity-logger.js";
import * as chargeCategoryService from "./charge-category.service.js";
import type { ParamChargeCategoryDTO, QueryChargeCategoryDTO, RequestChargeCategoryDTO } from "./charge-category.schema.js";
import type { RequestUser } from "../../../../types/index.js";

export const listHandler = async (c: Context) => {
    const query = getValidated<QueryChargeCategoryDTO>(c, "query");
    return sendSuccess(c, await chargeCategoryService.list(query), 200);
};
export const detailHandler = async (c: Context) => {
    const { id } = getValidated<ParamChargeCategoryDTO>(c, "param");
    return sendSuccess(c, await chargeCategoryService.detail(id), 200);
};
export const createHandler = async (c: Context) => {
    const body = getValidated<RequestChargeCategoryDTO>(c, "json");
    const actorEmail = (c.get("user") as RequestUser).email;
    const data = await chargeCategoryService.create(body, actorEmail);
    await logActivity(c, "CREATE", `Jenis biaya PO: ${data.name}`);
    return sendSuccess(c, data, 201);
};
export const updateHandler = async (c: Context) => {
    const { id } = getValidated<ParamChargeCategoryDTO>(c, "param");
    const body = getValidated<Partial<RequestChargeCategoryDTO>>(c, "json");
    const actorEmail = (c.get("user") as RequestUser).email;
    const data = await chargeCategoryService.update(id, body, actorEmail);
    await logActivity(c, "UPDATE", `Jenis biaya PO #${id}: ${data.name}`);
    return sendSuccess(c, data, 200);
};
export const deleteHandler = async (c: Context) => {
    const { id } = getValidated<ParamChargeCategoryDTO>(c, "param");
    const actorEmail = (c.get("user") as RequestUser).email;
    const data = await chargeCategoryService.remove(id, actorEmail);
    await logActivity(c, "DELETE", `Jenis biaya PO #${id}`);
    return sendSuccess(c, data, 200);
};

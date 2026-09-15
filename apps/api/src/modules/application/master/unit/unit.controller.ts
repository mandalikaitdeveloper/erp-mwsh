import type { Context } from "hono";
import { sendSuccess } from "../../../../lib/api.response.js";
import { getValidated } from "../../../../lib/validator.js";
import { logActivity } from "../../../../lib/activity-logger.js";
import * as unitService from "./unit.service.js";
import type {
    RequestUnitBulkDeleteDTO,
    QueryUnitDTO,
    RequestUnitDTO,
    RequestUnitParamDTO,
} from "./unit.schema.js";
import type { RequestUser } from "../../../../types/index.js";

export const listUnitsHandler = async (c: Context) => {
    const query = getValidated<QueryUnitDTO>(c, "query");
    const data = await unitService.list(query);
    return sendSuccess(c, data, 200);
};

export const detailHandler = async (c: Context) => {
    const { id } = getValidated<RequestUnitParamDTO>(c, "param");
    return sendSuccess(c, await unitService.detail(id), 200);
};

export const createHandler = async (c: Context) => {
    const body = getValidated<RequestUnitDTO>(c, "json");
    const actorEmail = (c.get("user") as RequestUser).email;
    const data = await unitService.create(body, actorEmail);
    await logActivity(c, "CREATE", `Unit: ${data.name}`);
    return sendSuccess(c, data, 201);
};

export const updateHandler = async (c: Context) => {
    const { id } = getValidated<RequestUnitParamDTO>(c, "param");
    const body = getValidated<Partial<RequestUnitDTO>>(c, "json");
    const actorEmail = (c.get("user") as RequestUser).email;
    const data = await unitService.update(id, body, actorEmail);
    await logActivity(c, "UPDATE", `Unit #${id}: ${data.name}`);
    return sendSuccess(c, data, 200);
};

export const deleteHandler = async (c: Context) => {
    const { id } = getValidated<RequestUnitParamDTO>(c, "param");
    const actorEmail = (c.get("user") as RequestUser).email;
    const data = await unitService.remove(id, actorEmail);
    await logActivity(c, "DELETE", `Unit #${id}`);
    return sendSuccess(c, data, 200);
};

export const bulkDeleteHandler = async (c: Context) => {
    const { ids } = getValidated<RequestUnitBulkDeleteDTO>(c, "json");
    const actorEmail = (c.get("user") as RequestUser).email;
    const data = await unitService.bulkRemove(ids, actorEmail);
    await logActivity(c, "DELETE", `Units: ${ids.join(", ")}`);
    return sendSuccess(c, data, 200);
};

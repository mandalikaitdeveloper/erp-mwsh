import type { Context } from "hono";
import { sendSuccess } from "../../../../../lib/api.response.js";
import { logActivity } from "../../../../../lib/activity-logger.js";
import { getValidated } from "../../../../../lib/validator.js";
import type { RequestUser } from "../../../../../types/index.js";
import type {
    ParamRmForecastBufferDTO,
    QueryRmForecastBufferDTO,
    RequestRmForecastBufferDTO,
    RequestUpdateRmForecastBufferDTO,
} from "./buffer.schema.js";
import * as bufferService from "./buffer.service.js";

export const listHandler = async (c: Context) => {
    const query = getValidated<QueryRmForecastBufferDTO>(c, "query");
    return sendSuccess(c, await bufferService.list(query), 200);
};

export const activeHandler = async (c: Context) => sendSuccess(c, await bufferService.active(), 200);

export const createHandler = async (c: Context) => {
    const body = getValidated<RequestRmForecastBufferDTO>(c, "json");
    const actorEmail = (c.get("user") as RequestUser).email;
    const result = await bufferService.create(body, actorEmail);
    await logActivity(c, "CREATE", `Buffer forecast RM ${result.name} ${result.percentage}% dibuat${result.is_active ? " dan diaktifkan" : ""}`);
    return sendSuccess(c, result, 201);
};

export const updateHandler = async (c: Context) => {
    const { id } = getValidated<ParamRmForecastBufferDTO>(c, "param");
    const body = getValidated<RequestUpdateRmForecastBufferDTO>(c, "json");
    const actorEmail = (c.get("user") as RequestUser).email;
    const result = await bufferService.update(id, body, actorEmail);
    await logActivity(c, "UPDATE", `Buffer forecast RM ${result.name} ${result.percentage}% diubah, ${result.is_active ? "aktif" : "tidak aktif"}`);
    return sendSuccess(c, result, 200);
};

export const deleteHandler = async (c: Context) => {
    const { id } = getValidated<ParamRmForecastBufferDTO>(c, "param");
    const removed = await bufferService.remove(id);
    await logActivity(c, "DELETE", `Buffer forecast RM ${removed.name} dihapus`);
    return sendSuccess(c, removed, 200);
};

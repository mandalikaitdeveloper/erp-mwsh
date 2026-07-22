import type { Context } from "hono";
import { sendSuccess } from "../../../../../../lib/api.response.js";
import { getValidated } from "../../../../../../lib/validator.js";
import { logActivity } from "../../../../../../lib/activity-logger.js";
import * as channelService from "./channel.service.js";
import type { RequestChannelDTO, ResponseChannelDTO, QueryChannelDTO, ParamChannelDTO } from "./channel.schema.js";
import type { RequestUser } from "../../../../../../types/index.js";

export const listHandler = async (c: Context) => {
    const query = getValidated<QueryChannelDTO>(c, "query");
    return sendSuccess(c, await channelService.list(query), 200);
};

export const detailHandler = async (c: Context) => {
    const { id } = getValidated<ParamChannelDTO>(c, "param");
    return sendSuccess(c, await channelService.detail(id), 200);
};

export const createHandler = async (c: Context) => {
    const body = getValidated<RequestChannelDTO>(c, "json");
    const actorEmail = (c.get("user") as RequestUser).email;
    const data = await channelService.create(body, actorEmail);
    await logActivity(c, "CREATE", `Channel pengeluaran FG: ${data.code} — ${data.name}`);
    return sendSuccess(c, data, 201);
};

export const updateHandler = async (c: Context) => {
    const { id } = getValidated<ParamChannelDTO>(c, "param");
    const body = getValidated<Partial<RequestChannelDTO>>(c, "json");
    const actorEmail = (c.get("user") as RequestUser).email;
    const data = await channelService.update(id, body, actorEmail);
    await logActivity(c, "UPDATE", `Channel pengeluaran FG #${id}: ${data.name}`);
    return sendSuccess(c, data, 200);
};

export const deleteHandler = async (c: Context) => {
    const { id } = getValidated<ParamChannelDTO>(c, "param");
    const actorEmail = (c.get("user") as RequestUser).email;
    await channelService.deleteChannel(id);
    await logActivity(c, "DELETE", `Channel pengeluaran FG #${id}`);
    return sendSuccess(c, { deleted: true }, 200);
};

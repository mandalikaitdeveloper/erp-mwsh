import type { Context } from "hono";
import { sendSuccess } from "../../../../../lib/api.response.js";
import { getValidated } from "../../../../../lib/validator.js";
import { logActivity } from "../../../../../lib/activity-logger.js";
import * as channelService from "./channel.service.js";
import type {
    RequestIssuanceChannelDTO,
    QueryIssuanceChannelDTO,
    ParamIssuanceChannelDTO,
} from "./channel.schema.js";
import type { RequestUser } from "../../../../../types/index.js";

type ChannelContext = Context<{ Variables: { user: RequestUser } }>;

export const listHandler = async (c: ChannelContext) => {
    const query = getValidated<QueryIssuanceChannelDTO>(c, "query");
    return sendSuccess(c, await channelService.list(query), 200);
};

export const detailHandler = async (c: ChannelContext) => {
    const { id } = getValidated<ParamIssuanceChannelDTO>(c, "param");
    return sendSuccess(c, await channelService.detail(id), 200);
};

export const createHandler = async (c: ChannelContext) => {
    const body = getValidated<RequestIssuanceChannelDTO>(c, "json");
    const actorEmail = c.get("user").email;
    const data = await channelService.create(body, actorEmail);
    await logActivity(c, "CREATE", `Channel issuance: ${data.code} - ${data.name}`);
    return sendSuccess(c, data, 201);
};

export const updateHandler = async (c: ChannelContext) => {
    const { id } = getValidated<ParamIssuanceChannelDTO>(c, "param");
    const body = getValidated<Partial<RequestIssuanceChannelDTO>>(c, "json");
    const actorEmail = c.get("user").email;
    const data = await channelService.update(id, body, actorEmail);
    await logActivity(c, "UPDATE", `Channel issuance #${id}: ${data.name}`);
    return sendSuccess(c, data, 200);
};

export const deleteHandler = async (c: ChannelContext) => {
    const { id } = getValidated<ParamIssuanceChannelDTO>(c, "param");
    await channelService.deleteChannel(id);
    await logActivity(c, "DELETE", `Channel issuance #${id}`);
    return sendSuccess(c, { deleted: true }, 200);
};

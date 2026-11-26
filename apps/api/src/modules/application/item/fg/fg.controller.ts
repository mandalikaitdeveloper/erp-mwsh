import type { Context } from "hono";
import { logActivity } from "../../../../lib/activity-logger.js";
import { sendSuccess } from "../../../../lib/api.response.js";
import { getValidated } from "../../../../lib/validator.js";
import type { RequestUser } from "../../../../types/index.js";
import { describeItemCreate, describeItemUpdate } from "../shared/item-log.shared.js";
import * as itemService from "../shared/item.shared.js";
import type { ParamItemDTO, QueryItemDTO, RequestCreateFgItemDTO, RequestUpdateFgItemDTO } from "./fg.schema.js";

export const listFGItemsHandler = async (c: Context) => {
    const query = getValidated<QueryItemDTO>(c, "query");
    return sendSuccess(c, await itemService.listItems("FG", query), 200);
};

export const detailFGItemHandler = async (c: Context) => {
    const { id } = getValidated<ParamItemDTO>(c, "param");
    return sendSuccess(c, await itemService.getItem("FG", id), 200);
};

export const createFGItemHandler = async (c: Context) => {
    const data = getValidated<RequestCreateFgItemDTO>(c, "json");
    const actorEmail = (c.get("user") as RequestUser).email;
    const created = await itemService.createItem({ type: "FG", data }, actorEmail);
    await logActivity(c, "CREATE", describeItemCreate(created));
    return sendSuccess(c, created, 201);
};

export const updateFGItemHandler = async (c: Context) => {
    const { id } = getValidated<ParamItemDTO>(c, "param");
    const data = getValidated<RequestUpdateFgItemDTO>(c, "json");
    const actorEmail = (c.get("user") as RequestUser).email;
    // The read before the write gives the old values for the log. A wrong type or a deleted row is 404 here.
    const before = await itemService.getItem("FG", id);
    const updated = await itemService.updateItem({ type: "FG", id, data }, actorEmail);
    await logActivity(c, "UPDATE", describeItemUpdate(before, updated));
    return sendSuccess(c, updated, 200);
};

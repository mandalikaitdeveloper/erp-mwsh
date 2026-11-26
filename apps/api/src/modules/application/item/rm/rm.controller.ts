import type { Context } from "hono";
import { logActivity } from "../../../../lib/activity-logger.js";
import { sendSuccess } from "../../../../lib/api.response.js";
import { getValidated } from "../../../../lib/validator.js";
import type { RequestUser } from "../../../../types/index.js";
import { describeItemCreate, describeItemUpdate } from "../shared/item-log.shared.js";
import * as itemService from "../shared/item.shared.js";
import type { ParamItemDTO, QueryItemDTO, RequestCreateRmItemDTO, RequestUpdateRmItemDTO } from "./rm.schema.js";

export const listRMItemsHandler = async (c: Context) => {
    const query = getValidated<QueryItemDTO>(c, "query");
    return sendSuccess(c, await itemService.listItems("RM", query), 200);
};

export const detailRMItemHandler = async (c: Context) => {
    const { id } = getValidated<ParamItemDTO>(c, "param");
    return sendSuccess(c, await itemService.getItem("RM", id), 200);
};

export const createRMItemHandler = async (c: Context) => {
    const data = getValidated<RequestCreateRmItemDTO>(c, "json");
    const actorEmail = (c.get("user") as RequestUser).email;
    const created = await itemService.createItem({ type: "RM", data }, actorEmail);
    await logActivity(c, "CREATE", describeItemCreate(created));
    return sendSuccess(c, created, 201);
};

export const updateRMItemHandler = async (c: Context) => {
    const { id } = getValidated<ParamItemDTO>(c, "param");
    const data = getValidated<RequestUpdateRmItemDTO>(c, "json");
    const actorEmail = (c.get("user") as RequestUser).email;
    // The read before the write gives the old values for the log. A wrong type or a deleted row is 404 here.
    const before = await itemService.getItem("RM", id);
    const updated = await itemService.updateItem({ type: "RM", id, data }, actorEmail);
    await logActivity(c, "UPDATE", describeItemUpdate(before, updated));
    return sendSuccess(c, updated, 200);
};

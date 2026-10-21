import type { Context } from "hono";
import { sendSuccess } from "../../../../../lib/api.response.js";
import { logActivity } from "../../../../../lib/activity-logger.js";
import { getValidated } from "../../../../../lib/validator.js";
import type { RequestUser } from "../../../../../types/index.js";
import type {
    ParamRmAnchorGroupDTO,
    QueryRmAnchorGroupDTO,
    QueryRmAnchorGroupMaterialDTO,
    QueryRmAnchorGroupPreviewDTO,
    RequestRmAnchorGroupDTO,
} from "./anchor-group.schema.js";
import * as anchorGroupService from "./anchor-group.service.js";

export const listHandler = async (c: Context) => {
    const query = getValidated<QueryRmAnchorGroupDTO>(c, "query");
    return sendSuccess(c, await anchorGroupService.list(query), 200);
};

export const materialOptionsHandler = async (c: Context) => {
    const query = getValidated<QueryRmAnchorGroupMaterialDTO>(c, "query");
    return sendSuccess(c, await anchorGroupService.materialOptions(query), 200);
};

export const detailHandler = async (c: Context) => {
    const { id } = getValidated<ParamRmAnchorGroupDTO>(c, "param");
    return sendSuccess(c, await anchorGroupService.detail(id), 200);
};

export const previewHandler = async (c: Context) => {
    const { id } = getValidated<ParamRmAnchorGroupDTO>(c, "param");
    const query = getValidated<QueryRmAnchorGroupPreviewDTO>(c, "query");
    return sendSuccess(c, await anchorGroupService.preview(id, query), 200);
};

export const createHandler = async (c: Context) => {
    const body = getValidated<RequestRmAnchorGroupDTO>(c, "json");
    const actorEmail = (c.get("user") as RequestUser).email;
    const result = await anchorGroupService.create(body, actorEmail);
    await logActivity(c, "CREATE", `Grup anchor RM ${result.name} dibuat dengan ${result.items.length - 1} RM anggota`);
    return sendSuccess(c, result, 201);
};

export const updateHandler = async (c: Context) => {
    const { id } = getValidated<ParamRmAnchorGroupDTO>(c, "param");
    const body = getValidated<RequestRmAnchorGroupDTO>(c, "json");
    const actorEmail = (c.get("user") as RequestUser).email;
    const result = await anchorGroupService.update(id, body, actorEmail);
    await logActivity(c, "UPDATE", `Grup anchor RM ${result.name} diubah, ${result.items.length - 1} RM anggota`);
    return sendSuccess(c, result, 200);
};

export const deleteHandler = async (c: Context) => {
    const { id } = getValidated<ParamRmAnchorGroupDTO>(c, "param");
    const removed = await anchorGroupService.remove(id);
    await logActivity(c, "DELETE", `Grup anchor RM ${removed.name} dihapus`);
    return sendSuccess(c, removed, 200);
};

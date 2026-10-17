import type { Context } from "hono";
import type { ParamUserDTO } from "@erp/shared/user/user.schema";
import { sendSuccess } from "../../../../lib/api.response.js";
import { getValidated } from "../../../../lib/validator.js";
import { logActivity } from "../../../../lib/activity-logger.js";
import * as positionService from "./position.service.js";
import type { RequestUser } from "../../../../types/index.js";
import type {
    RequestPositionDTO,
    RequestPositionPermissionDTO,
    QueryPositionDTO,
    RequestPositionAssignDTO,
} from "./position.schema.js";

export async function listPositionsHandler(c: Context) {
    const query = getValidated<QueryPositionDTO>(c, "query");
    return sendSuccess(c, await positionService.listPositions(query));
}

export async function createPositionHandler(c: Context) {
    const body = getValidated<RequestPositionDTO>(c, "json");
    const result = await positionService.createPosition(body);
    await logActivity(c, "CREATE", `Position "${result.name}" dibuat`);
    return sendSuccess(c, result, 201);
}

export async function getPositionHandler(c: Context) {
    const { id } = c.req.param();
    return sendSuccess(c, await positionService.getPosition(String(id)));
}

export async function updatePositionHandler(c: Context) {
    const { id } = c.req.param();
    const body = getValidated<Partial<Omit<RequestPositionDTO, "permissions">>>(
        c,
        "json",
    );
    const result = await positionService.updatePosition(String(id), body);
    await logActivity(c, "UPDATE", `Position "${result.name}" diperbarui`);
    return sendSuccess(c, result);
}

export async function updatePositionPermissionsHandler(c: Context) {
    const { id } = c.req.param();
    const body = getValidated<RequestPositionPermissionDTO>(c, "json");
    const result = await positionService.updatePositionPermissions(
        String(id),
        body.permissions,
    );
    await logActivity(
        c,
        "UPDATE",
        `Permissions Position "${result.name}" diperbarui`,
    );
    return sendSuccess(c, result);
}

export async function softDeletePositionHandler(c: Context) {
    const { id } = c.req.param();
    const pos = await positionService.getPosition(String(id));
    await positionService.softDeletePosition(String(id));
    await logActivity(c, "DELETE", `Position "${pos.name}" dihapus (soft)`);
    return sendSuccess(c, { message: "Position berhasil dihapus" });
}

export async function hardDeletePositionHandler(c: Context) {
    const { id } = c.req.param();
    const deleted = await positionService.hardDeletePosition(String(id));
    await logActivity(c, "DELETE", `Position "${deleted.name}" dihapus permanen`);
    return sendSuccess(c, { message: "Position berhasil dihapus permanen" });
}

export async function assignPositionHandler(c: Context) {
    const { id } = getValidated<ParamUserDTO>(c, "param");
    const body = getValidated<RequestPositionAssignDTO>(c, "json");
    const result = await positionService.assignPositionToAccount(
        id,
        body.position_id,
        c.get("user") as RequestUser,
    );
    await logActivity(
        c,
        "UPDATE",
        `Account ${id} di-assign ke position ${body.position_id}`,
    );
    return sendSuccess(c, result);
}

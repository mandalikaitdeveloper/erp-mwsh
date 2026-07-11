import type { Context } from "hono";
import { sendSuccess } from "../../../../lib/api.response.js";
import { getAllPermissions } from "../../../../lib/permissions.js";

export async function listPermissionsHandler(c: Context) {
    return sendSuccess(c, getAllPermissions());
}

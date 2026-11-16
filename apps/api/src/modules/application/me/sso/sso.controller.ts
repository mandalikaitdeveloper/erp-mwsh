import type { Context } from "hono";
import { getConnInfo } from "hono/bun";
import { sendSuccess } from "../../../../lib/api.response.js";
import { TooManyRequestsError } from "../../../../lib/errors.js";
import { getValidated } from "../../../../lib/validator.js";
import type { RequestUser } from "../../../../types/index.js";
import * as ssoService from "./sso.service.js";
import type { RequestSsoAuthorizeDTO } from "./sso.schema.js";

const clientIp = (c: Context): string => {
    try {
        return getConnInfo(c).remote.address ?? "127.0.0.1";
    } catch {
        return "127.0.0.1";
    }
};

// No logActivity here: the service writes the BR8 rows itself, because a refusal throws before a controller could log.
export const authorizeHandler = async (c: Context) => {
    const user = c.get("user") as RequestUser;
    const body = getValidated<RequestSsoAuthorizeDTO>(c, "json");
    try {
        await ssoService.assertAuthorizeRateLimit(user.id);
    } catch (error) {
        if (error instanceof TooManyRequestsError) c.header("Retry-After", String(ssoService.AUTHORIZE_RATE_WINDOW_SEC));
        throw error;
    }
    const data = await ssoService.authorize({ id: user.id, ...(user.fid ? { fid: user.fid } : {}) }, body, clientIp(c));
    // The redirect target holds a one-time code: no cache.
    c.header("Cache-Control", "no-store");
    return sendSuccess(c, data, 200);
};

export const listAppsHandler = async (c: Context) => {
    const user = c.get("user") as RequestUser;
    return sendSuccess(c, await ssoService.listApps(user.id), 200);
};

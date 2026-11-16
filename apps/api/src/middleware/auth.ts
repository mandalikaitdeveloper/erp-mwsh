import type { MiddlewareHandler } from "hono";
import { decryptAccess } from "../lib/paseto.js";
import { UnauthorizedError } from "../lib/errors.js";
import type { RequestUser } from "../types/index.js";

export const authenticate: MiddlewareHandler<{
    Variables: { user: RequestUser };
}> = async (c, next) => {
    const authHeader = c.req.header("Authorization");
    if (!authHeader || !authHeader.startsWith("Bearer ")) {
        throw new UnauthorizedError("Bearer token required");
    }

    const token = authHeader.slice(7).trim();
    if (!token) throw new UnauthorizedError("Empty bearer token");

    try {
        const claims = await decryptAccess(token);
        c.set("user", {
            id: claims.sub,
            role: claims.role,
            perms: claims.perms,
            is_system: claims.is_system,
            email: claims.email,
            ...(claims.fid ? { fid: claims.fid } : {}),
        });
    } catch {
        throw new UnauthorizedError("Invalid or expired access token");
    }

    await next();
};

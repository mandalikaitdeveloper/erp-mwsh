import type { MiddlewareHandler } from "hono";
import prisma from "../config/prisma.js";
import { UnauthorizedError, ForbiddenError } from "../lib/errors.js";
import type { RequestUser } from "../types/index.js";

export const requireActive: MiddlewareHandler<{ Variables: { user: RequestUser } }> = async (
    c,
    next,
) => {
    const accountId = c.get("user").id;
    const account = await prisma.account.findUnique({
        where: { id: accountId },
        select: { status: true, deleted_at: true },
    });
    if (!account || account.deleted_at !== null) {
        throw new UnauthorizedError("Account not found");
    }
    if (account.status !== "ACTIVE") {
        throw new ForbiddenError("Account is not active");
    }
    await next();
};

import type { MiddlewareHandler } from "hono";
import prisma from "../../../../../config/prisma.js";
import { assertApprovalReleased } from "../../../forecast/internal/sign-off/recommendation-gate.shared.js";

/**
 * The 503 guard of every endpoint of this folder (BR20, A20, N9): 503 RECOMMENDATION_NOT_RELEASED until the backfill stores
 * `approval_released_at`. Each route file of the folder mounts it itself; the guard test reads the files and fails when one has no guard.
 */
export const requireApprovalReleased: MiddlewareHandler = async (_c, next) => {
    await assertApprovalReleased(prisma);
    await next();
};

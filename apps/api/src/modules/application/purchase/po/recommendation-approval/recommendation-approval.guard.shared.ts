import type { MiddlewareHandler } from "hono";
import { assertReleased } from "./recommendation-approval.service.js";

/**
 * The 503 guard of every endpoint of this folder (BR20, A20, N9): 503 RECOMMENDATION_NOT_RELEASED until the backfill stores
 * `approval_released_at`. Each route file of the folder mounts it itself; the guard test reads the files and fails when one has no guard.
 * The middleware holds no database client: the service runs the check with its own (A04, A05; A2-R1-F12).
 */
export const requireApprovalReleased: MiddlewareHandler = async (_c, next) => {
    await assertReleased();
    await next();
};

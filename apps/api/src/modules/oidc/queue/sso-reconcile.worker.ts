import { randomUUID } from "node:crypto";
import { Worker } from "bullmq";
import { bullConnection, QUEUES } from "../../../config/queue.js";
import { redisClient } from "../../../config/redis.js";
import { SsoReconcilePayloadSchema, type SsoReconcilePayload } from "../../../queues/sso-session.queue.js";
import { reconcileSsoSessions } from "./sso-session.service.js";

// BR6b: one run at a time. A run that cannot take the lock ends as skipped, and the lock is released in finally.
export const SSO_RECONCILE_LOCK_KEY = "sso:reconcile:lock";
const LOCK_TTL_SECONDS = 120;
const RELEASE_LOCK_SCRIPT = `if redis.call("get", KEYS[1]) == ARGV[1] then return redis.call("del", KEYS[1]) end return 0`;

export type SsoReconcileResult = { ended: number; redelivered: number; skipped: boolean };

export async function processSsoReconcileJob(job: { id?: string | undefined; data: unknown }): Promise<SsoReconcileResult> {
    // J06: parse the payload before any work.
    SsoReconcilePayloadSchema.parse(job.data);
    const token = `${job.id ?? "sso-reconcile"}:${randomUUID()}`;
    if ((await redisClient.set(SSO_RECONCILE_LOCK_KEY, token, "EX", LOCK_TTL_SECONDS, "NX")) !== "OK") {
        return { ended: 0, redelivered: 0, skipped: true };
    }
    try {
        return { ...(await reconcileSsoSessions()), skipped: false };
    } finally {
        await redisClient.eval(RELEASE_LOCK_SCRIPT, 1, SSO_RECONCILE_LOCK_KEY, token);
    }
}

export function createSsoReconcileWorker(): Worker<SsoReconcilePayload> {
    return new Worker<SsoReconcilePayload>(QUEUES.SSO_SESSION_RECONCILE, processSsoReconcileJob, {
        connection: bullConnection,
        concurrency: 1,
    });
}

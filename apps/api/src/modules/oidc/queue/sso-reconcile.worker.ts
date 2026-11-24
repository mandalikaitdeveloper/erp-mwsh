import { randomUUID } from "node:crypto";
import { Worker } from "bullmq";
import { bullConnection, QUEUES } from "../../../config/queue.js";
import { redisClient } from "../../../config/redis.js";
import { SsoReconcilePayloadSchema, type SsoReconcilePayload } from "../../../queues/sso-session.queue.js";
import { reconcileSsoSessions } from "./sso-session.service.js";

// BR6b: one run at a time. A run that cannot take the lock ends as skipped, and the lock is released in finally.
export const SSO_RECONCILE_LOCK_KEY = "sso:reconcile:lock";
export const SSO_RECONCILE_LOCK_TTL_SECONDS = 120;
// S1: a run longer than the TTL keeps its lock, because the run renews it at half the TTL (like the activity-log
// clean lock). The renewal is a compare-and-set on this run's token, so it can never extend another run's lock.
export const SSO_RECONCILE_LOCK_RENEW_MS = (SSO_RECONCILE_LOCK_TTL_SECONDS * 1_000) / 2;
const RELEASE_LOCK_SCRIPT = `if redis.call("get", KEYS[1]) == ARGV[1] then return redis.call("del", KEYS[1]) end return 0`;
const RENEW_LOCK_SCRIPT = `if redis.call("get", KEYS[1]) == ARGV[1] then return redis.call("pexpire", KEYS[1], ARGV[2]) end return 0`;

export async function renewSsoReconcileLock(token: string): Promise<boolean> {
    const result = await redisClient.eval(
        RENEW_LOCK_SCRIPT, 1, SSO_RECONCILE_LOCK_KEY, token, String(SSO_RECONCILE_LOCK_TTL_SECONDS * 1_000),
    );
    return result === 1;
}

export type SsoReconcileResult = { ended: number; redelivered: number; skipped: boolean };

export async function processSsoReconcileJob(job: { id?: string | undefined; data: unknown }): Promise<SsoReconcileResult> {
    // J06: parse the payload before any work.
    SsoReconcilePayloadSchema.parse(job.data);
    const token = `${job.id ?? "sso-reconcile"}:${randomUUID()}`;
    if ((await redisClient.set(SSO_RECONCILE_LOCK_KEY, token, "EX", SSO_RECONCILE_LOCK_TTL_SECONDS, "NX")) !== "OK") {
        return { ended: 0, redelivered: 0, skipped: true };
    }
    // A failed renewal is not fatal here: the run still holds the lock unless the TTL ran out, and the next run is
    // idempotent either way. The timer is cleared before the release, so it never fires on a released lock.
    const renew = setInterval(() => {
        void renewSsoReconcileLock(token).catch(() => {});
    }, SSO_RECONCILE_LOCK_RENEW_MS);
    try {
        return { ...(await reconcileSsoSessions()), skipped: false };
    } finally {
        clearInterval(renew);
        await redisClient.eval(RELEASE_LOCK_SCRIPT, 1, SSO_RECONCILE_LOCK_KEY, token);
    }
}

export function createSsoReconcileWorker(): Worker<SsoReconcilePayload> {
    return new Worker<SsoReconcilePayload>(QUEUES.SSO_SESSION_RECONCILE, processSsoReconcileJob, {
        connection: bullConnection,
        concurrency: 1,
    });
}

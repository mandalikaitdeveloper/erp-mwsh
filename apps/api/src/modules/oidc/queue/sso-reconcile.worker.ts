import { randomUUID } from "node:crypto";
import { Worker } from "bullmq";
import { bullConnection, QUEUES } from "../../../config/queue.js";
import { redisClient } from "../../../config/redis.js";
import { logger } from "../../../lib/logger.js";
import { SsoReconcilePayloadSchema, type SsoReconcilePayload } from "../../../queues/sso-session.queue.js";
import { reconcileSsoSessions } from "./sso-session.service.js";

// BR6b: one run at a time. A run that cannot take the lock ends as skipped, and the lock is released in finally.
export const SSO_RECONCILE_LOCK_KEY = "sso:reconcile:lock";
export const SSO_RECONCILE_LOCK_TTL_SECONDS = 120;
const RELEASE_LOCK_SCRIPT = `if redis.call("get", KEYS[1]) == ARGV[1] then return redis.call("del", KEYS[1]) end return 0`;
const RENEW_LOCK_SCRIPT = `if redis.call("get", KEYS[1]) == ARGV[1] then return redis.call("pexpire", KEYS[1], ARGV[2]) end return 0`;

/** S1: refresh this run's TTL, only while this run's token is still the value. False means the lock is not ours. */
export async function renewSsoReconcileLock(token: string): Promise<boolean> {
    const result = await redisClient.eval(
        RENEW_LOCK_SCRIPT, 1, SSO_RECONCILE_LOCK_KEY, token, String(SSO_RECONCILE_LOCK_TTL_SECONDS * 1_000),
    );
    return result === 1;
}

/** F2: delete the lock only while this run's token is the value, so a run never releases another run's lock. */
export async function releaseSsoReconcileLock(token: string): Promise<boolean> {
    return (await redisClient.eval(RELEASE_LOCK_SCRIPT, 1, SSO_RECONCILE_LOCK_KEY, token)) === 1;
}

export type SsoReconcileResult = { ended: number; redelivered: number; skipped: boolean };

export async function processSsoReconcileJob(job: { id?: string | undefined; data: unknown }): Promise<SsoReconcileResult> {
    // J06: parse the payload before any work.
    SsoReconcilePayloadSchema.parse(job.data);
    const token = `${job.id ?? "sso-reconcile"}:${randomUUID()}`;
    if ((await redisClient.set(SSO_RECONCILE_LOCK_KEY, token, "EX", SSO_RECONCILE_LOCK_TTL_SECONDS, "NX")) !== "OK") {
        // F3: a skipped run is visible in the worker log too.
        logger.info("SSO session reconcile skipped: another run holds the lock");
        return { ended: 0, redelivered: 0, skipped: true };
    }
    try {
        // S1, F2: the run renews before every batch. A renewal that fails or throws stops the pass before the next
        // batch, so a second run that took the expired lock never works beside this one for longer than one batch.
        const result = await reconcileSsoSessions({ keepLock: () => renewSsoReconcileLock(token) });
        // F3: one line per run with the counts (docs/modules/sso/flow.md: "ended n (worker log)").
        logger.info("SSO session reconcile ended", { ended: result.ended, redelivered: result.redelivered });
        return { ...result, skipped: false };
    } finally {
        await releaseSsoReconcileLock(token);
    }
}

export function createSsoReconcileWorker(): Worker<SsoReconcilePayload> {
    return new Worker<SsoReconcilePayload>(QUEUES.SSO_SESSION_RECONCILE, processSsoReconcileJob, {
        connection: bullConnection,
        concurrency: 1,
    });
}

import { randomUUID } from "node:crypto";
import { Worker } from "bullmq";
import { bullConnection, QUEUES } from "../../../config/queue.js";
import { redisClient } from "../../../config/redis.js";
import { SsoCleanupPayloadSchema, type SsoCleanupPayload } from "../../../queues/sso-session.queue.js";
import { cleanupSessions } from "./sso-session.service.js";

const CLEANUP_LOCK_KEY = "sso-session:cleanup:lock";
const CLEANUP_LOCK_TTL_SECONDS = 600;
const RELEASE_LOCK_SCRIPT = `if redis.call("get", KEYS[1]) == ARGV[1] then return redis.call("del", KEYS[1]) end return 0`;

export type SsoCleanupResult = { deleted: number; skipped: boolean };

export async function processSsoCleanupJob(job: { id?: string | undefined; data: unknown }): Promise<SsoCleanupResult> {
    SsoCleanupPayloadSchema.parse(job.data);
    const token = `${job.id ?? "sso-cleanup"}:${randomUUID()}`;
    if ((await redisClient.set(CLEANUP_LOCK_KEY, token, "EX", CLEANUP_LOCK_TTL_SECONDS, "NX")) !== "OK") {
        return { deleted: 0, skipped: true };
    }
    try {
        return { ...(await cleanupSessions()), skipped: false };
    } finally {
        await redisClient.eval(RELEASE_LOCK_SCRIPT, 1, CLEANUP_LOCK_KEY, token);
    }
}

export function createSsoCleanupWorker(): Worker<SsoCleanupPayload> {
    return new Worker<SsoCleanupPayload>(QUEUES.SSO_SESSION_CLEANUP, processSsoCleanupJob, {
        connection: bullConnection,
        concurrency: 1,
    });
}

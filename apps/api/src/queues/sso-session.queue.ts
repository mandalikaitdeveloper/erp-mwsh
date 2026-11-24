import { Queue } from "bullmq";
import { z } from "zod";
import { bullConnection, QUEUES } from "../config/queue.js";
import { logger } from "../lib/logger.js";

// Producers and payload schemas of the SSO session jobs (docs/modules/sso/flow.md → Jobs). `auth` and `user` call
// these producers; they import no sso service (A08). The worker parses every payload again (J06).
// BullMQ refuses ":" in a job id, so the ids use "-".

export const EndSsoSessionsPayloadSchema = z.discriminatedUnion("kind", [
    z.strictObject({ kind: z.literal("family"), fid: z.string().min(1).max(64) }),
    z.strictObject({ kind: z.literal("account"), subject: z.string().min(1).max(64), revokedAt: z.string().datetime() }),
]);
export type EndSsoSessionsPayload = z.infer<typeof EndSsoSessionsPayloadSchema>;
export type EndSsoSessionsTarget =
    | { kind: "family"; fid: string }
    | { kind: "account"; subject: string; revokedAt: Date };

export const BackchannelLogoutPayloadSchema = z.strictObject({ sid: z.string().min(1).max(64) });
export type BackchannelLogoutPayload = z.infer<typeof BackchannelLogoutPayloadSchema>;

// The repeatable cleanup job carries no data.
export const SsoCleanupPayloadSchema = z.strictObject({});
export type SsoCleanupPayload = z.infer<typeof SsoCleanupPayloadSchema>;

export const SSO_CLEANUP_JOB_ID = "sso-session-cleanup-cron";

// The repeatable reconciler job carries no data either (BR6b: the run finds its own work).
export const SsoReconcilePayloadSchema = z.strictObject({});
export type SsoReconcilePayload = z.infer<typeof SsoReconcilePayloadSchema>;

export const SSO_RECONCILE_JOB_ID = "sso-session-reconcile-cron";

let endQueue: Queue<EndSsoSessionsPayload> | undefined;
let logoutQueue: Queue<BackchannelLogoutPayload> | undefined;
let cleanupQueue: Queue<SsoCleanupPayload> | undefined;
let reconcileQueue: Queue<SsoReconcilePayload> | undefined;

// Lazy: importing app.ts must not open a BullMQ socket.
// A shared producer stays a singleton, except a handle that is closing or closed: a shutdown hook or a test teardown
// releases the socket, and a later caller needs a live one instead of a rejected command.
const isLive = <T>(queue: Queue<T> | undefined): queue is Queue<T> => queue !== undefined && queue.closing === undefined;

export function getSsoEndQueue(): Queue<EndSsoSessionsPayload> {
    if (!isLive(endQueue)) endQueue = new Queue<EndSsoSessionsPayload>(QUEUES.SSO_SESSION_END, { connection: bullConnection });
    return endQueue;
}

export function getSsoLogoutQueue(): Queue<BackchannelLogoutPayload> {
    if (!isLive(logoutQueue)) logoutQueue = new Queue<BackchannelLogoutPayload>(QUEUES.SSO_BACKCHANNEL_LOGOUT, { connection: bullConnection });
    return logoutQueue;
}

export function getSsoCleanupQueue(): Queue<SsoCleanupPayload> {
    if (!isLive(cleanupQueue)) cleanupQueue = new Queue<SsoCleanupPayload>(QUEUES.SSO_SESSION_CLEANUP, { connection: bullConnection });
    return cleanupQueue;
}

export function getSsoReconcileQueue(): Queue<SsoReconcilePayload> {
    if (!isLive(reconcileQueue)) reconcileQueue = new Queue<SsoReconcilePayload>(QUEUES.SSO_SESSION_RECONCILE, { connection: bullConnection });
    return reconcileQueue;
}

const RETENTION = { removeOnComplete: { age: 24 * 3600, count: 1000 }, removeOnFail: { age: 30 * 24 * 3600, count: 1000 } } as const;

/**
 * Ends the SSO sessions of a revoked ERP session (family) or of every ERP session of an account (BR13).
 * Call it after the database commit. It never throws: a logout or a suspend must not fail because Redis is down
 * (BR14). The satellite session then ends at its own expiry, and the error is logged.
 */
export async function enqueueEndSsoSessions(target: EndSsoSessionsTarget): Promise<void> {
    const [payload, jobId]: [EndSsoSessionsPayload, string] = target.kind === "family"
        ? [{ kind: "family", fid: target.fid }, `fid-${target.fid}`]
        : [
            { kind: "account", subject: target.subject, revokedAt: target.revokedAt.toISOString() },
            `account-${target.subject}-${target.revokedAt.getTime()}`,
        ];
    try {
        await getSsoEndQueue().add("end", payload, {
            jobId, attempts: 3, backoff: { type: "exponential", delay: 5_000 }, ...RETENTION,
        });
    } catch (error) {
        logger.error("SSO end-session job could not be queued", { error, target: payload });
    }
}

/** One delivery job per ended session. The sid is the job id, so a repeat queues nothing. Never throws. */
export async function enqueueBackchannelLogout(sid: string): Promise<void> {
    try {
        await getSsoLogoutQueue().add("deliver", { sid }, {
            jobId: `sid-${sid}`, attempts: 5, backoff: { type: "exponential", delay: 10_000 }, ...RETENTION,
        });
    } catch (error) {
        logger.error("SSO back-channel logout job could not be queued", { error, sid });
    }
}

/** Daily at 03:30 WIB. A fixed job id keeps one schedule across worker restarts (J09). */
export async function bootstrapSsoSessionCleanup(): Promise<void> {
    await getSsoCleanupQueue().add("cleanup", {}, {
        repeat: { pattern: "30 3 * * *", tz: "Asia/Jakarta" },
        jobId: SSO_CLEANUP_JOB_ID,
        attempts: 3,
        backoff: { type: "exponential", delay: 60_000 },
        removeOnComplete: { age: 7 * 24 * 3600, count: 30 },
        removeOnFail: { age: 30 * 24 * 3600, count: 100 },
    });
}

/**
 * Every minute (BR6b). No retry: the next run repeats the work, and the run itself is idempotent (J03).
 * A fixed job id keeps one schedule across worker restarts (J09). `tz` is set as J09 requires; a pattern
 * without an hour field ticks the same minute in every time zone.
 */
export async function bootstrapSsoSessionReconcile(): Promise<void> {
    await getSsoReconcileQueue().add("reconcile", {}, {
        repeat: { pattern: "* * * * *", tz: "Asia/Jakarta" },
        jobId: SSO_RECONCILE_JOB_ID,
        removeOnComplete: { age: 3600, count: 60 },
        removeOnFail: { age: 24 * 3600, count: 60 },
    });
}

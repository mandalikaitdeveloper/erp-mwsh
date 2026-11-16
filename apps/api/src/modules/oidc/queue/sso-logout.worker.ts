import { Worker } from "bullmq";
import { bullConnection, QUEUES } from "../../../config/queue.js";
import { BackchannelLogoutPayloadSchema, type BackchannelLogoutPayload } from "../../../queues/sso-session.queue.js";
import { deliverBackchannelLogout, DELIVERY_TIMEOUT_MS, type DeliveryResult } from "./sso-session.service.js";

type LogoutJob = { data: unknown; attemptsMade: number; opts: { attempts?: number } };

export async function processBackchannelLogoutJob(job: LogoutJob, options: { timeoutMs?: number } = {}): Promise<DeliveryResult> {
    // J06: parse the payload before any work.
    const { sid } = BackchannelLogoutPayloadSchema.parse(job.data);
    return deliverBackchannelLogout(sid, {
        attemptsMade: job.attemptsMade,
        maxAttempts: job.opts.attempts ?? 1,
        timeoutMs: options.timeoutMs ?? DELIVERY_TIMEOUT_MS,
    });
}

export function createSsoLogoutWorker(): Worker<BackchannelLogoutPayload> {
    return new Worker<BackchannelLogoutPayload>(QUEUES.SSO_BACKCHANNEL_LOGOUT, (job) => processBackchannelLogoutJob(job), {
        connection: bullConnection,
        // Each job waits on a satellite for at most 5 s per attempt.
        concurrency: 5,
    });
}

import { Worker, type Job } from "bullmq";
import { bullConnection, QUEUES } from "../../../config/queue.js";
import { EndSsoSessionsPayloadSchema, type EndSsoSessionsPayload } from "../../../queues/sso-session.queue.js";
import { endSessions } from "./sso-session.service.js";

type EndJob = Pick<Job<EndSsoSessionsPayload>, "data">;

export async function processEndSsoSessionsJob(job: { data: unknown } | EndJob): Promise<{ ended: number }> {
    // J06: parse the payload before any work.
    return endSessions(EndSsoSessionsPayloadSchema.parse(job.data));
}

export function createSsoEndWorker(): Worker<EndSsoSessionsPayload> {
    return new Worker<EndSsoSessionsPayload>(QUEUES.SSO_SESSION_END, processEndSsoSessionsJob, {
        connection: bullConnection,
        concurrency: 2,
    });
}

import { Queue } from "bullmq";
import { bullConnection, QUEUES } from "../config/queue.js";

export const ACTIVITY_LOG_QUEUE = QUEUES.ACTIVITY_LOG;
export const CLEAN_LOCK_KEY = "activity-log:clean:lock";

export type CleanJobData =
  | { mode: "olderThan"; days: number; actorEmail: string }
  | { mode: "all"; actorEmail: string }
  | Record<string, never>;

let _queue: Queue<CleanJobData> | undefined;

// Lazy: building the Queue opens a Redis connection, so defer it until a
// handler actually needs it (importing app.ts must NOT open a BullMQ socket).
export function getCleanupQueue(): Queue<CleanJobData> {
  if (!_queue) _queue = new Queue<CleanJobData>(ACTIVITY_LOG_QUEUE, { connection: bullConnection });
  return _queue;
}

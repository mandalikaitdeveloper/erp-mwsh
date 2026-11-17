import { Queue } from "bullmq";
import { bullConnection, QUEUES } from "../config/queue.js";
import { redisClient } from "../config/redis.js";

export const ACTIVITY_LOG_QUEUE = QUEUES.ACTIVITY_LOG;
export const CLEAN_LOCK_KEY = "activity-log:clean:lock";
export const CLEAN_LOCK_TTL_SECONDS = 600;

const RELEASE_LOCK_SCRIPT = `
  if redis.call("get", KEYS[1]) == ARGV[1] then
    return redis.call("del", KEYS[1])
  end
  return 0
`;
const REFRESH_LOCK_SCRIPT = `
  if redis.call("get", KEYS[1]) == ARGV[1] then
    return redis.call("pexpire", KEYS[1], ARGV[2])
  end
  return 0
`;

export type CleanJobData =
  | { mode: "olderThan"; days: number; actorEmail: string; actAsActorEmail?: string }
  | { mode: "all"; actorEmail: string; actAsActorEmail?: string }
  | Record<string, never>;

let _queue: Queue<CleanJobData> | undefined;

// Lazy: building the Queue opens a Redis connection, so defer it until a
// handler actually needs it (importing app.ts must NOT open a BullMQ socket).
export function getCleanupQueue(): Queue<CleanJobData> {
  if (!_queue) _queue = new Queue<CleanJobData>(ACTIVITY_LOG_QUEUE, { connection: bullConnection });
  return _queue;
}

export async function acquireCleanLock(token: string): Promise<boolean> {
  const result = await redisClient.set(
    CLEAN_LOCK_KEY,
    token,
    "EX",
    CLEAN_LOCK_TTL_SECONDS,
    "NX",
  );
  return result === "OK";
}

export async function releaseCleanLock(token: string): Promise<void> {
  await redisClient.eval(RELEASE_LOCK_SCRIPT, 1, CLEAN_LOCK_KEY, token);
}

export async function refreshCleanLock(token: string): Promise<boolean> {
  const result = await redisClient.eval(
    REFRESH_LOCK_SCRIPT,
    1,
    CLEAN_LOCK_KEY,
    token,
    String(CLEAN_LOCK_TTL_SECONDS * 1000),
  );
  return result === 1;
}

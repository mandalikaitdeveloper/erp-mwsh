import { Queue } from "bullmq";
import { bullConnection, QUEUES } from "../config/queue.js";
import { redisClient } from "../config/redis.js";

// BR9, ADR 0012 rules 4 and 5: one queue for the sheet failure tables. Each job name maps to the
// service of the module that owns its table (J06), so no service of this file touches Prisma.
export const SHEET_FAILURE_CLEANUP_QUEUE = QUEUES.SHEET_FAILURE_CLEANUP;
export const SHEET_FAILURE_LOCK_TTL_SECONDS = 600;
/** 03:30 WIB, after the activity log retention run at 03:00 and the refresh token cleanup at 04:00. */
export const SHEET_FAILURE_CLEANUP_PATTERN = "30 3 * * *";
export const SHEET_FAILURE_CLEANUP_TZ = "Asia/Jakarta";

export const SHEET_FAILURE_JOB_NAMES = ["supplier"] as const;
/** S12b BR14: the FG and RM tables are legacy. Their stored repeatable jobs are removed at bootstrap. */
export const REMOVED_SHEET_FAILURE_JOB_NAMES = ["fg", "rm"] as const;
export type SheetFailureJobName = (typeof SHEET_FAILURE_JOB_NAMES)[number];

export const isSheetFailureJobName = (name: string): name is SheetFailureJobName =>
  (SHEET_FAILURE_JOB_NAMES as readonly string[]).includes(name);

/** One lock per table, so a run of one table never blocks the run of another. */
export const sheetFailureLockKey = (name: SheetFailureJobName): string => `sheet-failure-cleanup:${name}:lock`;
/** A fixed job id per table keeps one schedule across worker restarts (J09). */
export const sheetFailureCronJobId = (name: SheetFailureJobName): string => `sheet-failure-cleanup-cron-${name}`;

// Compare-and-delete and compare-and-pexpire, the pattern of `refreshCleanLock` (activity-log.queue.ts):
// a plain DEL or PEXPIRE after a TTL expiry would touch another run's lock.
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

/** Takes the table's lock with SET NX. A false answer means another run already holds it. */
export async function acquireSheetFailureLock(name: SheetFailureJobName, token: string): Promise<boolean> {
  const taken = await redisClient.set(
    sheetFailureLockKey(name),
    token,
    "EX",
    SHEET_FAILURE_LOCK_TTL_SECONDS,
    "NX",
  );
  return taken === "OK";
}

/** Extends the lease only when the token still owns the lock, so an owner that lost it learns the fact. */
export async function refreshSheetFailureLock(name: SheetFailureJobName, token: string): Promise<boolean> {
  const refreshed = await redisClient.eval(
    REFRESH_LOCK_SCRIPT,
    1,
    sheetFailureLockKey(name),
    token,
    String(SHEET_FAILURE_LOCK_TTL_SECONDS * 1000),
  );
  return refreshed === 1;
}

/** Releases the lock only when the token still owns it. */
export async function releaseSheetFailureLock(name: SheetFailureJobName, token: string): Promise<void> {
  await redisClient.eval(RELEASE_LOCK_SCRIPT, 1, sheetFailureLockKey(name), token);
}

export type SheetFailureCleanupJobData = Record<string, never>;

let _queue: Queue<SheetFailureCleanupJobData> | undefined;

// Lazy: building the Queue opens a Redis connection, so a test that imports app.ts opens no BullMQ socket (J01).
export function getSheetFailureCleanupQueue(): Queue<SheetFailureCleanupJobData> {
  if (!_queue) _queue = new Queue<SheetFailureCleanupJobData>(SHEET_FAILURE_CLEANUP_QUEUE, { connection: bullConnection });
  return _queue;
}

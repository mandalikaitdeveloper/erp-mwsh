import { Queue } from "bullmq";
import { bullConnection, QUEUES } from "../config/queue.js";

// BR9, ADR 0011 rules 4 and 5: one queue for the three sheet failure tables. Each job name maps to the
// service of the module that owns its table (J06), so no service of this file touches Prisma.
export const SHEET_FAILURE_CLEANUP_QUEUE = QUEUES.SHEET_FAILURE_CLEANUP;
export const SHEET_FAILURE_LOCK_TTL_SECONDS = 600;
/** 03:30 WIB, after the activity log retention run at 03:00 and the refresh token cleanup at 04:00. */
export const SHEET_FAILURE_CLEANUP_PATTERN = "30 3 * * *";
export const SHEET_FAILURE_CLEANUP_TZ = "Asia/Jakarta";

export const SHEET_FAILURE_JOB_NAMES = ["fg", "rm", "supplier"] as const;
export type SheetFailureJobName = (typeof SHEET_FAILURE_JOB_NAMES)[number];

export const isSheetFailureJobName = (name: string): name is SheetFailureJobName =>
  (SHEET_FAILURE_JOB_NAMES as readonly string[]).includes(name);

/** One lock per table, so the fg run never blocks the rm or supplier run. */
export const sheetFailureLockKey = (name: SheetFailureJobName): string => `sheet-failure-cleanup:${name}:lock`;
/** A fixed job id per table keeps one schedule across worker restarts (J09). */
export const sheetFailureCronJobId = (name: SheetFailureJobName): string => `sheet-failure-cleanup-cron-${name}`;

export type SheetFailureCleanupJobData = Record<string, never>;

let _queue: Queue<SheetFailureCleanupJobData> | undefined;

// Lazy: building the Queue opens a Redis connection, so a test that imports app.ts opens no BullMQ socket (J01).
export function getSheetFailureCleanupQueue(): Queue<SheetFailureCleanupJobData> {
  if (!_queue) _queue = new Queue<SheetFailureCleanupJobData>(SHEET_FAILURE_CLEANUP_QUEUE, { connection: bullConnection });
  return _queue;
}

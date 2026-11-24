import { pruneFGSheetFailures } from "../modules/application/inventory/fg/sheet/sheet.service.js";
import { pruneRMSheetFailures } from "../modules/application/inventory/rm/sheet/sheet.service.js";
import { pruneSupplierSheetFailures } from "../modules/application/suppliers/sheet/sheet.service.js";
import { redisClient } from "../config/redis.js";
import {
  SHEET_FAILURE_CLEANUP_PATTERN,
  SHEET_FAILURE_CLEANUP_TZ,
  SHEET_FAILURE_JOB_NAMES,
  SHEET_FAILURE_LOCK_TTL_SECONDS,
  getSheetFailureCleanupQueue,
  isSheetFailureJobName,
  sheetFailureCronJobId,
  sheetFailureLockKey,
  type SheetFailureJobName,
} from "./sheet-failure-cleanup.queue.js";

/** One owner function per job name (J06). Only the owning module's service touches its table (A-rules). */
const OWNER_PRUNE: Record<SheetFailureJobName, () => Promise<{ deleted: number }>> = {
  fg: pruneFGSheetFailures,
  rm: pruneRMSheetFailures,
  supplier: pruneSupplierSheetFailures,
};

const RELEASE_LOCK_SCRIPT = `
  if redis.call("get", KEYS[1]) == ARGV[1] then
    return redis.call("del", KEYS[1])
  end
  return 0
`;

export type SheetFailureCleanupResult = { deleted: number; skipped: boolean };

export type SheetFailureCleanupJob = { id?: string | undefined; name: string };

/**
 * BR9: the daily delete of one table. The job name selects the table; an unknown name throws, so a stale job of a
 * removed entry deletes nothing (ADR 0011 rule 3). A lock per table (SET NX) keeps one run per table; another
 * holder makes this run skip.
 */
export async function sheetFailureCleanupProcessor(job: SheetFailureCleanupJob): Promise<SheetFailureCleanupResult> {
  if (!isSheetFailureJobName(job.name)) throw new Error(`Unknown sheet failure cleanup job: ${job.name}`);
  const key = sheetFailureLockKey(job.name);
  const token = job.id ?? `sheet-failure-cleanup-${job.name}`;
  const taken = await redisClient.set(key, token, "EX", SHEET_FAILURE_LOCK_TTL_SECONDS, "NX");
  if (taken !== "OK") return { deleted: 0, skipped: true };
  try {
    const { deleted } = await OWNER_PRUNE[job.name]();
    return { deleted, skipped: false };
  } finally {
    await redisClient.eval(RELEASE_LOCK_SCRIPT, 1, key, token);
  }
}

/**
 * J09: adds one repeatable entry per table at 03:30 Asia/Jakarta. The fixed job id per table keeps one schedule
 * across worker restarts, so a second bootstrap changes nothing.
 */
export async function bootstrapSheetFailureCleanup(): Promise<void> {
  const queue = getSheetFailureCleanupQueue();
  for (const name of SHEET_FAILURE_JOB_NAMES) {
    await queue.add(name, {}, {
      repeat: { pattern: SHEET_FAILURE_CLEANUP_PATTERN, tz: SHEET_FAILURE_CLEANUP_TZ },
      jobId: sheetFailureCronJobId(name),
      attempts: 3,
      backoff: { type: "exponential", delay: 60_000 },
      removeOnComplete: { age: 7 * 24 * 3600, count: 30 },
      removeOnFail: { age: 30 * 24 * 3600, count: 100 },
    });
  }
}

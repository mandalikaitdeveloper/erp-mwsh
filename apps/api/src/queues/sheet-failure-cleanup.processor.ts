import { pruneSupplierSheetFailures } from "../modules/application/suppliers/sheet/sheet.service.js";
import {
  SHEET_FAILURE_CLEANUP_PATTERN,
  SHEET_FAILURE_CLEANUP_TZ,
  SHEET_FAILURE_JOB_NAMES,
  acquireSheetFailureLock,
  getSheetFailureCleanupQueue,
  isSheetFailureJobName,
  REMOVED_SHEET_FAILURE_JOB_NAMES,
  refreshSheetFailureLock,
  releaseSheetFailureLock,
  sheetFailureCronJobId,
  type SheetFailureJobName,
} from "./sheet-failure-cleanup.queue.js";

/** One owner function per job name (J06). Only the owning module's service touches its table (A-rules). */
const OWNER_PRUNE: Record<SheetFailureJobName, (options: { keepLock: () => Promise<boolean> }) => Promise<{ deleted: number; batches: number; interrupted: boolean }>> = {
  supplier: pruneSupplierSheetFailures,
};

export type SheetFailureCleanupResult = { deleted: number; batches: number; interrupted: boolean; skipped: boolean };

export type SheetFailureCleanupJob = { id?: string | undefined; name: string };

/**
 * BR9: the daily delete of one table. The job name selects the table; an unknown name throws, so a stale job of a
 * removed entry deletes nothing (ADR 0012 rule 3). A lock per table (SET NX) keeps one run per table; another
 * holder makes this run skip. The lock is renewed before every batch (security review finding 2), so a run that
 * loses it stops with `interrupted: true` instead of deleting on.
 */
export async function sheetFailureCleanupProcessor(job: SheetFailureCleanupJob): Promise<SheetFailureCleanupResult> {
  if (!isSheetFailureJobName(job.name)) throw new Error(`Unknown sheet failure cleanup job: ${job.name}`);
  const name = job.name;
  const token = job.id ?? `sheet-failure-cleanup-${name}`;
  if (!(await acquireSheetFailureLock(name, token))) return { deleted: 0, batches: 0, interrupted: false, skipped: true };
  try {
    const result = await OWNER_PRUNE[name]({ keepLock: () => refreshSheetFailureLock(name, token) });
    return { ...result, skipped: false };
  } finally {
    await releaseSheetFailureLock(name, token);
  }
}

/**
 * J09: adds one repeatable entry per table at 03:30 Asia/Jakarta. The fixed job id per table keeps one schedule
 * across worker restarts, so a second bootstrap changes nothing. S12b BR14: first removes the stored fg and rm
 * entries; a name list alone does not remove a job that Redis already holds.
 */
export async function bootstrapSheetFailureCleanup(): Promise<void> {
  const queue = getSheetFailureCleanupQueue();
  const stored = await queue.getRepeatableJobs();
  for (const entry of stored) {
    if ((REMOVED_SHEET_FAILURE_JOB_NAMES as readonly string[]).includes(entry.name)) {
      await queue.removeRepeatableByKey(entry.key);
    }
  }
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

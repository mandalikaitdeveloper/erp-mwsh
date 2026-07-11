import type { Job } from "bullmq";
import { logActivityFor } from "../lib/activity-logger.js";
import {
  pruneActivityLogs,
  wipeAllActivityLogs,
} from "../modules/application/activity-log/activity-log.service.js";
import { getCleanupQueue, type CleanJobData } from "./activity-log.queue.js";

export const activityLogProcessor = async (
  job: Job<CleanJobData | Record<string, never>>,
): Promise<{ deleted: number } | void> => {
  if (job.name === "wipe") {
    await wipeAllActivityLogs();
    await logActivityFor(
      "system@system.local",
      "CLEAN",
      "Auto-wipe 6-bulanan: semua log aktivitas dihapus",
    );
    return;
  }

  const data = job.data as CleanJobData;
  const { deleted } = await pruneActivityLogs(
    data.mode === "olderThan" ? { mode: "olderThan", days: data.days } : { mode: "all" },
  );
  const scope = data.mode === "olderThan" ? `lebih tua dari ${data.days} hari` : "semua";
  await logActivityFor(data.actorEmail, "CLEAN", `Bersihkan ${deleted} log aktivitas (${scope})`);
  return { deleted };
};

export async function bootstrapActivityLogCleanup(): Promise<void> {
  const queue = getCleanupQueue();
  await queue.add(
    "wipe",
    {},
    {
      repeat: { pattern: "0 3 1 1,7 *", tz: "Asia/Jakarta" }, // 03:00 WIB, 1 Jan & 1 Jul
      jobId: "activity-log-cleanup-cron",
    },
  );
}

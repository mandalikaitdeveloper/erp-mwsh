import type { Job } from "bullmq";
import { auditIdentityFromJob, logActivityFor } from "../lib/activity-logger.js";
import {
  pruneActivityLogs,
  wipeAllActivityLogs,
} from "../modules/application/activity-log/activity-log.service.js";
import {
  getCleanupQueue,
  refreshCleanLock,
  releaseCleanLock,
  type CleanJobData,
} from "./activity-log.queue.js";
import { z } from "zod";

const CleanJobPayloadSchema = z.discriminatedUnion("mode", [
  z.object({ mode: z.literal("olderThan"), days: z.number().int().min(1), actorEmail: z.string().email(), actAsActorEmail: z.string().email().optional() }),
  z.object({ mode: z.literal("all"), actorEmail: z.string().email(), actAsActorEmail: z.string().email().optional() }),
]);

type ActivityLogJob = Pick<Job<CleanJobData | Record<string, never>>, "id" | "name" | "data">;

export const activityLogProcessor = async (
  job: ActivityLogJob,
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

  if (job.name !== "clean") throw new Error(`Unknown activity log job: ${job.name}`);
  const data = CleanJobPayloadSchema.parse(job.data);
  if (!job.id) throw new Error("Activity log clean job tidak memiliki ID");

  const lockToken = job.id;
  const renewInterval = setInterval(() => {
    void refreshCleanLock(lockToken).catch(() => {});
  }, (600 * 1000) / 2);

  try {
    const { deleted } = await pruneActivityLogs(
      data.mode === "olderThan" ? { mode: "olderThan", days: data.days } : { mode: "all" },
    );
    const scope = data.mode === "olderThan" ? `lebih tua dari ${data.days} hari` : "semua";
    await logActivityFor(auditIdentityFromJob(data), "CLEAN", `Bersihkan ${deleted} log aktivitas (${scope})`);
    return { deleted };
  } finally {
    clearInterval(renewInterval);
    await releaseCleanLock(lockToken);
  }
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

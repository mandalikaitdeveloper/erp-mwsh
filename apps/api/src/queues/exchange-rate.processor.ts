import { Queue } from "bullmq";
import type { Job } from "bullmq";
import { logger } from "../lib/logger.js";
import { refresh } from "../modules/application/master/exchange-rate/exchange-rate.service.js";
import prisma from "../config/prisma.js";
import { bullConnection, QUEUES } from "../config/queue.js";

export const exchangeRateProcessor = async (_job: Job): Promise<void> => {
  logger.info("Exchange rate refresh job started");
  await refresh();
  logger.info("Exchange rate refresh job completed");
};

export async function bootstrapExchangeRate(): Promise<void> {
  const queue = new Queue(QUEUES.FX_RATE, { connection: bullConnection });

  await queue.add(
    "refresh",
    {},
    {
      repeat: { pattern: "15 8 * * 1-5", tz: "Asia/Jakarta" },
      jobId: "fx-rate-refresh-cron",
    }
  );
  logger.info("Exchange rate cron registered: 08:15 WIB weekdays");

  const latest = await prisma.exchangeRateHistory.findFirst({
    where: { jpy_sell: { not: null } },
    orderBy: { fetched_at: "desc" },
  });
  if (!latest) {
    await queue.add("refresh-bootstrap", {});
    logger.info("Exchange rate bootstrap job enqueued (DB empty on cold start)");
  }
}

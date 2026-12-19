import { Queue } from "bullmq";
import { bullConnection } from "../config/queue.js";
import { env } from "../config/env.js";
import { logger } from "../lib/logger.js";

// S12b BR14, ADR 0031: the legacy FG and RM features, the transfer month carry, and the stock attachment purge are
// removed, and so are their queue names in `QUEUES`. Redis still holds their repeatable jobs. Dropping a name does
// not delete a stored job, so the worker bootstrap removes it here (the only place that names these queues).
const prefix = env.NODE_ENV === "test" ? "test-" : "";

export const LEGACY_QUEUE_NAMES = [
  `${prefix}fg-sheet-sync`,
  `${prefix}rm-sheet-sync`,
  `${prefix}stock-attachment-purge`,
  `${prefix}warehouse-transfer-carry`,
] as const;

/**
 * Removes every stored repeatable job of each removed queue. Answers how many it removed. Safe to run on each start.
 * An error on one queue is logged by queue name; the other queues still run (J01).
 */
export async function removeLegacyRepeatableJobs(): Promise<number> {
  let removed = 0;
  for (const name of LEGACY_QUEUE_NAMES) {
    const queue = new Queue(name, { connection: bullConnection });
    try {
      for (const entry of await queue.getRepeatableJobs()) {
        await queue.removeRepeatableByKey(entry.key);
        removed += 1;
      }
    } catch (error: unknown) {
      logger.error("Legacy repeatable job removal failed for a queue", {
        queue: name,
        error: error instanceof Error ? error.message : String(error),
      });
    } finally {
      await queue.close();
    }
  }
  return removed;
}

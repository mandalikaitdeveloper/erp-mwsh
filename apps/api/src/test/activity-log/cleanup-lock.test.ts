import { describe, test, expect, beforeEach } from "bun:test";
import { redisClient } from "../../config/redis.js";
import {
  CLEAN_LOCK_KEY,
  acquireCleanLock,
  refreshCleanLock,
  releaseCleanLock,
} from "../../queues/activity-log.queue.js";

describe("activity log cleanup lock", () => {
  beforeEach(async () => {
    await redisClient.del(CLEAN_LOCK_KEY);
  });

  test("owner can acquire and release its own lock", async () => {
    const token = "job-owner";

    expect(await acquireCleanLock(token)).toBe(true);
    expect(await redisClient.get(CLEAN_LOCK_KEY)).toBe(token);

    await releaseCleanLock(token);

    expect(await redisClient.get(CLEAN_LOCK_KEY)).toBeNull();
  });

  test("stale owner cannot release a newer owner's lock", async () => {
    const staleToken = "stale-job";
    const currentToken = "current-job";

    expect(await acquireCleanLock(staleToken)).toBe(true);
    await redisClient.del(CLEAN_LOCK_KEY);
    expect(await acquireCleanLock(currentToken)).toBe(true);

    await releaseCleanLock(staleToken);

    expect(await redisClient.get(CLEAN_LOCK_KEY)).toBe(currentToken);
  });

  test("only the owner can renew the lease", async () => {
    const token = "current-job";

    expect(await acquireCleanLock(token)).toBe(true);
    expect(await refreshCleanLock(token)).toBe(true);
    expect(await refreshCleanLock("stale-job")).toBe(false);
  });
});

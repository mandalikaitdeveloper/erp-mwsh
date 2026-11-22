import { afterEach, describe, expect, spyOn, test } from "bun:test";
import { redisClient } from "../../../config/redis.js";
import * as carryService from "../../../modules/application/warehouse/transfer/carry/carry.service.js";
import { TRANSFER_CARRY_LOCK_KEY, TRANSFER_CARRY_LOCK_TTL_SECONDS, renewTransferCarryLock } from "../../../modules/application/warehouse/transfer/carry/queue/carry.queue.js";
import { processTransferCarryJob } from "../../../modules/application/warehouse/transfer/carry/queue/carry.worker.js";

// J06: the processor parses the payload, calls one service function, and holds a Redis SET NX lock for the run.
const job = (data: unknown = {}) => ({ id: "carry-job-1", data }) as Parameters<typeof processTransferCarryJob>[0];

afterEach(async () => { await redisClient.del(TRANSFER_CARRY_LOCK_KEY); });

describe("processTransferCarryJob (N5, AC37)", () => {
  test("runs the carry once and releases the lock", async () => {
    const spy = spyOn(carryService, "runMonthCarry").mockResolvedValue({ rm: 2, fg: 1 });
    try {
      const result = await processTransferCarryJob(job());
      expect(result).toEqual({ rm: 2, fg: 1, skipped: false });
      expect(spy).toHaveBeenCalledTimes(1);
      expect(await redisClient.get(TRANSFER_CARRY_LOCK_KEY)).toBeNull();
    } finally { spy.mockRestore(); }
  });

  test("refuses invalid job data before any work and takes no lock", async () => {
    const spy = spyOn(carryService, "runMonthCarry").mockResolvedValue({ rm: 0, fg: 0 });
    try {
      for (const data of [{ month: "2027-03" }, null, "x", []]) {
        await expect(processTransferCarryJob(job(data))).rejects.toThrow();
      }
      expect(spy).not.toHaveBeenCalled();
      expect(await redisClient.get(TRANSFER_CARRY_LOCK_KEY)).toBeNull();
    } finally { spy.mockRestore(); }
  });

  test("skips the run while another run holds the lock, and leaves that lock alone", async () => {
    await redisClient.set(TRANSFER_CARRY_LOCK_KEY, "other-run", "EX", 60, "NX");
    const spy = spyOn(carryService, "runMonthCarry").mockResolvedValue({ rm: 0, fg: 0 });
    try {
      expect(await processTransferCarryJob(job())).toEqual({ rm: 0, fg: 0, skipped: true });
      expect(spy).not.toHaveBeenCalled();
      expect(await redisClient.get(TRANSFER_CARRY_LOCK_KEY)).toBe("other-run");
    } finally { spy.mockRestore(); }
  });

  test("a second job that starts while the first holds the lock is skipped (B4-F1)", async () => {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    let entered!: () => void;
    const inside = new Promise<void>((resolve) => { entered = resolve; });
    const spy = spyOn(carryService, "runMonthCarry").mockImplementation(async () => { entered(); await gate; return { rm: 1, fg: 0 }; });
    try {
      const first = processTransferCarryJob(job());
      await inside; // the first job holds the Redis lock and sits inside the carry
      const second = await processTransferCarryJob(job());
      expect(second).toEqual({ rm: 0, fg: 0, skipped: true });
      release();
      expect(await first).toEqual({ rm: 1, fg: 0, skipped: false });
      expect(spy).toHaveBeenCalledTimes(1);
    } finally { release(); spy.mockRestore(); }
  });

  test("releases the lock and rethrows when the carry fails, so BullMQ retries", async () => {
    const spy = spyOn(carryService, "runMonthCarry").mockRejectedValue(new Error("db down"));
    try {
      await expect(processTransferCarryJob(job())).rejects.toThrow("db down");
      expect(await redisClient.get(TRANSFER_CARRY_LOCK_KEY)).toBeNull();
    } finally { spy.mockRestore(); }
  });

  test("F7: the lock TTL is renewed after each chunk, so a long run keeps its lock", async () => {
    const ttls: number[] = [];
    const spy = spyOn(carryService, "runMonthCarry").mockImplementation(async (options) => {
      for (let chunk = 0; chunk < 3; chunk += 1) {
        await redisClient.expire(TRANSFER_CARRY_LOCK_KEY, 5); // the chunk took long: the TTL ran down
        await options?.afterChunk?.();
        ttls.push(await redisClient.ttl(TRANSFER_CARRY_LOCK_KEY));
      }
      return { rm: 3, fg: 0 };
    });
    try {
      expect(await processTransferCarryJob(job())).toEqual({ rm: 3, fg: 0, skipped: false });
      expect(ttls).toHaveLength(3);
      for (const ttl of ttls) expect(ttl).toBeGreaterThan(TRANSFER_CARRY_LOCK_TTL_SECONDS - 60);
    } finally { spy.mockRestore(); }
  });

  test("F7: a renewal by another token fails and leaves the lock and its TTL alone", async () => {
    await redisClient.set(TRANSFER_CARRY_LOCK_KEY, "owner-run", "EX", 30, "NX");

    expect(await renewTransferCarryLock("other-run")).toBe(false);
    expect(await redisClient.get(TRANSFER_CARRY_LOCK_KEY)).toBe("owner-run");
    expect(await redisClient.ttl(TRANSFER_CARRY_LOCK_KEY)).toBeLessThanOrEqual(30);
    expect(await renewTransferCarryLock("owner-run")).toBe(true);
    expect(await redisClient.ttl(TRANSFER_CARRY_LOCK_KEY)).toBeGreaterThan(30);
    await redisClient.del(TRANSFER_CARRY_LOCK_KEY);
    expect(await renewTransferCarryLock("owner-run")).toBe(false);
  });

  test("F7: a lost lock stops the run at the next chunk and releases nothing it does not own", async () => {
    let chunksAfterLoss = 0;
    const spy = spyOn(carryService, "runMonthCarry").mockImplementation(async (options) => {
      await options?.afterChunk?.(); // chunk 1: the lock is still ours
      await redisClient.set(TRANSFER_CARRY_LOCK_KEY, "next-run", "EX", 60); // the TTL ran out and the next run took the lock
      await options?.afterChunk?.(); // chunk 2: the renewal fails and throws
      chunksAfterLoss += 1;
      return { rm: 0, fg: 0 };
    });
    try {
      await expect(processTransferCarryJob(job())).rejects.toThrow();
      expect(chunksAfterLoss).toBe(0);
      expect(await redisClient.get(TRANSFER_CARRY_LOCK_KEY)).toBe("next-run");
    } finally { spy.mockRestore(); }
  });
});

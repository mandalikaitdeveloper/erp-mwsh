import { afterEach, describe, expect, spyOn, test } from "bun:test";
import { redisClient } from "../../../config/redis.js";
import * as carryService from "../../../modules/application/warehouse/transfer/carry/carry.service.js";
import { TRANSFER_CARRY_LOCK_KEY } from "../../../modules/application/warehouse/transfer/carry/queue/carry.queue.js";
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
});

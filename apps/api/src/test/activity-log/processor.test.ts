import { describe, test, expect, beforeEach } from "bun:test";
import prisma from "../../config/prisma.js";
import { activityLogProcessor } from "../../queues/activity-log.processor.js";
import type { CleanJobData } from "../../queues/activity-log.queue.js";

const DAY = 24 * 60 * 60 * 1000;
const EMAIL = "proc-actlog@test.local";

type FakeJob = { id?: string; name: string; data: CleanJobData | Record<string, never>; returnvalue?: unknown };
const fakeJob = (name: string, data: CleanJobData | Record<string, never>): FakeJob => ({ id: "processor-job", name, data });

async function seedOld() {
  await prisma.loggingActivity.deleteMany({ where: { email: EMAIL } });
  await prisma.loggingActivity.createMany({
    data: [
      { email: EMAIL, activity: "LOGIN",  description: "recent", created_at: new Date(Date.now() - 1 * DAY) },
      { email: EMAIL, activity: "DELETE", description: "old",    created_at: new Date(Date.now() - 40 * DAY) },
    ],
  });
}

describe("activityLogProcessor", () => {
  beforeEach(seedOld);

  test("clean/olderThan deletes old rows and writes one CLEAN audit log", async () => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const result = await activityLogProcessor(fakeJob("clean", { mode: "olderThan", days: 30, actorEmail: EMAIL }) as any);
    expect(result).toEqual({ deleted: 1 });
    const cleanLogs = await prisma.loggingActivity.findMany({ where: { email: EMAIL, activity: "CLEAN" } });
    expect(cleanLogs.length).toBe(1);
    expect(cleanLogs[0]?.description).toContain("Bersihkan 1");
  });

  test("wipe truncates everything and writes a system CLEAN log", async () => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    await activityLogProcessor(fakeJob("wipe", {}) as any);
    const all = await prisma.loggingActivity.findMany();
    expect(all.length).toBe(1); // only the system CLEAN breadcrumb written after truncate
    expect(all[0]?.email).toBe("system@system.local");
    expect(all[0]?.activity).toBe("CLEAN");
  });

  test("rejects malformed clean payload before deleting", async () => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    await expect(activityLogProcessor(fakeJob("clean", { mode: "invalid", actorEmail: EMAIL } as any) as any)).rejects.toThrow();
    expect(await prisma.loggingActivity.count({ where: { email: EMAIL } })).toBe(2);
  });
});

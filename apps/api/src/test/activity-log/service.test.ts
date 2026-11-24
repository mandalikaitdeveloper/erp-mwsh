import { describe, test, expect, beforeEach } from "bun:test";
import prisma from "../../config/prisma.js";
import { listActivityLogs, pruneActivityLogs } from "../../modules/application/activity-log/activity-log.service.js";

const DAY = 24 * 60 * 60 * 1000;
const EMAIL = "svc-actlog@test.local";

async function seed() {
  await prisma.loggingActivity.deleteMany();
  await prisma.loggingActivity.createMany({
    data: [
      { email: EMAIL, activity: "LOGIN",  description: "recent login",  created_at: new Date(Date.now() - 1 * DAY) },
      { email: EMAIL, activity: "UPDATE", description: "mid update",    created_at: new Date(Date.now() - 10 * DAY) },
      { email: EMAIL, activity: "DELETE", description: "old delete",    created_at: new Date(Date.now() - 40 * DAY) },
    ],
  });
}

/** `count` rows of one email, `ageDays` before now. */
async function seedAged(email: string, count: number, ageDays: number): Promise<void> {
  await prisma.loggingActivity.createMany({
    data: Array.from({ length: count }, (_unused, index) => ({
      email,
      activity: "LOGIN" as const,
      description: `aged ${index}`,
      created_at: new Date(Date.now() - ageDays * DAY),
    })),
  });
}

describe("listActivityLogs", () => {
  beforeEach(seed);

  test("filters by activity and returns newest first", async () => {
    const res = await listActivityLogs({ email: EMAIL, activity: "DELETE" });
    expect(res.items.every((i) => i.activity === "DELETE")).toBe(true);
    expect(res.items[0]?.description).toBe("old delete");
  });

  test("paginates with page/take and reports total", async () => {
    const res = await listActivityLogs({ email: EMAIL, page: 1, take: 2 });
    expect(res.items.length).toBe(2);
    expect(res.total).toBeGreaterThanOrEqual(3);
    expect(res.page).toBe(1);
    expect(res.take).toBe(2);
  });

  test("date_to is an exclusive next-day boundary", async () => {
    const boundaryEmail = "svc-actlog-boundary@test.local";
    await prisma.loggingActivity.deleteMany({ where: { email: boundaryEmail } });
    await prisma.loggingActivity.createMany({
      data: [
        { email: boundaryEmail, activity: "LOGIN", description: "selected day", created_at: new Date("2026-01-01T12:00:00.000Z") },
        { email: boundaryEmail, activity: "LOGIN", description: "next day boundary", created_at: new Date("2026-01-02T00:00:00.000Z") },
      ],
    });

    const result = await listActivityLogs({
      email: boundaryEmail,
      date_to: new Date("2026-01-02T00:00:00.000Z"),
    });

    expect(result.items.map((item) => item.description)).toEqual(["selected day"]);
    await prisma.loggingActivity.deleteMany({ where: { email: boundaryEmail } });
  });
});

describe("pruneActivityLogs", () => {
  beforeEach(seed);

  test("AC1: a row of 364 days stays and a row of 366 days is gone", async () => {
    const email = "svc-actlog-ac1@test.local";
    await prisma.loggingActivity.createMany({
      data: [
        { email, activity: "LOGIN", description: "inside the window", created_at: new Date(Date.now() - 364 * DAY) },
        { email, activity: "LOGIN", description: "outside the window", created_at: new Date(Date.now() - 366 * DAY) },
      ],
    });

    const result = await pruneActivityLogs({ days: 365 });

    expect(result.deleted).toBe(1);
    const left = await prisma.loggingActivity.findMany({ where: { email }, select: { description: true } });
    expect(left.map((row) => row.description)).toEqual(["inside the window"]);
  });

  test("AC2: 2 500 old rows are deleted in three batches of 1000 + 1000 + 500", async () => {
    await seedAged("svc-actlog-ac2@test.local", 2_500, 366);

    const result = await pruneActivityLogs({ days: 365 });

    expect(result).toEqual({ deleted: 2_500, batches: 3, interrupted: false });
    expect(await prisma.loggingActivity.count({ where: { created_at: { lt: new Date(Date.now() - 365 * DAY) } } })).toBe(0);
  });

  test("stops before its next batch when the lock is no longer ours", async () => {
    await seedAged("svc-actlog-gate@test.local", 1_500, 366);
    let calls = 0;

    const result = await pruneActivityLogs({
      days: 365,
      keepLock: () => {
        calls += 1;
        return calls <= 1;
      },
    });

    expect(result).toEqual({ deleted: 1_000, batches: 1, interrupted: true });
    // The second gate call refused, so the remaining 500 rows stay.
    expect(await prisma.loggingActivity.count({ where: { email: "svc-actlog-gate@test.local" } })).toBe(500);
  });

  test("a gate that throws stops the run instead of failing it", async () => {
    await seedAged("svc-actlog-throw@test.local", 10, 366);

    const result = await pruneActivityLogs({
      days: 365,
      keepLock: () => {
        throw new Error("renewal failed");
      },
    });

    expect(result).toEqual({ deleted: 0, batches: 0, interrupted: true });
    expect(await prisma.loggingActivity.count({ where: { email: "svc-actlog-throw@test.local" } })).toBe(10);
  });

  test("deletes nothing when no row is older than the window", async () => {
    const result = await pruneActivityLogs({ days: 365 });

    expect(result).toEqual({ deleted: 0, batches: 0, interrupted: false });
    expect(await prisma.loggingActivity.count()).toBe(3);
  });
});

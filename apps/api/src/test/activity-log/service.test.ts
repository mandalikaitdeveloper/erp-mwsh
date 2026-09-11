import { describe, test, expect, beforeEach } from "bun:test";
import prisma from "../../config/prisma.js";
import {
  listActivityLogs,
  pruneActivityLogs,
  wipeAllActivityLogs,
} from "../../modules/application/activity-log/activity-log.service.js";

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

  test("olderThan deletes only rows older than the cutoff", async () => {
    const { deleted } = await pruneActivityLogs({ mode: "olderThan", days: 30 });
    expect(deleted).toBe(1); // only the 40-day-old row
    const remaining = await prisma.loggingActivity.count({ where: { email: EMAIL } });
    expect(remaining).toBe(2);
  });

  test("all deletes everything and returns count", async () => {
    const before = await prisma.loggingActivity.count();
    const { deleted } = await pruneActivityLogs({ mode: "all" });
    expect(deleted).toBe(before);
    expect(await prisma.loggingActivity.count()).toBe(0);
  });
});

describe("wipeAllActivityLogs", () => {
  beforeEach(seed);

  test("truncates the table", async () => {
    await wipeAllActivityLogs();
    expect(await prisma.loggingActivity.count()).toBe(0);
  });
});

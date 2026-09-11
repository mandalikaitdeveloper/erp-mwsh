import { describe, test, expect, beforeAll, afterEach, mock } from "bun:test";

// Mock the queue module BEFORE importing app (controller imports it transitively).
const addMock = mock(async (_name: string, _data: unknown, opts: { jobId: string }) => ({ id: opts.jobId }));
const getJobMock = mock(async (id: string) =>
  id === "known-job"
    ? { id, getState: async () => "completed", returnvalue: { deleted: 7 } }
    : null,
);
mock.module("../../queues/activity-log.queue.js", () => ({
  ACTIVITY_LOG_QUEUE: "test-activity-log-cleanup",
  CLEAN_LOCK_KEY: "activity-log:clean:lock",
  acquireCleanLock: async (token: string) => {
    const { redisClient } = await import("../../config/redis.js");
    return (await redisClient.set("activity-log:clean:lock", token, "EX", 600, "NX")) === "OK";
  },
  releaseCleanLock: async (token: string) => {
    const { redisClient } = await import("../../config/redis.js");
    await redisClient.eval(
      'if redis.call("get", KEYS[1]) == ARGV[1] then return redis.call("del", KEYS[1]) else return 0 end',
      1,
      "activity-log:clean:lock",
      token,
    );
  },
  getCleanupQueue: () => ({ add: addMock, getJob: getJobMock }),
}));

const app = (await import("../../app.js")).default;
const { encryptAccess } = await import("../../lib/paseto.js");
const { getAllPermissions } = await import("../../lib/permissions.js");
const { redisClient } = await import("../../config/redis.js");
const { TEST_SUPERADMIN_ID, TEST_STAFF_ID } = await import("../setup.js");

const ALL_PERMS = getAllPermissions().map((p) => p.key);
let superToken: string;
let noPermToken: string;

beforeAll(async () => {
  superToken = await encryptAccess({ sub: TEST_SUPERADMIN_ID, role: "superadmin", perms: ALL_PERMS, is_system: true, email: "superadmin@test.local" });
  noPermToken = await encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms: [], is_system: false, email: "staff@test.local" });
});

afterEach(async () => {
  await redisClient.del("activity-log:clean:lock");
  addMock.mockClear();
});

const auth = (t: string) => ({ Authorization: `Bearer ${t}` });

describe("GET /api/app/activity-logs", () => {
  test("401 without token", async () => {
    expect((await app.request("/api/app/activity-logs")).status).toBe(401);
  });
  test("403 without activity_log:read", async () => {
    expect((await app.request("/api/app/activity-logs", { headers: auth(noPermToken) })).status).toBe(403);
  });
  test("200 returns paginated shape", async () => {
    const res = await app.request("/api/app/activity-logs", { headers: auth(superToken) });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { data: { items: unknown[]; total: number; page: number; take: number } };
    expect(Array.isArray(body.data.items)).toBe(true);
    expect(typeof body.data.total).toBe("number");
  });
  test("422 on take over 500", async () => {
    expect((await app.request("/api/app/activity-logs?take=999", { headers: auth(superToken) })).status).toBe(422);
  });
});

describe("POST /api/app/activity-logs/clean", () => {
  test("202 enqueues and returns jobId", async () => {
    const res = await app.request("/api/app/activity-logs/clean", {
      method: "POST",
      headers: { ...auth(superToken), "content-type": "application/json" },
      body: JSON.stringify({ mode: "olderThan", days: 30 }),
    });
    expect(res.status).toBe(202);
    const body = (await res.json()) as { data: { jobId: string } };
    expect(typeof body.data.jobId).toBe("string");
    expect(addMock).toHaveBeenCalledTimes(1);
    const audit = await (await import("../../config/prisma.js")).default.loggingActivity.findFirst({
      where: { email: "superadmin@test.local", activity: "CLEAN" },
      orderBy: { id: "desc" },
    });
    expect(audit?.description).toContain("Memulai pembersihan");
  });

  test("409 when a clean is already running (lock held)", async () => {
    await redisClient.set("activity-log:clean:lock", "1", "EX", 600, "NX");
    const res = await app.request("/api/app/activity-logs/clean", {
      method: "POST",
      headers: { ...auth(superToken), "content-type": "application/json" },
      body: JSON.stringify({ mode: "all" }),
    });
    expect(res.status).toBe(409);
  });

  test("422 on invalid mode", async () => {
    const res = await app.request("/api/app/activity-logs/clean", {
      method: "POST",
      headers: { ...auth(superToken), "content-type": "application/json" },
      body: JSON.stringify({ mode: "nope" }),
    });
    expect(res.status).toBe(422);
  });

  test("403 without activity_log:clean", async () => {
    const res = await app.request("/api/app/activity-logs/clean", {
      method: "POST",
      headers: { ...auth(noPermToken), "content-type": "application/json" },
      body: JSON.stringify({ mode: "all" }),
    });
    expect(res.status).toBe(403);
  });
});

describe("GET /api/app/activity-logs/clean/:jobId", () => {
  test("404 for unknown job", async () => {
    const res = await app.request("/api/app/activity-logs/clean/missing", { headers: auth(superToken) });
    expect(res.status).toBe(404);
  });
  test("200 returns status and deleted count for known job", async () => {
    const res = await app.request("/api/app/activity-logs/clean/known-job", { headers: auth(superToken) });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { data: { jobId: string; status: string; deleted?: number } };
    expect(body.data.status).toBe("completed");
    expect(body.data.deleted).toBe(7);
  });
});

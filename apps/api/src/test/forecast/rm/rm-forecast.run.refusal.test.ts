import { afterAll, afterEach, beforeAll, describe, expect, test } from "bun:test";
import app from "../../../app.js";
import prisma from "../../../config/prisma.js";
import { redisClient } from "../../../config/redis.js";
import { encryptAccess } from "../../../lib/paseto.js";
import { processForecastRmRunJob } from "../../../modules/application/forecast/rm/run/queue/run.worker.js";
import {
    GLOBAL_FORECAST_RM_RUN_JOB_ID,
    GLOBAL_FORECAST_RM_RUN_LOCK_KEY,
    getForecastRmRunQueue,
} from "../../../modules/application/forecast/rm/run/queue/run.queue.js";
import { TEST_STAFF_ID } from "../../setup.js";

// S3b-1 T13 (README gap "RM_ENGINE mode stops between S3b-1 and S3b-2", plan N6): the RM run does not plan items yet.
// The route answers 409 RM_ENGINE_NOT_ON_ITEMS before it takes a lock or enqueues a job. The worker refuses a job that
// reached the queue before the change, and writes no RM row. The engine moves to items in S3b-2 (BR22).
// AC16 (BR12): the anchor group route is removed, so its path answers 404.

const ACTOR = "forecast-rm-run-refusal@test.local";
const RUN_URL = "/api/app/forecast/rm/run";
const MESSAGE = "Mode RM Issuance untuk item belum tersedia.";

let runToken = "";
let readToken = "";
const json = (token: string) => ({ Authorization: `Bearer ${token}`, "content-type": "application/json" });
const body = JSON.stringify({ start_month: 1, start_year: 2027 });

beforeAll(async () => {
    const staff = (perms: string[]) => encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms, is_system: false, email: ACTOR });
    runToken = await staff(["forecast:rm:run"]);
    readToken = await staff(["forecast:rm:read", "forecast:rm:anchor-groups"]);
});
afterEach(async () => {
    await redisClient.del(GLOBAL_FORECAST_RM_RUN_LOCK_KEY);
    await prisma.loggingActivity.deleteMany({ where: { email: ACTOR } });
});
afterAll(async () => {
    await getForecastRmRunQueue().close();
});

describe("POST /api/app/forecast/rm/run (RM_ENGINE not on items)", () => {
    test("401 without a token", async () => {
        const res = await app.request(RUN_URL, { method: "POST", headers: { "content-type": "application/json" }, body });
        expect(res.status).toBe(401);
    });

    test("403 for a token without forecast:rm:run", async () => {
        const res = await app.request(RUN_URL, { method: "POST", headers: json(readToken), body });
        expect(res.status).toBe(403);
    });

    test("answers 409 RM_ENGINE_NOT_ON_ITEMS and enqueues nothing", async () => {
        const res = await app.request(RUN_URL, { method: "POST", headers: json(runToken), body });

        expect(res.status).toBe(409);
        expect(await res.json()).toMatchObject({ code: "RM_ENGINE_NOT_ON_ITEMS", message: MESSAGE });
        expect(await redisClient.get(GLOBAL_FORECAST_RM_RUN_LOCK_KEY)).toBeNull();
        expect(await getForecastRmRunQueue().getJob(GLOBAL_FORECAST_RM_RUN_JOB_ID)).toBeUndefined();
        expect(await prisma.loggingActivity.count({ where: { email: ACTOR } })).toBe(0);
    });

    test("answers the same 409 for a run of one item", async () => {
        const single = JSON.stringify({ item_id: "00000000-0000-4000-8000-000000000000", start_month: 1, start_year: 2027 });
        const res = await app.request(RUN_URL, { method: "POST", headers: json(runToken), body: single });

        expect(res.status).toBe(409);
        expect(await res.json()).toMatchObject({ code: "RM_ENGINE_NOT_ON_ITEMS" });
    });
});

describe("RM run worker refuses the old job", () => {
    test("throws without a write, releases the global lock, and logs nothing", async () => {
        await redisClient.set(GLOBAL_FORECAST_RM_RUN_LOCK_KEY, "token-1", "EX", 60);
        const rowsBefore = await prisma.rMForecast.count();
        const progress: unknown[] = [];

        await expect(processForecastRmRunJob({
            data: { request: { start_month: 1, start_year: 2027 }, actorEmail: ACTOR, lockToken: "token-1" },
            updateProgress: async (value: unknown) => { progress.push(value); },
        })).rejects.toMatchObject({ message: expect.stringContaining("RM_ENGINE_NOT_ON_ITEMS") });

        expect(await prisma.rMForecast.count()).toBe(rowsBefore);
        expect(progress).toEqual([]);
        expect(await redisClient.get(GLOBAL_FORECAST_RM_RUN_LOCK_KEY)).toBeNull();
        expect(await prisma.loggingActivity.count({ where: { email: ACTOR } })).toBe(0);
    });
});

describe("anchor group route is removed (AC16, BR12)", () => {
    const ANCHOR_URL = "/api/app/forecast/rm/anchor-groups";
    const UNKNOWN_ID = "00000000-0000-4000-8000-000000000000";

    test("the anchor group paths answer 404 for a token with forecast:rm:anchor-groups", async () => {
        const calls = [
            app.request(ANCHOR_URL, { method: "POST", headers: json(readToken), body: "{}" }),
            app.request(`${ANCHOR_URL}/${UNKNOWN_ID}`, { headers: json(readToken) }),
            app.request(`${ANCHOR_URL}/lookup/materials`, { headers: json(readToken) }),
            app.request(`${ANCHOR_URL}/${UNKNOWN_ID}`, { method: "DELETE", headers: json(readToken) }),
        ];

        expect((await Promise.all(calls)).map((res) => res.status)).toEqual([404, 404, 404, 404]);
    });

    // `GET /anchor-groups` now matches `GET /:item_id`. The param is not a GUID, so the item detail route answers 422.
    // It never runs an anchor group handler. The plan text of AC16 says 404; reported to the orchestrator.
    test("GET /api/app/forecast/rm/anchor-groups reaches the item detail route and fails its param check", async () => {
        const res = await app.request(ANCHOR_URL, { headers: json(readToken) });
        expect(res.status).toBe(422);
    });
});

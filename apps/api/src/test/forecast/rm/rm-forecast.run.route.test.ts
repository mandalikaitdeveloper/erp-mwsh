import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import app from "../../../app.js";
import prisma from "../../../config/prisma.js";
import { redisClient } from "../../../config/redis.js";
import { encryptAccess } from "../../../lib/paseto.js";
import {
    GLOBAL_FORECAST_RM_RUN_JOB_ID,
    GLOBAL_FORECAST_RM_RUN_LOCK_KEY,
    getForecastRmRunQueue,
} from "../../../modules/application/forecast/rm/run/queue/run.queue.js";
import { TEST_STAFF_ID } from "../../setup.js";
import { restoreForecastSetting, snapshotForecastSetting, type ForecastSettingSnapshot } from "./forecast-setting.snapshot.js";
import { itemPlanningFixture } from "./fixtures/item-planning.fixture.js";

// RM run route on items (S3b-2 T10, docs/modules/forecast/rm-items BR22, AC33, api.md → Run). The route checks the FG Forecast
// mode before the lock and the enqueue. The worker tests are in `rm-forecast.run.service.test.ts`.
// Replaces `rm-forecast.run.refusal.test.ts` (S3b-1 refusal 409 RM_ENGINE_NOT_ON_ITEMS, removed with the refusal). Its AC16 anchor
// route cases moved unchanged to `rm-forecast.routes.test.ts`.

const ACTOR = "forecast-rm-run-route@test.local";
const PREFIX = "RMRUNRT-";
const RUN_URL = "/api/app/forecast/rm/run";
const UNKNOWN_ID = "00000000-0000-4000-8000-000000000000";
const FG_ACTIVE_MESSAGE = "Run RM hanya untuk mode RM Issuance. Forecast FG sedang aktif.";
const fixture = itemPlanningFixture(PREFIX);

let runToken = "";
let readToken = "";
let settingBefore: ForecastSettingSnapshot | undefined;
const json = (token: string) => ({ Authorization: `Bearer ${token}`, "content-type": "application/json" });
const post = (token: string, payload: Record<string, unknown>) =>
    app.request(RUN_URL, { method: "POST", headers: json(token), body: JSON.stringify({ start_month: 1, start_year: 2027, ...payload }) });
const queuedJobCount = async (): Promise<number> => {
    const counts = await getForecastRmRunQueue().getJobCounts("waiting", "active", "delayed", "prioritized", "completed", "failed");
    return Object.values(counts).reduce((sum, count) => sum + count, 0);
};

beforeAll(async () => {
    settingBefore = await snapshotForecastSetting();
    const staff = (perms: string[]) => encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms, is_system: false, email: ACTOR });
    runToken = await staff(["forecast:rm:run"]);
    readToken = await staff(["forecast:rm:read"]);
});
beforeEach(async () => {
    await fixture.cleanup();
    await getForecastRmRunQueue().obliterate({ force: true });
    await redisClient.del(GLOBAL_FORECAST_RM_RUN_LOCK_KEY);
    await fixture.pinSetting({ fgForecastActive: false });
});
afterEach(async () => {
    await getForecastRmRunQueue().obliterate({ force: true });
    await redisClient.del(GLOBAL_FORECAST_RM_RUN_LOCK_KEY);
    await prisma.loggingActivity.deleteMany({ where: { email: ACTOR } });
    await fixture.cleanup();
});
afterAll(async () => {
    await fixture.restoreSetting();
    if (settingBefore !== undefined) await restoreForecastSetting(settingBefore);
    await getForecastRmRunQueue().close();
});

describe("POST /api/app/forecast/rm/run", () => {
    test("401 without a token", async () => {
        const res = await app.request(RUN_URL, { method: "POST", headers: { "content-type": "application/json" }, body: "{}" });
        expect(res.status).toBe(401);
    });

    test("403 for a token without forecast:rm:run", async () => {
        const res = await post(readToken, {});

        expect(res.status).toBe(403);
        expect(await queuedJobCount()).toBe(0);
    });

    test("422 for an item_id that is not a UUID", async () => {
        const res = await post(runToken, { item_id: "not-a-uuid" });

        expect(res.status).toBe(422);
        expect(await queuedJobCount()).toBe(0);
    });

    test("404 for an unknown item_id, and nothing is enqueued", async () => {
        const res = await post(runToken, { item_id: UNKNOWN_ID });

        expect(res.status).toBe(404);
        expect(await queuedJobCount()).toBe(0);
        expect(await prisma.loggingActivity.count({ where: { email: ACTOR } })).toBe(0);
    });

    test("404 for an item in Trash", async () => {
        const rm = await fixture.createRm({ sku: `${PREFIX}TRASH` });
        await prisma.item.update({ where: { id: rm.id }, data: { deleted_at: new Date() } });

        const res = await post(runToken, { item_id: rm.id });

        expect(res.status).toBe(404);
        expect(await queuedJobCount()).toBe(0);
    });

    test("404 for an FG item without Rencanakan Pembelian and for an Others item", async () => {
        const fg = await fixture.createFg({ sku: `${PREFIX}FGNO`, planPurchase: false });
        const others = await fixture.createRm({ sku: `${PREFIX}OTH` });
        await prisma.item.update({ where: { id: others.id }, data: { is_others: true } });

        const statuses = [(await post(runToken, { item_id: fg.id })).status, (await post(runToken, { item_id: others.id })).status];

        expect(statuses).toEqual([404, 404]);
        expect(await queuedJobCount()).toBe(0);
    });

    test("AC33: 409 RM_RUN_FG_FORECAST_ACTIVE with FG Forecast active, no lock and no job", async () => {
        await fixture.pinSetting({ fgForecastActive: true });
        const rm = await fixture.createRm({ sku: `${PREFIX}RM1` });

        const global = await post(runToken, {});
        const targeted = await post(runToken, { item_id: rm.id });

        for (const res of [global, targeted]) {
            expect(res.status).toBe(409);
            expect(await res.json()).toMatchObject({ code: "RM_RUN_FG_FORECAST_ACTIVE", message: FG_ACTIVE_MESSAGE });
        }
        expect(await redisClient.get(GLOBAL_FORECAST_RM_RUN_LOCK_KEY)).toBeNull();
        expect(await getForecastRmRunQueue().getJob(GLOBAL_FORECAST_RM_RUN_JOB_ID)).toBeUndefined();
        expect(await queuedJobCount()).toBe(0);
        expect(await prisma.loggingActivity.count({ where: { email: ACTOR } })).toBe(0);
    });

    test("202 with a job id for a global run, takes the global lock, and writes the activity log", async () => {
        const res = await post(runToken, {});

        expect(res.status).toBe(202);
        expect(await res.json()).toMatchObject({ data: { jobId: GLOBAL_FORECAST_RM_RUN_JOB_ID, state: "queued" } });
        expect(await redisClient.get(GLOBAL_FORECAST_RM_RUN_LOCK_KEY)).not.toBeNull();
        const job = await getForecastRmRunQueue().getJob(GLOBAL_FORECAST_RM_RUN_JOB_ID);
        expect(job?.data).toMatchObject({ actorEmail: ACTOR, request: { start_month: 1, start_year: 2027 } });
        expect(await prisma.loggingActivity.count({ where: { email: ACTOR } })).toBe(1);
    });

    test("409 for a second global run while the first run holds the lock", async () => {
        expect((await post(runToken, {})).status).toBe(202);

        const second = await post(runToken, {});

        expect(second.status).toBe(409);
        expect(await queuedJobCount()).toBe(1);
    });

    test("202 with a job id for an RM item and for an FG item with Rencanakan Pembelian, with no global lock", async () => {
        const rm = await fixture.createRm({ sku: `${PREFIX}RM2` });
        const fg = await fixture.createFg({ sku: `${PREFIX}FGYES`, planPurchase: true });

        const results = [await post(runToken, { item_id: rm.id }), await post(runToken, { item_id: fg.id })];

        for (const [index, res] of results.entries()) {
            expect(res.status).toBe(202);
            const { data } = await res.json() as { data: { jobId: string; state: string } };
            expect(data.state).toBe("queued");
            const job = await getForecastRmRunQueue().getJob(data.jobId);
            expect(job?.data).toMatchObject({ request: { item_id: index === 0 ? rm.id : fg.id } });
        }
        expect(await redisClient.get(GLOBAL_FORECAST_RM_RUN_LOCK_KEY)).toBeNull();
    });
});

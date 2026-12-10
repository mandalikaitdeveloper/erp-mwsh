import { afterAll, beforeEach, describe, expect, spyOn, test } from "bun:test";
import { Hono } from "hono";
import prisma from "../../config/prisma.js";
import {
    auditIdentityFromJob,
    auditIdentityOf,
    jobActorFields,
    logActivity,
    logActivityFor,
    logActivityForTransaction,
} from "../../lib/activity-logger.js";
import { validate } from "../../lib/validator.js";
import { activityLogProcessor } from "../../queues/activity-log.processor.js";
import { Queue } from "bullmq";
import { enqueueCleanHandler } from "../../modules/application/activity-log/activity-log.controller.js";
import { RequestActivityLogSchema } from "../../modules/application/activity-log/activity-log.schema.js";
import * as forecastService from "../../modules/application/forecast/forecast.service.js";
import forecastRoute from "../../modules/application/forecast/forecast.route.js";
import rmForecastRoute from "../../modules/application/forecast/rm/rm-forecast.route.js";
import { errorHandler } from "../../middleware/error.handler.js";
import { processForecastRunJob } from "../../modules/application/forecast/run/queue/run.worker.js";
import { getForecastRunQueue } from "../../modules/application/forecast/run/queue/run.queue.js";
import * as runService from "../../modules/application/forecast/run/run.service.js";
import type { RequestUser } from "../../types/index.js";
import { itemForecastFixture } from "../forecast/fixtures/item-forecast.fixture.js";
import * as rmForecastService from "../../modules/application/forecast/rm/rm-forecast.service.js";
import { processForecastRmRunJob } from "../../modules/application/forecast/rm/run/queue/run.worker.js";
import { getForecastRmRunQueue } from "../../modules/application/forecast/rm/run/queue/run.queue.js";
import * as rmRunService from "../../modules/application/forecast/rm/run/run.service.js";
import { itemPlanningFixture } from "../forecast/rm/fixtures/item-planning.fixture.js";

// BR12 (AC24): in act-as the log holds the real actor's email and starts with "[act-as <target>]".
const P = `aal-${Date.now()}`;
const ACTOR = `${P}-budi@test.local`;
const TARGET = `${P}-sari@test.local`;
const PREFIX = `[act-as ${TARGET}] `;
// The run request names an FG item by id; the enqueue path only copies it into the job payload.
const ITEM_ID = "44444444-4444-4444-8444-444444444444";

const targetUser: RequestUser = {
    id: "22222222-2222-4222-8222-222222222222", role: "staff", perms: [], is_system: false, email: TARGET,
    act: { id: "11111111-1111-4111-8111-111111111111", email: ACTOR, sid: "sid" },
};
const plainUser: RequestUser = { id: "33333333-3333-4333-8333-333333333333", role: "staff", perms: [], is_system: false, email: TARGET };

const rows = (email: string) => prisma.loggingActivity.findMany({ where: { email }, orderBy: { id: "asc" } });
// Async hooks that await the query: Bun does not run a Prisma query that a hook only returns (L050).
const clean = async () => {
    await prisma.loggingActivity.deleteMany({ where: { email: { startsWith: P } } });
};
beforeEach(clean);
afterAll(clean);

describe("audit identity", () => {
    test("auditIdentityOf names the actor and the target in act-as, the user otherwise", () => {
        expect(auditIdentityOf(targetUser)).toEqual({ email: ACTOR, actAsTargetEmail: TARGET });
        expect(auditIdentityOf(plainUser)).toEqual({ email: TARGET });
    });

    test("job payload fields round-trip to the same identity", () => {
        expect(jobActorFields(targetUser)).toEqual({ actorEmail: TARGET, actAsActorEmail: ACTOR });
        expect(jobActorFields(plainUser)).toEqual({ actorEmail: TARGET });
        expect(auditIdentityFromJob(jobActorFields(targetUser))).toEqual(auditIdentityOf(targetUser));
        expect(auditIdentityFromJob(jobActorFields(plainUser))).toEqual(auditIdentityOf(plainUser));
    });
});

describe("logging paths", () => {
    test("logActivity writes the actor's email and the prefix in act-as (AC24)", async () => {
        const app = new Hono<{ Variables: { user: RequestUser } }>();
        app.get("/x", async (c) => {
            c.set("user", targetUser);
            await logActivity(c, "UPDATE", "Ubah supplier S1");
            return c.json({ ok: true });
        });

        expect((await app.request("/x")).status).toBe(200);

        const [entry] = await rows(ACTOR);
        expect(entry?.description).toBe(`${PREFIX}Ubah supplier S1`);
        expect(await rows(TARGET)).toHaveLength(0);
    });

    test("logActivity without act-as is unchanged", async () => {
        const app = new Hono<{ Variables: { user: RequestUser } }>();
        app.get("/x", async (c) => {
            c.set("user", plainUser);
            await logActivity(c, "UPDATE", "Ubah supplier S1");
            return c.json({ ok: true });
        });
        await app.request("/x");
        expect((await rows(TARGET))[0]?.description).toBe("Ubah supplier S1");
    });

    test("a bare email stays valid for paths with no act-as session", async () => {
        await logActivityFor(TARGET, "LOGIN", "User logged in");
        expect((await rows(TARGET))[0]?.description).toBe("User logged in");
    });

    test("logActivityFor with an identity applies BR12; the prefix survives the 255 limit", async () => {
        await logActivityFor({ email: ACTOR, actAsTargetEmail: TARGET }, "DELETE", "x".repeat(400));

        const [entry] = await rows(ACTOR);
        expect(entry?.description.startsWith(PREFIX)).toBe(true);
        expect(entry?.description).toHaveLength(255);
        expect(entry?.description.endsWith("...")).toBe(true);
    });

    test("logActivityForTransaction with an identity applies BR12", async () => {
        await prisma.$transaction((tx) =>
            logActivityForTransaction(tx, { email: ACTOR, actAsTargetEmail: TARGET }, "UPDATE", "Reversed receipt"));

        expect((await rows(ACTOR))[0]?.description).toBe(`${PREFIX}Reversed receipt`);
    });
});

describe("queued paths", () => {
    test("FG forecast run worker logs with the real actor", async () => {
        const run = spyOn(forecastService, "run").mockResolvedValue({ processed_fg_count: 1, processed_record_count: 2 } as never);
        try {
            await processForecastRunJob({
                data: { request: { item_id: ITEM_ID, start_month: 1, start_year: 2026 }, actorEmail: TARGET, actAsActorEmail: ACTOR },
                updateProgress: async () => undefined,
            });
            expect(run.mock.calls[0]?.[1]).toBe(TARGET); // the business identity stays the target
        } finally {
            run.mockRestore();
        }

        const [entry] = await rows(ACTOR);
        expect(entry?.description.startsWith(`${PREFIX}Forecast Run:`)).toBe(true);
        expect(await rows(TARGET)).toHaveLength(0);
    });

    test("RM forecast run worker logs with the real actor", async () => {
        const run = spyOn(rmForecastService, "run").mockResolvedValue({ message: "ok", processed_rm_count: 1, processed_record_count: 2, skipped_rm_count: 0, skipped_items: [] });
        try {
            await processForecastRmRunJob({
                data: { request: { item_id: ITEM_ID, start_month: 1, start_year: 2026 }, actorEmail: TARGET, actAsActorEmail: ACTOR },
                updateProgress: async () => undefined,
            });
            expect(run.mock.calls[0]?.[1]).toBe(TARGET); // the business identity stays the target
        } finally {
            run.mockRestore();
        }

        const [entry] = await rows(ACTOR);
        expect(entry?.description.startsWith(`${PREFIX}Forecast RM Run:`)).toBe(true);
        expect(await rows(TARGET)).toHaveLength(0);
    });

    test("a run job without actAsActorEmail logs the actor email, no prefix", async () => {
        const run = spyOn(forecastService, "run").mockResolvedValue({ processed_fg_count: 1, processed_record_count: 2 } as never);
        try {
            await processForecastRunJob({
                data: { request: { item_id: ITEM_ID, start_month: 1, start_year: 2026 }, actorEmail: TARGET },
                updateProgress: async () => undefined,
            });
        } finally {
            run.mockRestore();
        }
        expect((await rows(TARGET))[0]?.description.startsWith("Forecast Run:")).toBe(true);
    });

    test("the clean job logs with the real actor", async () => {
        await activityLogProcessor({ id: `${P}-job`, name: "clean", data: { mode: "olderThan", days: 36500, actorEmail: TARGET, actAsActorEmail: ACTOR } });

        const [entry] = await rows(ACTOR);
        expect(entry?.activity).toBe("CLEAN");
        expect(entry?.description.startsWith(`${PREFIX}Bersihkan 0`)).toBe(true);
    });

    test("the clean job payload schema keeps working without actAsActorEmail", async () => {
        await activityLogProcessor({ id: `${P}-job2`, name: "clean", data: { mode: "olderThan", days: 36500, actorEmail: TARGET } });
        expect((await rows(TARGET))[0]?.description.startsWith("Bersihkan 0")).toBe(true);
    });
});

describe("enqueue paths put the real actor in the payload", () => {
    test("FG run enqueue", async () => {
        // The enqueue path checks that the FG item exists.
        const runFixture = itemForecastFixture({ prefix: `${P}-run-` });
        await runFixture.cleanup();
        const fgItem = await runFixture.createFgItem({ suffix: "1", withParam: false });
        const { jobId } = await runService.enqueue({ item_id: fgItem.id, start_month: 1, start_year: 2026 }, TARGET, ACTOR);
        const job = await getForecastRunQueue().getJob(jobId);
        try {
            expect(job?.data.actorEmail).toBe(TARGET);
            expect(job?.data.actAsActorEmail).toBe(ACTOR);
        } finally {
            await job?.remove();
            await runFixture.cleanup();
        }
    });

    test("RM run enqueue", async () => {
        // The enqueue path reads the FG Forecast mode and checks that the item is planned.
        const rmFixture = itemPlanningFixture(`${P}-rmrun-`);
        await rmFixture.cleanup();
        await rmFixture.pinSetting({ fgForecastActive: false });
        const rmItem = await rmFixture.createRm({ sku: `${P}-rmrun-RM` });
        let job: Awaited<ReturnType<ReturnType<typeof getForecastRmRunQueue>["getJob"]>>;
        try {
            const { jobId } = await rmRunService.enqueue({ item_id: rmItem.id, start_month: 1, start_year: 2026 }, TARGET, ACTOR);
            job = await getForecastRmRunQueue().getJob(jobId);
            expect(job?.data.actorEmail).toBe(TARGET);
            expect(job?.data.actAsActorEmail).toBe(ACTOR);
        } finally {
            await job?.remove();
            await rmFixture.restoreSetting();
            await rmFixture.cleanup();
        }
    });

    test("clean enqueue", async () => {
        // Spy on Queue.prototype like the activity-log route test, not on the queue instance, so the two spies match.
        const add = spyOn(Queue.prototype, "add").mockResolvedValue({} as never);
        const app = new Hono<{ Variables: { user: RequestUser } }>();
        app.post("/clean", async (c, next) => { c.set("user", targetUser); await next(); }, validate("json", RequestActivityLogSchema), enqueueCleanHandler);
        try {
            const res = await app.request("/clean", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ mode: "olderThan", days: 365 }) });
            expect(res.status).toBe(202);
            expect(add.mock.calls[0]?.[1]).toMatchObject({ actorEmail: TARGET, actAsActorEmail: ACTOR });
        } finally {
            add.mockRestore();
        }
        expect((await rows(ACTOR))[0]?.description.startsWith(PREFIX)).toBe(true);
    });
});

// F1 of the act-as security review: the reset paths log inside the service and in the controller.
// Both entries must name the real actor with the BR12 prefix; none may name the target.
describe("forecast reset paths (BR12)", () => {
    const FG_PREFIX = `${P}-fg-`;
    const fgFixture = itemForecastFixture({ prefix: FG_PREFIX });
    let fgItemId = "";
    // S3b-2 T11: the RM reset paths write item rows, so the RM cases use an RM item (BR12).
    const rmFixture = itemPlanningFixture(`${P}-rmreset-`);
    let rmItemId = "";
    const app = new Hono<{ Variables: { user: RequestUser } }>();
    app.onError(errorHandler);
    app.use("*", async (c, next) => { c.set("user", { ...targetUser, is_system: true }); await next(); });
    app.route("/fg", forecastRoute);
    app.route("/rm", rmForecastRoute);

    const cleanFixtures = async () => {
        await fgFixture.cleanup();
        await rmFixture.cleanup();
    };
    beforeEach(async () => {
        await cleanFixtures();
        fgItemId = (await fgFixture.createFgItem({ suffix: "1", withParam: false })).id;
        rmItemId = (await rmFixture.createRm({ sku: `${P}-rmreset-RM` })).id;
    });
    afterAll(cleanFixtures);

    const send = (method: string, path: string, body?: unknown) =>
        app.request(path, {
            method,
            headers: { "content-type": "application/json" },
            ...(body === undefined || body === null ? {} : { body: JSON.stringify(body) }),
        });
    const q = "month=1&year=2026";
    // "{item}" stands for the FG item id, which exists only after beforeEach.
    // Every row has a body slot (null for none): a missing fourth value would make Bun pass a `done` callback.
    const cases: Array<[string, string, string, unknown]> = [
        ["FG delete period", "DELETE", `/fg/period?${q}`, null],
        ["FG reset by FG", "DELETE", `/fg/reset/{item}?${q}`, null],
        ["FG bulk reset", "PATCH", "/fg/bulk-reset", { item_ids: ["{item}"], month: 1, year: 2026 }],
        ["FG others bulk reset", "PATCH", "/fg/others/bulk-reset", { item_ids: ["{item}"], month: 1, year: 2026 }],
        ["RM delete period", "DELETE", `/rm/period?${q}`, null],
        // S3b-2 T11 (N5): "RM reset by RM" and "RM bulk reset" take the RM item id; "{rmitem}" stands for it.
        ["RM reset by RM", "DELETE", `/rm/reset/{rmitem}?${q}`, null],
        ["RM bulk reset", "PATCH", "/rm/bulk-reset", { item_ids: ["{rmitem}"], month: 1, year: 2026 }],
    ];

    test.each(cases)("%s: every entry names the actor with the prefix, none names the target", async (_name, method, path, body) => {
        const fill = (text: string) => text.replaceAll("{item}", fgItemId).replaceAll("{rmitem}", rmItemId);
        const res = await send(method, fill(path), body === null ? null : JSON.parse(fill(JSON.stringify(body))));

        expect(res.status).toBe(200);
        const mine = await prisma.loggingActivity.findMany({ where: { email: { startsWith: P } } });
        expect(mine).toHaveLength(2); // the service entry and the controller entry
        expect(mine.every((row) => row.email === ACTOR && row.description.startsWith(PREFIX))).toBe(true);
        expect(await rows(TARGET)).toHaveLength(0);
    });
});

import { afterEach, beforeAll, beforeEach, describe, expect, spyOn, test } from "bun:test";
import app from "../../../app.js";
import prisma from "../../../config/prisma.js";
import { redisClient } from "../../../config/redis.js";
import { encryptAccess } from "../../../lib/paseto.js";
import { TEST_STAFF_ID, TEST_SUPERADMIN_ID } from "../../setup.js";
import { actAsTokenFor, cleanupActAsPair, createActAsPair, endActAs } from "../sign-off/sign-off.route-helpers.js";
import * as rmForecastService from "../../../modules/application/forecast/rm/rm-forecast.service.js";
import { itemPlanningFixture } from "./fixtures/item-planning.fixture.js";
import { cleanupLegacyRows, createLegacyRm, createLegacyWorkOrder } from "../../fixtures/legacy-rows.js";
import { cleanupLegacyUnits, markLegacyUnits } from "../../fixtures/recommendation-units.js";
import { useApprovalRelease } from "../../fixtures/recommendation-release.js";
import { lockUnits } from "../../../modules/application/forecast/internal/sign-off/recommendation-stage.shared.js";
import { holdLock, waitForLockWaiters } from "../../fixtures/race.js";
import { cleanupUnitFixtures, submitUnitsOf } from "../sign-off/sign-off.fixtures.js";

// Item Work Order routes (S3b-1 T11, docs/modules/forecast/rm-items api.md): AC17, AC24, AC25, AC17b, AB2, AB3.
// The success path of approve and the 409 cases of approve and correction need a DIAJUKAN unit; they belong to T12, which
// writes the item fingerprint. Here a DRAFT unit answers 422 (wo-signature BR25, BR29), which proves that the route, the key
// check, and the item lookup ran.
const BASE = "/api/app/forecast/rm";
const PREFIX = "RMWR-";
const EMAIL = "rm-work-order-routes@test.local";
const UNKNOWN_ID = "00000000-0000-4000-8000-000000000000";
const PERIOD = { month: 3, year: 2027 };
const fixture = itemPlanningFixture(PREFIX);

const tokens = { system: "", writer: "", reader: "", none: "", localApprove: "", importApprove: "", localCorrection: "", importCorrection: "" };
const sign = (perms: string[], isSystem = false) =>
    encryptAccess({ sub: isSystem ? TEST_SUPERADMIN_ID : TEST_STAFF_ID, role: isSystem ? "superadmin" : "staff", perms, is_system: isSystem, email: EMAIL });
const headers = (token: string) => ({ Authorization: `Bearer ${token}`, "content-type": "application/json" });
const call = (method: string, path: string, token?: string, body?: unknown) =>
    app.request(`${BASE}${path}`, { method, headers: token ? headers(token) : { "content-type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });

beforeAll(async () => {
    tokens.system = await sign([], true);
    tokens.writer = await sign(["forecast:rm:workorder-write"]);
    tokens.reader = await sign(["forecast:rm:read"]);
    tokens.none = await sign([]);
    tokens.localApprove = await sign(["purchase:po:local:candidate-approve"]);
    tokens.importApprove = await sign(["purchase:po:import:candidate-approve"]);
    tokens.localCorrection = await sign(["purchase:po:local:candidate-correction"]);
    tokens.importCorrection = await sign(["purchase:po:import:candidate-correction"]);
});

let itemId = "";
async function cleanup() {
    await prisma.loggingActivity.deleteMany({ where: { email: EMAIL } });
    await cleanupLegacyUnits();
    await fixture.cleanup();
}
beforeEach(async () => {
    await cleanup();
    // The old approve answers only an unfinished legacy unit (recommendation approval BR20, BR27): the FP Local unit of
    // PERIOD, which holds the Work Orders of this file, is a legacy unit.
    await markLegacyUnits([{ scope: "RM_GROUP", group: "FP_LOCAL", ...PERIOD }]);
    await fixture.pinSetting();
    const item = await fixture.createRm({ sku: `${PREFIX}R1` });
    itemId = item.id;
    // Bucket FP Local: the preferred supplier is LOCAL.
    await fixture.addSupplier(item.id, "1", { source: "LOCAL" });
});
afterEach(async () => {
    await cleanup();
    await fixture.restoreSetting();
});

const saveBody = (overrides: Record<string, unknown> = {}) => ({
    item_id: itemId, ...PERIOD, work_order_quantity: 40, expected_work_order_id: null, expected_version: 0, ...overrides,
});
const seedOrder = (status: "DRAFT" | "APPROVED" = "DRAFT") =>
    prisma.rMWorkOrder.create({ data: { item_id: itemId, item_type: "RM", ...PERIOD, quantity: 40, status, created_by: EMAIL, updated_by: EMAIL } });

describe("PUT /workorder (AC17, AC25, AB3)", () => {
    test("401 without a token, 403 without forecast:rm:workorder-write (AC25), 400 for an old RM slug as item_id", async () => {
        expect((await call("PUT", "/workorder", undefined, saveBody())).status).toBe(401);
        expect((await call("PUT", "/workorder", tokens.none, saveBody())).status).toBe(403);
        expect((await call("PUT", "/workorder", tokens.reader, saveBody())).status).toBe(403);
        expect((await call("PUT", "/workorder", tokens.writer, saveBody({ item_id: "rm-old-slug" }))).status).toBe(400);
        expect(await prisma.rMWorkOrder.count({ where: { item_id: itemId } })).toBe(0);
    });

    test("AC17: the first save creates the row; a second save changes it and keeps one row; the log names the SKU", async () => {
        const first = await call("PUT", "/workorder", tokens.writer, saveBody());
        expect(first.status).toBe(200);
        const created = ((await first.json()) as { data: { id: number; version: number } }).data;

        const second = await call("PUT", "/workorder", tokens.writer, saveBody({ work_order_quantity: 55, expected_work_order_id: created.id, expected_version: created.version }));

        expect(second.status).toBe(200);
        expect(await prisma.rMWorkOrder.count({ where: { item_id: itemId, month: PERIOD.month, year: PERIOD.year } })).toBe(1);
        expect(await prisma.rMWorkOrderChange.count({ where: { item_id: itemId, type: "QUANTITY_UPDATED" } })).toBe(1);
        const logs = await prisma.loggingActivity.findMany({ where: { email: EMAIL } });
        expect(logs).toHaveLength(2);
        expect(logs.every((log) => JSON.stringify(log).includes(`${PREFIX}R1`) && !JSON.stringify(log).includes(itemId))).toBe(true);
    });

    test("security F1: a failing SKU lookup after the commit keeps the 200 and the log falls back to the item id", async () => {
        const lookup = spyOn(rmForecastService, "skusOf").mockRejectedValue(new Error("pool exhausted"));
        try {
            const res = await call("PUT", "/workorder", tokens.writer, saveBody());

            expect(res.status).toBe(200);
            expect(await prisma.rMWorkOrder.count({ where: { item_id: itemId, month: PERIOD.month, year: PERIOD.year } })).toBe(1);
            const logs = await prisma.loggingActivity.findMany({ where: { email: EMAIL } });
            expect(logs).toHaveLength(1);
            expect(JSON.stringify(logs[0])).toContain(itemId);
        } finally {
            lookup.mockRestore();
        }
    });

    test("AB3: two parallel first saves answer one 200 and one 409, and leave one row", async () => {
        const responses = await Promise.all([
            call("PUT", "/workorder", tokens.writer, saveBody({ work_order_quantity: 10 })),
            call("PUT", "/workorder", tokens.writer, saveBody({ work_order_quantity: 20 })),
        ]);

        expect(responses.map((res) => res.status).sort()).toEqual([200, 409]);
        expect(await prisma.rMWorkOrder.count({ where: { item_id: itemId } })).toBe(1);
    });

    test("AB2: an unknown id and an FG item without the flag answer 404", async () => {
        const fg = await fixture.createFg({ sku: `${PREFIX}FG1` });

        expect((await call("PUT", "/workorder", tokens.writer, saveBody({ item_id: UNKNOWN_ID }))).status).toBe(404);
        expect((await call("PUT", "/workorder", tokens.writer, saveBody({ item_id: fg.id }))).status).toBe(404);
        expect(await prisma.rMWorkOrder.count({ where: { item_id: { in: [UNKNOWN_ID, fg.id] } } })).toBe(0);
    });
});

describe("DELETE /workorder/:item_id (AC24)", () => {
    const query = (order: { id: number; version: number }) => `?month=${PERIOD.month}&year=${PERIOD.year}&work_order_id=${order.id}&expected_version=${order.version}`;

    test("401 without a token and 403 without the key", async () => {
        const order = await seedOrder();
        expect((await call("DELETE", `/workorder/${itemId}${query(order)}`)).status).toBe(401);
        expect((await call("DELETE", `/workorder/${itemId}${query(order)}`, tokens.reader)).status).toBe(403);
        expect(await prisma.rMWorkOrder.count({ where: { item_id: itemId } })).toBe(1);
    });

    test("AC24: resets the Work Order of the item with item_id X; an unknown id returns 404", async () => {
        const order = await seedOrder();

        const reset = await call("DELETE", `/workorder/${itemId}${query(order)}`, tokens.writer);
        const unknown = await call("DELETE", `/workorder/${UNKNOWN_ID}${query(order)}`, tokens.writer);

        expect(reset.status).toBe(200);
        expect(unknown.status).toBe(404);
        expect(await prisma.rMWorkOrder.count({ where: { item_id: itemId } })).toBe(0);
        const logs = await prisma.loggingActivity.findMany({ where: { email: EMAIL } });
        expect(JSON.stringify(logs[0])).toContain(`${PREFIX}R1`);
    });
});

describe("POST /workorder/:item_id/approve (AC17b)", () => {
    useApprovalRelease();
    const approveBody = (order: { id: number; version: number }) => ({ ...PERIOD, work_order_id: order.id, expected_version: order.version });

    test("401 without a token; 403 without any candidate-approve key", async () => {
        const order = await seedOrder();
        expect((await call("POST", `/workorder/${itemId}/approve`, undefined, approveBody(order))).status).toBe(401);
        expect((await call("POST", `/workorder/${itemId}/approve`, tokens.none, approveBody(order))).status).toBe(403);
        expect((await call("POST", `/workorder/${itemId}/approve`, tokens.writer, approveBody(order))).status).toBe(403);
    });

    test("a user with only the import key gets 403 for an FP Local item; the Work Order stays DRAFT", async () => {
        const order = await seedOrder();

        const res = await call("POST", `/workorder/${itemId}/approve`, tokens.importApprove, approveBody(order));

        expect(res.status).toBe(403);
        expect(await prisma.rMWorkOrder.findUniqueOrThrow({ where: { id: order.id } })).toMatchObject({ status: "DRAFT", version: order.version });
    });

    test("the key of the item's bucket passes the key check; a DRAFT unit then answers 422 and writes nothing", async () => {
        const order = await seedOrder();

        const res = await call("POST", `/workorder/${itemId}/approve`, tokens.localApprove, approveBody(order));

        expect(res.status).toBe(422);
        expect(await res.json()).toMatchObject({ code: "RECOMMENDATION_NOT_SUBMITTED" });
        expect(await prisma.rMWorkOrder.findUniqueOrThrow({ where: { id: order.id } })).toMatchObject({ status: "DRAFT" });
        expect(await prisma.rMWorkOrderChange.count({ where: { item_id: itemId, type: "APPROVED" } })).toBe(0);
    });

    test("a Kertas Tester item (KA- prefix) still needs the key of its supplier bucket", async () => {
        const tester = await fixture.createRm({ sku: "RMWR-KA-0.6MM" });
        await fixture.addSupplier(tester.id, "KA", { source: "LOCAL" });
        const order = await prisma.rMWorkOrder.create({ data: { item_id: tester.id, item_type: "RM", ...PERIOD, quantity: 5, created_by: EMAIL, updated_by: EMAIL } });
        // "RMWR-KA-0.6MM" does not start with "KA-"; the group stays the supplier group. The key check is the same code path.
        expect((await call("POST", `/workorder/${tester.id}/approve`, tokens.importApprove, approveBody(order))).status).toBe(403);
        expect((await call("POST", `/workorder/${tester.id}/approve`, tokens.localApprove, approveBody(order))).status).toBe(422);
    });

    test("an unknown item answers 404; the Work Order of another item answers 404; a non-UUID id answers 422", async () => {
        const order = await seedOrder();
        const other = await fixture.createRm({ sku: `${PREFIX}R2` });
        await fixture.addSupplier(other.id, "2", { source: "LOCAL" });

        expect((await call("POST", `/workorder/${UNKNOWN_ID}/approve`, tokens.system, approveBody(order))).status).toBe(404);
        expect((await call("POST", `/workorder/${other.id}/approve`, tokens.system, approveBody(order))).status).toBe(404);
        expect((await call("POST", "/workorder/not-a-uuid/approve", tokens.system, approveBody(order))).status).toBe(422);
        expect((await call("POST", `/workorder/${itemId}/approve`, tokens.system, { ...approveBody(order), extra: 1 })).status).toBe(422);
    });

    test("forbidActAs: an act-as session answers 403 ACT_AS_BLOCKED and the Work Order stays DRAFT", async () => {
        const order = await seedOrder();
        const { actor, target } = await createActAsPair(["purchase:po:local:candidate-approve"]);
        try {
            const token = await actAsTokenFor(actor, target, ["purchase:po:local:candidate-approve"]);

            const res = await call("POST", `/workorder/${itemId}/approve`, token, approveBody(order));

            expect(res.status).toBe(403);
            expect(await res.json()).toMatchObject({ code: "ACT_AS_BLOCKED" });
            expect((await prisma.rMWorkOrder.findUniqueOrThrow({ where: { id: order.id } })).status).toBe("DRAFT");
        } finally {
            await endActAs(actor);
            await cleanupActAsPair();
            await redisClient.del(`act-as:session:${actor.accountId}`);
        }
    });

    test("an item of the same SKU as an old RM approves only its own row; the old RM Work Order never changes (BR3)", async () => {
        // Guards the old-row filter (`item_id IS NOT NULL`, kept until S12d).
        const old = await createLegacyRm("wo-old", { barcode: `${PREFIX}R1` });
        const oldOrder = await createLegacyWorkOrder(old.id, 9, PERIOD);
        try {
            const order = await seedOrder();
            const res = await call("POST", `/workorder/${itemId}/approve`, tokens.localApprove, { ...PERIOD, work_order_id: oldOrder.id, expected_version: oldOrder.version });

            expect(res.status).toBe(404);
            expect(order.status).toBe("DRAFT");
            expect(await prisma.rMWorkOrder.findUniqueOrThrow({ where: { id: oldOrder.id } })).toMatchObject({ status: "DRAFT", version: oldOrder.version });
        } finally {
            await cleanupLegacyRows();
        }
    });
});

describe("PUT and DELETE /workorder/:item_id/correction (AC17b)", () => {
    useApprovalRelease();
    const saveCorrection = { ...PERIOD, quantity: 12, reason: "Koreksi", expected_version: 0 };
    const deleteCorrection = { ...PERIOD, expected_version: 1 };

    test("401 without a token; 403 without any candidate-correction key", async () => {
        expect((await call("PUT", `/workorder/${itemId}/correction`, undefined, saveCorrection)).status).toBe(401);
        expect((await call("DELETE", `/workorder/${itemId}/correction`, undefined, deleteCorrection)).status).toBe(401);
        expect((await call("PUT", `/workorder/${itemId}/correction`, tokens.none, saveCorrection)).status).toBe(403);
        expect((await call("DELETE", `/workorder/${itemId}/correction`, tokens.writer, deleteCorrection)).status).toBe(403);
        // An approve key is not a correction key.
        expect((await call("PUT", `/workorder/${itemId}/correction`, tokens.localApprove, saveCorrection)).status).toBe(403);
    });

    test("the import correction key answers 403 for an FP Local item and writes nothing", async () => {
        expect((await call("PUT", `/workorder/${itemId}/correction`, tokens.importCorrection, saveCorrection)).status).toBe(403);
        expect((await call("DELETE", `/workorder/${itemId}/correction`, tokens.importCorrection, deleteCorrection)).status).toBe(403);
        expect(await prisma.rMRecommendationCorrection.count({ where: { item_id: itemId } })).toBe(0);
    });

    test("the key of the bucket passes; a DRAFT unit answers 422 and writes nothing (wo-signature BR29)", async () => {
        // T47: a legacy unit without a WO counts as finished (BR27) and answers 409, so the unit holds one open DRAFT WO.
        await seedOrder();
        const saved = await call("PUT", `/workorder/${itemId}/correction`, tokens.localCorrection, saveCorrection);
        const deleted = await call("DELETE", `/workorder/${itemId}/correction`, tokens.localCorrection, deleteCorrection);

        expect(saved.status).toBe(422);
        expect(await saved.json()).toMatchObject({ code: "RECOMMENDATION_NOT_SUBMITTED" });
        expect(deleted.status).toBe(422);
        expect(await prisma.rMRecommendationCorrection.count({ where: { item_id: itemId } })).toBe(0);
        expect(await prisma.rMWorkOrderChange.count({ where: { item_id: itemId } })).toBe(0);
    });

    test("an unknown item answers 404 and a body with unknown fields answers 422", async () => {
        expect((await call("PUT", `/workorder/${UNKNOWN_ID}/correction`, tokens.system, saveCorrection)).status).toBe(404);
        expect((await call("DELETE", `/workorder/${UNKNOWN_ID}/correction`, tokens.system, deleteCorrection)).status).toBe(404);
        expect((await call("PUT", `/workorder/${itemId}/correction`, tokens.system, { ...saveCorrection, extra: 1 })).status).toBe(422);
        expect((await call("DELETE", `/workorder/${itemId}/correction`, tokens.system, { ...deleteCorrection, expected_version: 0 })).status).toBe(422);
    });
});

// L1-R1-F2, N9: before `approval_released_at` is stored, the three old Forecast RM writes answer 503 RECOMMENDATION_NOT_RELEASED, after the
// permission check and before the unit classification, as the two T48 reads do. This describe holds no release fixture: the setting is null.
describe("N9: the Forecast RM approve and correction answer 503 before the release", () => {
    const NOT_RELEASED = { month: 6, year: 2027 };
    const answer = async (res: Response) => ({ status: res.status, ...((await res.json()) as { code?: string }) });
    const storedState = async (orderId: number) => ({
        order: await prisma.rMWorkOrder.findUniqueOrThrow({ where: { id: orderId }, select: { status: true, version: true, approved_by: true } }),
        corrections: await prisma.rMRecommendationCorrection.count({ where: { item_id: itemId } }),
        history: await prisma.rMWorkOrderChange.count({ where: { item_id: itemId } }),
    });

    test("approve, correction save, and correction delete answer 503 for the key of the bucket, and change no WO, correction, or history row", async () => {
        expect((await prisma.recommendationReleaseSetting.findUniqueOrThrow({ where: { id: 1 } })).approval_released_at).toBeNull();
        const order = await prisma.rMWorkOrder.create({ data: { item_id: itemId, item_type: "RM", ...NOT_RELEASED, quantity: 10, status: "DRAFT", created_by: EMAIL, updated_by: EMAIL } });
        // L1-R2-F6: a stored correction of version 1, so the DELETE would remove it if the guard let it through.
        await prisma.rMRecommendationCorrection.create({ data: { item_id: itemId, item_type: "RM", ...NOT_RELEASED, quantity: 5, reason: "lama", version: 1, created_by: EMAIL, updated_by: EMAIL } });
        const before = await storedState(order.id);
        const correctionsBefore = await prisma.rMRecommendationCorrection.findMany({ where: { item_id: itemId } });

        const approved = await answer(await call("POST", `/workorder/${itemId}/approve`, tokens.localApprove, { ...NOT_RELEASED, work_order_id: order.id, expected_version: order.version }));
        const saved = await answer(await call("PUT", `/workorder/${itemId}/correction`, tokens.localCorrection, { ...NOT_RELEASED, quantity: 12, reason: "Koreksi", expected_version: 0 }));
        const deleted = await answer(await call("DELETE", `/workorder/${itemId}/correction`, tokens.localCorrection, { ...NOT_RELEASED, expected_version: 1 }));

        for (const result of [approved, saved, deleted]) expect(result).toMatchObject({ status: 503, code: "RECOMMENDATION_NOT_RELEASED" });
        expect(await storedState(order.id)).toEqual(before);
        expect(await prisma.rMRecommendationCorrection.findMany({ where: { item_id: itemId } })).toEqual(correctionsBefore);
    });

    test("the permission check comes first: the key of another bucket answers 403, and 401 without a token", async () => {
        const order = await prisma.rMWorkOrder.create({ data: { item_id: itemId, item_type: "RM", ...NOT_RELEASED, quantity: 10, status: "DRAFT", created_by: EMAIL, updated_by: EMAIL } });

        expect((await call("POST", `/workorder/${itemId}/approve`, undefined, { ...NOT_RELEASED, work_order_id: order.id, expected_version: order.version })).status).toBe(401);
        expect((await call("POST", `/workorder/${itemId}/approve`, tokens.importApprove, { ...NOT_RELEASED, work_order_id: order.id, expected_version: order.version })).status).toBe(403);
        expect((await call("PUT", `/workorder/${itemId}/correction`, tokens.importCorrection, { ...NOT_RELEASED, quantity: 12, reason: "Koreksi", expected_version: 0 })).status).toBe(403);
        expect((await call("DELETE", `/workorder/${itemId}/correction`, tokens.importCorrection, { ...NOT_RELEASED, expected_version: 1 })).status).toBe(403);
    });
});

// T47 (recommendation approval be-legacy): the Forecast RM approve and correction answer only an unfinished legacy unit
// (README BR21, BR27; flow.md → Legacy closing). `PERIOD` is an unfinished legacy unit (the beforeEach marks it). The finished
// legacy unit and the new-flow unit use their own months, so each case holds the units that it needs.
describe("T47: the closure guard on the Forecast RM approve and correction", () => {
    useApprovalRelease();
    const FINISHED = { month: 5, year: 2027 };
    const NEW_FLOW = { month: 4, year: 2027 };
    const approveBody = (order: { id: number; version: number }, period: { month: number; year: number } = PERIOD) => ({ ...period, work_order_id: order.id, expected_version: order.version });
    const orderIn = (period: { month: number; year: number }, quantity: number, forItem = itemId) =>
        prisma.rMWorkOrder.create({ data: { item_id: forItem, item_type: "RM", ...period, quantity, status: "DRAFT", created_by: EMAIL, updated_by: EMAIL } });
    /** A legacy unit at DIAJUKAN whose only WO has quantity 0: every WO is placed, so the unit is finished (BR27). */
    const finishedOrder = async (forItem = itemId) => {
        const order = await orderIn(FINISHED, 0, forItem);
        await submitUnitsOf([order.id]);
        return order;
    };
    const fresh = (id: number) => prisma.rMWorkOrder.findUniqueOrThrow({ where: { id } });
    const approvedRows = (forItem: string) => prisma.rMWorkOrderChange.count({ where: { item_id: forItem, type: "APPROVED" } });
    const answer = async (res: Response) => ({ status: res.status, ...((await res.json()) as { code?: string; message?: string }) });
    afterEach(cleanupUnitFixtures);

    test("AC28: Given a new-flow unit, then the approve answers 409 RECOMMENDATION_FLOW_UNIT and the WO stays DRAFT", async () => {
        const order = await orderIn(NEW_FLOW, 10);

        const res = await call("POST", `/workorder/${itemId}/approve`, tokens.localApprove, approveBody(order, NEW_FLOW));

        expect(await answer(res)).toMatchObject({ status: 409, code: "RECOMMENDATION_FLOW_UNIT" });
        expect(await fresh(order.id)).toMatchObject({ status: "DRAFT", version: order.version });
        expect(await approvedRows(itemId)).toBe(0);
    });

    test("AC27c: Given a finished legacy unit at DIAJUKAN, then the approve answers 409 RECOMMENDATION_LEGACY_CLOSED and no APPROVED row", async () => {
        const order = await finishedOrder();

        const res = await call("POST", `/workorder/${itemId}/approve`, tokens.localApprove, approveBody(order, FINISHED));

        expect(await answer(res)).toMatchObject({ status: 409, code: "RECOMMENDATION_LEGACY_CLOSED" });
        expect(await fresh(order.id)).toMatchObject({ status: "DRAFT", version: order.version });
        expect(await approvedRows(itemId)).toBe(0);
    });

    test("Given an unfinished legacy unit at DIAJUKAN, then the approve works (200) and stores the APPROVED row", async () => {
        const order = await seedOrder();
        await submitUnitsOf([order.id]);

        const res = await call("POST", `/workorder/${itemId}/approve`, tokens.localApprove, approveBody(order));

        expect(res.status).toBe(200);
        expect((await fresh(order.id)).status).toBe("APPROVED");
        expect(await approvedRows(itemId)).toBe(1);
    });

    test("P4-R15-F1: a February request with a January WO id of the same item (finished legacy, new-flow) and an unknown id give the same 404; no row changes", async () => {
        const finished = await finishedOrder();
        const flow = await orderIn(NEW_FLOW, 10);
        const attempts = [
            call("POST", `/workorder/${itemId}/approve`, tokens.localApprove, { month: FINISHED.month + 1, year: FINISHED.year, work_order_id: finished.id, expected_version: finished.version }),
            call("POST", `/workorder/${itemId}/approve`, tokens.localApprove, { month: NEW_FLOW.month + 1, year: NEW_FLOW.year, work_order_id: flow.id, expected_version: flow.version }),
            call("POST", `/workorder/${itemId}/approve`, tokens.localApprove, { month: FINISHED.month + 1, year: FINISHED.year, work_order_id: 2_000_000_000, expected_version: 1 }),
        ];

        const answers = await Promise.all((await Promise.all(attempts)).map(answer));

        expect(answers.every((entry) => entry.status === 404 && entry.code === answers[2]!.code && entry.message === answers[2]!.message)).toBe(true);
        expect([(await fresh(finished.id)).status, (await fresh(flow.id)).status]).toEqual(["DRAFT", "DRAFT"]);
        expect(await approvedRows(itemId)).toBe(0);
    });

    test("P4-R24-F3: Given the group of the item moves between the WO read and the unit lock, then the approve answers 409 STALE_RM_WORK_ORDER, never RECOMMENDATION_LEGACY_CLOSED", async () => {
        const order = await finishedOrder();
        const sku = `${PREFIX}R1`;
        const finishedUnit = { scope: "RM_GROUP" as const, group: "FP_LOCAL" as const, ...FINISHED };
        const holder = await holdLock(async (tx) => {
            // The move takes the origin and the target unit, then changes the group (a TESTER SKU), uncommitted.
            await lockUnits(tx, [finishedUnit, { ...finishedUnit, group: "TESTER" }], "EXCLUSIVE");
            await tx.item.update({ where: { id: itemId }, data: { sku: "KA-RMWRMOVE" } });
        });
        try {
            const outcome = Promise.resolve(call("POST", `/workorder/${itemId}/approve`, tokens.localApprove, approveBody(order, FINISHED))).then(answer);
            await waitForLockWaiters(1);
            await holder.release();

            expect(await outcome).toMatchObject({ status: 409, code: "STALE_RM_WORK_ORDER" });
        } finally {
            await prisma.item.update({ where: { id: itemId }, data: { sku } });
        }
        expect(await fresh(order.id)).toMatchObject({ status: "DRAFT", version: order.version });
        expect(await approvedRows(itemId)).toBe(0);
    });

    test("L1-R1-F1: Given a DRAFT WO of a new-flow unit that becomes visible after the first read of the lock set, then the approve answers 409 STALE_RM_WORK_ORDER and approves nothing", async () => {
        // The creator of the WO holds the item row (the foreign key lock) and has not committed, so the first read of the WO by id
        // finds nothing and the request takes no unit lock. The request waits on the item lock, the creator commits, and the ownership
        // check then finds the WO. Without a refusal, the WO of the new-flow unit is approved with no unit lock and no stage check.
        let createdId = 0;
        const holder = await holdLock(async (tx) => {
            createdId = (await tx.rMWorkOrder.create({ data: { item_id: itemId, item_type: "RM", ...NEW_FLOW, quantity: 10, status: "DRAFT", created_by: EMAIL, updated_by: EMAIL } })).id;
        });
        let outcome!: Promise<{ status: number; code?: string }>;
        try {
            outcome = Promise.resolve(call("POST", `/workorder/${itemId}/approve`, tokens.localApprove, { ...NEW_FLOW, work_order_id: createdId, expected_version: 1 })).then(answer);
            await waitForLockWaiters(1);
        } finally {
            await holder.release();
        }

        expect(await outcome).toMatchObject({ status: 409, code: "STALE_RM_WORK_ORDER" });
        expect(await fresh(createdId)).toMatchObject({ status: "DRAFT", version: 1, approved_by: null });
        expect(await approvedRows(itemId)).toBe(0);
    });

    test("AC28: Given a new-flow unit, then correction save and delete answer 409 RECOMMENDATION_FLOW_UNIT (never 422) and write nothing", async () => {
        const saved = await call("PUT", `/workorder/${itemId}/correction`, tokens.localCorrection, { ...NEW_FLOW, quantity: 12, reason: "Koreksi", expected_version: 0 });
        const deleted = await call("DELETE", `/workorder/${itemId}/correction`, tokens.localCorrection, { ...NEW_FLOW, expected_version: 1 });

        expect(await answer(saved)).toMatchObject({ status: 409, code: "RECOMMENDATION_FLOW_UNIT" });
        expect(await answer(deleted)).toMatchObject({ status: 409, code: "RECOMMENDATION_FLOW_UNIT" });
        expect(await prisma.rMRecommendationCorrection.count({ where: { item_id: itemId } })).toBe(0);
        expect(await prisma.rMWorkOrderChange.count({ where: { item_id: itemId } })).toBe(0);
    });

    test("AC27c: Given a finished legacy unit at DIAJUKAN, then correction save and delete answer 409 RECOMMENDATION_LEGACY_CLOSED and the stored correction stays", async () => {
        await finishedOrder();
        await prisma.rMRecommendationCorrection.create({ data: { item_id: itemId, item_type: "RM", ...FINISHED, quantity: 5, reason: "lama", version: 1, created_by: EMAIL, updated_by: EMAIL } });

        const saved = await call("PUT", `/workorder/${itemId}/correction`, tokens.localCorrection, { ...FINISHED, quantity: 12, reason: "Koreksi", expected_version: 1 });
        const deleted = await call("DELETE", `/workorder/${itemId}/correction`, tokens.localCorrection, { ...FINISHED, expected_version: 1 });

        expect(await answer(saved)).toMatchObject({ status: 409, code: "RECOMMENDATION_LEGACY_CLOSED" });
        expect(await answer(deleted)).toMatchObject({ status: 409, code: "RECOMMENDATION_LEGACY_CLOSED" });
        expect(await prisma.rMRecommendationCorrection.findFirstOrThrow({ where: { item_id: itemId } })).toMatchObject({ version: 1, reason: "lama" });
        expect(await prisma.rMWorkOrderChange.count({ where: { item_id: itemId } })).toBe(0);
    });

    test("Given an unfinished legacy unit at DIAJUKAN, then correction save and delete work (200, the old path)", async () => {
        const order = await seedOrder();
        await submitUnitsOf([order.id]);

        const saved = await call("PUT", `/workorder/${itemId}/correction`, tokens.localCorrection, { ...PERIOD, quantity: 12, reason: "Koreksi", expected_version: 0 });
        const deleted = await call("DELETE", `/workorder/${itemId}/correction`, tokens.localCorrection, { ...PERIOD, expected_version: 1 });

        expect([saved.status, deleted.status]).toEqual([200, 200]);
    });

    test("D14: Given the unit lock held while the unit gets finished, then the correction waits and answers 409 RECOMMENDATION_LEGACY_CLOSED", async () => {
        const order = await seedOrder();
        await submitUnitsOf([order.id]);
        const holder = await holdLock((tx) => lockUnits(tx, [{ scope: "RM_GROUP", group: "FP_LOCAL", ...PERIOD }], "EXCLUSIVE"));

        const outcome = Promise.resolve(call("PUT", `/workorder/${itemId}/correction`, tokens.localCorrection, { ...PERIOD, quantity: 12, reason: "Koreksi", expected_version: 0 })).then(answer);
        await waitForLockWaiters(1);
        await prisma.rMWorkOrder.update({ where: { id: order.id }, data: { quantity: 0 } });
        await holder.release();

        expect(await outcome).toMatchObject({ status: 409, code: "RECOMMENDATION_LEGACY_CLOSED" });
        expect(await prisma.rMRecommendationCorrection.count({ where: { item_id: itemId } })).toBe(0);
    });
});

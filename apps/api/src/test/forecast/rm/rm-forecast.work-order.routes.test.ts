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

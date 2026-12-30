import { afterEach, beforeAll, beforeEach, describe, expect, spyOn, test } from "bun:test";
import app from "../../../app.js";
import prisma from "../../../config/prisma.js";
import { encryptAccess } from "../../../lib/paseto.js";
import { TEST_STAFF_ID, TEST_SUPERADMIN_ID } from "../../setup.js";
import * as rmForecastService from "../../../modules/application/forecast/rm/rm-forecast.service.js";
import { itemPlanningFixture } from "./fixtures/item-planning.fixture.js";
import { cleanupLegacyUnits, markLegacyUnits } from "../../fixtures/recommendation-units.js";

// Item Work Order routes (S3b-1 T11, docs/modules/forecast/rm-items api.md): AC17, AC24, AC25, AB3.
// The old approve and correction routes were removed (purchase-estimate BR14); `forecast/sign-off/legacy-endpoints-removed.routes.test.ts`
// proves their 404.
const BASE = "/api/app/forecast/rm";
const PREFIX = "RMWR-";
const EMAIL = "rm-work-order-routes@test.local";
const UNKNOWN_ID = "00000000-0000-4000-8000-000000000000";
const PERIOD = { month: 3, year: 2027 };
const fixture = itemPlanningFixture(PREFIX);

const tokens = { system: "", writer: "", reader: "", none: "" };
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
});

let itemId = "";
async function cleanup() {
    await prisma.loggingActivity.deleteMany({ where: { email: EMAIL } });
    await cleanupLegacyUnits();
    await fixture.cleanup();
}
beforeEach(async () => {
    await cleanup();
    // The FP Local unit of PERIOD, which holds the Work Orders of this file, is a legacy unit.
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

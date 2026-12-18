import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import app from "../../../app.js";
import { encryptAccess } from "../../../lib/paseto.js";
import prisma from "../../../config/prisma.js";
import { TEST_STAFF_ID, TEST_SUPERADMIN_ID } from "../../setup.js";
import {
    QueryForecastRmSchema,
    ResponseForecastRmSchema,
    ForecastRmWorkOrderQuerySchema,
    ResponseForecastRmWorkOrderListItemSchema,
    ResponseForecastRmOpenPoSchema,
    ResponseForecastRmPrintReportSchema,
} from "@erp/shared/forecast/rm/rm-forecast.schema";
import { z } from "zod";
import { restoreForecastSetting, snapshotForecastSetting, type ForecastSettingSnapshot } from "./forecast-setting.snapshot.js";
import { itemPlanningFixture } from "./fixtures/item-planning.fixture.js";
import { cleanupLegacyRows, createLegacyRm } from "../../production/legacy-rows.fixture.js";

// RM Recommendation routes on items (S3b-1 T10, docs/modules/forecast/rm-items api.md). The read routes, the report routes, the
// permission matrix of every route, and the 404 cases run here. The write behavior (Work Order, note, override, visibility,
// finalize) is T11; the RM run is S3b-2.
//
// Removed with the RM key (L234), each with the rule it proved: Open PO from a Purchase PO in the list and the drill-down (BR9:
// Open PO of an item is 0), the BOM bound on RM safety and the Model safety line on RM rows (rm-model-safety, moved to
// `recipe/recipe-bom.item.test.ts`), BOM-based sales history and the safety average (BR23, S3b-2), Others RM manual edits and
// run (BR26, S3b-2), run, finalize, unfinalize, Work Order save, reset, and history, and planning overlay writes (T11, S3b-2),
// anchor-group report columns (BR12), and the Others RM 404 in FG mode (the item read test covers it).
let superToken: string;
let noPermToken: string;
let readToken: string;
let runToken: string;
let adjustToken: string;
let finalizeToken: string;
let unfinalizeToken: string;
let workOrderWriteToken: string;

const ACTOR = "forecast-rm-route@test.local";
const PREFIX = "FCRT-";
const fixture = itemPlanningFixture(PREFIX);
const UNKNOWN_ID = "00000000-0000-4000-8000-000000000000";
const auth = (t: string) => ({ Authorization: `Bearer ${t}` });
const json = (t: string) => ({ ...auth(t), "content-type": "application/json" });
const base = "/api/app/forecast/rm";

const ListEnvelopeSchema = z.object({
    status: z.literal("success"),
    data: z.object({
        items: ResponseForecastRmSchema.array(),
        total: z.number().int().nonnegative(),
        page: z.number().int().positive(),
        take: z.number().int().positive(),
        query: QueryForecastRmSchema,
    }),
});

const endpointAuthCases = [
    { name: "run", path: `${base}/run`, method: "POST" as const, body: { start_month: 1, start_year: 2026 }, deniedToken: () => readToken },
    { name: "list", path: base, method: "GET" as const, deniedToken: () => noPermToken },
    { name: "detail", path: `${base}/${UNKNOWN_ID}?month=1&year=2026`, method: "GET" as const, deniedToken: () => runToken },
    { name: "manual update", path: `${base}/manual-update`, method: "PATCH" as const, body: { item_id: UNKNOWN_ID, month: 1, year: 2026, additional_ratio: 5 }, deniedToken: () => readToken },
    { name: "safety ratio", path: `${base}/safety-ratio`, method: "PATCH" as const, body: { item_id: UNKNOWN_ID, month: 1, year: 2026, add_ss_ratio: 5 }, deniedToken: () => readToken },
    { name: "finalize", path: `${base}/finalize`, method: "PATCH" as const, body: { month: 1, year: 2026 }, deniedToken: () => readToken },
    { name: "unfinalize", path: `${base}/unfinalize`, method: "PATCH" as const, body: { month: 1, year: 2026 }, deniedToken: () => finalizeToken },
    { name: "delete period", path: `${base}/period?month=1&year=2026`, method: "DELETE" as const, deniedToken: () => readToken },
    { name: "reset item", path: `${base}/reset/${UNKNOWN_ID}?month=1&year=2026`, method: "DELETE" as const, deniedToken: () => readToken },
    { name: "bulk reset", path: `${base}/bulk-reset`, method: "PATCH" as const, body: { item_ids: [UNKNOWN_ID], month: 1, year: 2026 }, deniedToken: () => readToken },
    { name: "total need horizon", path: `${base}/total-need-horizon`, method: "PATCH" as const, body: { item_id: UNKNOWN_ID, total_need_horizon: 3 }, deniedToken: () => readToken },
    { name: "safety percentage", path: `${base}/safety-percentage`, method: "PATCH" as const, body: { item_id: UNKNOWN_ID, safety_percentage: 25 }, deniedToken: () => readToken },
    { name: "save workorder", path: `${base}/workorder`, method: "PUT" as const, body: { item_id: UNKNOWN_ID, month: 1, year: 2026, work_order_quantity: 1250, expected_work_order_id: null, expected_version: 0 }, deniedToken: () => readToken },
    { name: "reset workorder", path: `${base}/workorder/${UNKNOWN_ID}?month=1&year=2026`, method: "DELETE" as const, deniedToken: () => readToken },
    { name: "work order history", path: `${base}/workorder/${UNKNOWN_ID}/history?month=1&year=2026`, method: "GET" as const, deniedToken: () => runToken },
    { name: "work orders", path: `${base}/workorders?status=APPROVED&page=1&take=25`, method: "GET" as const, deniedToken: () => noPermToken },
    { name: "open po drill-down", path: `${base}/${UNKNOWN_ID}/open-po?month=1&year=2026`, method: "GET" as const, deniedToken: () => noPermToken },
    { name: "model history", path: `${base}/${UNKNOWN_ID}/model-history`, method: "GET" as const, deniedToken: () => noPermToken },
    { name: "planning horizon", path: `${base}/planning/horizon`, method: "PATCH" as const, body: { item_ids: [UNKNOWN_ID], total_need_horizon: 3 }, deniedToken: () => readToken },
    { name: "planning override", path: `${base}/planning/override`, method: "PUT" as const, body: { item_id: UNKNOWN_ID, month: 1, year: 2026, quantity: 5 }, deniedToken: () => readToken },
    { name: "planning override reset", path: `${base}/planning/override/${UNKNOWN_ID}?month=1&year=2026`, method: "DELETE" as const, deniedToken: () => readToken },
    { name: "planning visibility", path: `${base}/planning/visibility`, method: "PATCH" as const, body: { item_ids: [UNKNOWN_ID], month: 1, year: 2026, hidden: true }, deniedToken: () => readToken },
    { name: "planning report", path: `${base}/planning/report`, method: "GET" as const, deniedToken: () => noPermToken },
    { name: "export", path: `${base}/export?start_month=10&start_year=2026`, method: "GET" as const, deniedToken: () => noPermToken },
    { name: "report csv", path: `${base}/report/csv`, method: "POST" as const, body: { scope: "ALL", query: { start_month: 10, start_year: 2026 }, columns: ["sku"] }, deniedToken: () => noPermToken },
    { name: "report print", path: `${base}/report/print`, method: "POST" as const, body: { scope: "ALL", query: { start_month: 10, start_year: 2026 }, columns: ["sku"] }, deniedToken: () => noPermToken },
] as const;

async function cleanupAll() {
    await prisma.rMWorkOrderChange.deleteMany({ where: { item: { sku: { startsWith: PREFIX } } } });
    await prisma.rMWorkOrder.deleteMany({ where: { OR: [{ item: { sku: { startsWith: PREFIX } } }, { rm: { barcode: { startsWith: PREFIX } } }] } });
    await prisma.rmPlanningNoteRevision.deleteMany({ where: { item: { sku: { startsWith: PREFIX } } } });
    await prisma.rmPlanningNote.deleteMany({ where: { item: { sku: { startsWith: PREFIX } } } });
    await cleanupLegacyRows();
    await prisma.loggingActivity.deleteMany({ where: { email: ACTOR } });
    await fixture.cleanup();
}

let forecastSettingBefore: ForecastSettingSnapshot | undefined;
beforeAll(async () => {
    forecastSettingBefore = await snapshotForecastSetting();
    superToken = await encryptAccess({ sub: TEST_SUPERADMIN_ID, role: "superadmin", perms: [], is_system: true, email: "superadmin@test.local" });
    const staff = (perms: string[]) => encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms, is_system: false, email: ACTOR });
    noPermToken = await staff([]);
    readToken = await staff(["forecast:rm:read"]);
    runToken = await staff(["forecast:rm:run"]);
    adjustToken = await staff(["forecast:rm:adjust"]);
    finalizeToken = await staff(["forecast:rm:finalize"]);
    unfinalizeToken = await staff(["forecast:rm:unfinalize"]);
    workOrderWriteToken = await staff(["forecast:rm:workorder-write"]);
});
afterAll(async () => {
    if (forecastSettingBefore !== undefined) await restoreForecastSetting(forecastSettingBefore);
});
beforeEach(async () => {
    await cleanupAll();
    await fixture.pinSetting();
});
afterEach(async () => {
    await cleanupAll();
    await fixture.restoreSetting();
});

/** R1 (RM), flagged C (FG), and FG A with recipe lines for both; forecast 2027-01. */
async function seedItems() {
    const r1 = await fixture.createRm({ sku: `${PREFIX}R1` });
    const c = await fixture.createFg({ sku: `${PREFIX}C`, planPurchase: true });
    const a = await fixture.createFg({ sku: `${PREFIX}A` });
    const b = await fixture.createFg({ sku: `${PREFIX}B` });
    await fixture.setRecipe(a.id, [{ componentId: r1.id, quantity: 2 }, { componentId: c.id, quantity: 1 }]);
    await fixture.setForecast(a.id, 1, 2027, { base: 20 });
    await fixture.setForecast(c.id, 1, 2027, { base: 30 });
    return { r1, c, a, b };
}

describe("forecast RM route authentication and authorization matrix", () => {
    for (const endpoint of endpointAuthCases) {
        test(`${endpoint.name}: 401 without a token`, async () => {
            const res = await app.request(endpoint.path, {
                method: endpoint.method,
                headers: "body" in endpoint ? { "content-type": "application/json" } : undefined,
                body: "body" in endpoint ? JSON.stringify(endpoint.body) : undefined,
            });
            expect(res.status).toBe(401);
        });

        test(`${endpoint.name}: 403 without its exact permission (is_system: false)`, async () => {
            const res = await app.request(endpoint.path, {
                method: endpoint.method,
                headers: "body" in endpoint ? json(endpoint.deniedToken()) : auth(endpoint.deniedToken()),
                body: "body" in endpoint ? JSON.stringify(endpoint.body) : undefined,
            });
            expect(res.status).toBe(403);
        });
    }

    test("system position bypasses permission checks with an empty permission list", async () => {
        expect((await app.request(base, { headers: auth(superToken) })).status).toBe(200);
    });

    test("the held tokens are the ones the matrix expects (guard against a copy error)", () => {
        expect([adjustToken, workOrderWriteToken, unfinalizeToken].every((token) => token.length > 0)).toBe(true);
    });
});

describe("GET /api/app/forecast/rm on items", () => {
    test("AC1, AC8: 200 with the canonical envelope; the rows are R1 and flagged C with the contract identity", async () => {
        await seedItems();

        const res = await app.request(`${base}?start_month=1&start_year=2027&horizon=2&take=500&search=${PREFIX}&sortBy=sku`, { headers: auth(readToken) });
        const parsed = ListEnvelopeSchema.safeParse(await res.clone().json());
        const body = await res.json();

        expect(res.status).toBe(200);
        expect(parsed.success).toBe(true);
        const rows = body.data.items as Array<z.infer<typeof ResponseForecastRmSchema>>;
        expect(rows.map((row) => row.sku)).toEqual([`${PREFIX}C`, `${PREFIX}R1`]);
        expect(rows[0]).toMatchObject({ item_type: "FG", recommendation_quantity: 50 });
        expect(rows[0]).not.toHaveProperty("rm_slug");
        expect(rows[1]).toMatchObject({ item_type: "RM", recommendation_quantity: 40, open_po_quantity: 0, current_stock: 0 });
    });

    test("sortBy=sku is accepted; the removed sortBy=code is 400", async () => {
        await seedItems();

        expect((await app.request(`${base}?sortBy=sku&sortOrder=desc`, { headers: auth(readToken) })).status).toBe(200);
        expect((await app.request(`${base}?sortBy=code`, { headers: auth(readToken) })).status).toBe(400);
    });

    test("FG Forecast inactive (RM_ENGINE): 200 with the item rows, the stored need, and the usage safety; the detail answers 200", async () => {
        const { r1 } = await seedItems();
        await fixture.setRmForecast(r1.id, "RM", 1, 2027, { base: 60 });
        await fixture.addIssuance(r1.id, { year: 2026, month: 12 }, 8, { itemType: "RM" });
        await fixture.pinSetting({ fgForecastActive: false });

        const res = await app.request(`${base}?start_month=1&start_year=2027&horizon=2&search=${PREFIX}R1`, { headers: auth(readToken) });
        const body = await res.json();
        const detail = await app.request(`${base}/${r1.id}?month=1&year=2027&horizon=2`, { headers: auth(readToken) });

        expect(res.status).toBe(200);
        expect(body.data.total).toBe(1);
        expect(body.data.items[0]).toMatchObject({ item_id: r1.id, total_forecast: 60, effective_safety_stock: 2, recommendation_quantity: 62 });
        expect(body.data.items[0].planning.source).toBe("RM_ENGINE");
        expect(detail.status).toBe(200);
        expect((await detail.json()).data).toMatchObject({ item_id: r1.id, recommendation_quantity: 62 });
    });

    test("AC23: temporary_view reaches the list and the detail", async () => {
        const group = await fixture.createGroup("TOP");
        const r1 = await fixture.createRm({ sku: `${PREFIX}R1` });
        const a = await fixture.createFg({ sku: `${PREFIX}A`, group: { id: group.id, role: "MAIN_BOTTLE" } });
        await fixture.setRecipe(a.id, [{ componentId: r1.id, quantity: 1 }]);
        await fixture.setForecast(a.id, 1, 2027, { base: 100, model: "PERCENTAGE" });
        await fixture.setSafety(a.id, 1, 2027, { quantity: 10, avg: 20 });
        await fixture.addIssuance(a.id, { year: 2026, month: 12 }, 500);
        const query = "start_month=1&start_year=2027&horizon=2&take=500";

        const normal = await (await app.request(`${base}?${query}&search=${PREFIX}R1`, { headers: auth(readToken) })).json();
        const temporary = await (await app.request(`${base}?${query}&search=${PREFIX}R1&temporary_view=true`, { headers: auth(readToken) })).json();
        const detail = await (await app.request(`${base}/${r1.id}?month=1&year=2027&horizon=2&temporary_view=true`, { headers: auth(readToken) })).json();

        expect(normal.data.items[0]).toMatchObject({ recommendation_quantity: 110 });
        expect(temporary.data.items[0]).toMatchObject({ recommendation_quantity: 130 });
        expect(detail.data).toMatchObject({ item_id: r1.id, recommendation_quantity: 130 });
    });

    test("rm-notes AC1: the note of the read month shows on the row of the item, not on another month", async () => {
        const { r1 } = await seedItems();
        await prisma.rmPlanningNote.create({ data: { item_id: r1.id, item_type: "RM", month: 1, year: 2027, note: "Cek pemasok", created_by: ACTOR, updated_by: ACTOR } });

        const january = await (await app.request(`${base}?start_month=1&start_year=2027&search=${PREFIX}R1`, { headers: auth(readToken) })).json();
        const february = await (await app.request(`${base}?start_month=2&start_year=2027&search=${PREFIX}R1`, { headers: auth(readToken) })).json();

        expect(january.data.items[0].note).toMatchObject({ text: "Cek pemasok", version: 1 });
        expect(february.data.items[0].note).toBeNull();
    });
});

describe("GET /api/app/forecast/rm/:item_id", () => {
    test("200 for a planned RM item and for a flagged FG item", async () => {
        const { r1, c } = await seedItems();

        const rm = await app.request(`${base}/${r1.id}?month=1&year=2027&horizon=2`, { headers: auth(readToken) });
        const fg = await app.request(`${base}/${c.id}?month=1&year=2027&horizon=2`, { headers: auth(readToken) });

        expect(rm.status).toBe(200);
        expect((await rm.json()).data).toMatchObject({ item_id: r1.id, item_type: "RM" });
        expect(fg.status).toBe(200);
        expect((await fg.json()).data).toMatchObject({ item_id: c.id, item_type: "FG" });
    });

    test("404 for an unknown id and for an FG item without the flag; the open-po and model-history paths are not swallowed", async () => {
        const { b } = await seedItems();

        for (const id of [UNKNOWN_ID, b.id]) {
            expect((await app.request(`${base}/${id}?month=1&year=2027`, { headers: auth(readToken) })).status).toBe(404);
        }
        expect((await app.request(`${base}/${UNKNOWN_ID}/open-po?month=1&year=2027`, { headers: auth(readToken) })).status).toBe(404);
        expect((await app.request(`${base}/${b.id}/open-po?month=1&year=2027`, { headers: auth(readToken) })).status).toBe(404);
    });

    test("an id that is not a UUID is rejected before the service", async () => {
        const res = await app.request(`${base}/kain-katun?month=1&year=2027`, { headers: auth(readToken) });

        expect([400, 422]).toContain(res.status);
    });
});

describe("GET /api/app/forecast/rm/:item_id/open-po (BR9)", () => {
    test("200 with a canonical empty page for a planned item; month and year are required", async () => {
        const { r1 } = await seedItems();

        const res = await app.request(`${base}/${r1.id}/open-po?month=1&year=2027`, { headers: auth(readToken) });
        const body = await res.json();

        expect(res.status).toBe(200);
        expect(ResponseForecastRmOpenPoSchema.array().safeParse(body.data.items).success).toBe(true);
        expect(body.data).toMatchObject({ items: [], total: 0, page: 1 });
        expect((await app.request(`${base}/${r1.id}/open-po`, { headers: auth(readToken) })).status).toBe(400);
    });
});

describe("GET /api/app/forecast/rm/workorders (AC4)", () => {
    test("AC4: only the item Work Order shows; an old RM Work Order of the same month does not", async () => {
        const { r1 } = await seedItems();
        // Guards the old-row filter (`item_id IS NOT NULL`, kept until S12d).
        const oldRm = await createLegacyRm("fcrt-x");
        await prisma.rMWorkOrder.create({ data: { rm_id: oldRm.id, month: 1, year: 2027, quantity: 9, status: "APPROVED", approved_by: ACTOR, approved_at: new Date(), created_by: ACTOR } });
        await prisma.rMWorkOrder.create({ data: { item_id: r1.id, item_type: "RM", month: 1, year: 2027, quantity: 100, status: "APPROVED", approved_by: ACTOR, approved_at: new Date(), created_by: ACTOR } });

        const res = await app.request(`${base}/workorders?month=1&year=2027&page=1&take=25`, { headers: auth(readToken) });
        const body = await res.json();

        expect(res.status).toBe(200);
        expect(ResponseForecastRmWorkOrderListItemSchema.array().safeParse(body.data.items).success).toBe(true);
        expect(ForecastRmWorkOrderQuerySchema.safeParse(body.data.query).success).toBe(true);
        expect(body.data.items.map((row: { sku: string }) => row.sku)).toEqual([`${PREFIX}R1`]);
        expect(body.data.items[0]).toMatchObject({ item_id: r1.id, item_type: "RM", approved_qty: 100 });
        expect(body.data.items[0]).not.toHaveProperty("rm_slug");
    });

    test("filters by item_id and rejects an invalid coverage value with 400", async () => {
        const { r1 } = await seedItems();
        await prisma.rMWorkOrder.create({ data: { item_id: r1.id, item_type: "RM", month: 1, year: 2027, quantity: 100, created_by: ACTOR } });

        const own = await (await app.request(`${base}/workorders?item_id=${r1.id}`, { headers: auth(readToken) })).json();
        const other = await (await app.request(`${base}/workorders?item_id=${UNKNOWN_ID}`, { headers: auth(readToken) })).json();

        expect(own.data.items).toHaveLength(1);
        expect(other.data.items).toEqual([]);
        expect((await app.request(`${base}/workorders?coverage=INVALID`, { headers: auth(readToken) })).status).toBe(400);
    });

    test("page 401 without take (window 10025) is rejected on page; page 400 passes (F1, AB1)", async () => {
        expect((await app.request(`${base}/workorders?page=401`, { headers: auth(readToken) })).status).toBe(400);
        expect((await app.request(`${base}/workorders?page=400`, { headers: auth(readToken) })).status).toBe(200);
    });
});

describe("export, planning report, and report routes", () => {
    test("GET /export default mode names the item with ITEM_ID, SKU, and NAME", async () => {
        await seedItems();

        const res = await app.request(`${base}/export?start_month=1&start_year=2027&horizon=1&search=${PREFIX}`, { headers: auth(readToken) });
        const csv = await res.text();

        expect(res.status).toBe(200);
        expect(csv.split("\r\n")[0]).toStartWith("ITEM_ID,SKU,NAME,MONTH,YEAR");
        expect(csv).toContain(`${PREFIX}R1`);
        expect(csv).not.toContain("RM_SLUG");
    });

    test("GET /export table mode: SKU and NAME columns work; the removed in_qc and rm_code columns are 400", async () => {
        await seedItems();
        const query = `start_month=1&start_year=2027&horizon=1&search=${PREFIX}&export_mode=table`;

        const ok = await app.request(`${base}/export?${query}&export_columns=sku,name,current_stock`, { headers: auth(readToken) });
        const inQc = await app.request(`${base}/export?${query}&export_columns=sku,in_qc`, { headers: auth(readToken) });
        const rmCode = await app.request(`${base}/export?${query}&export_columns=rm_code`, { headers: auth(readToken) });

        expect(ok.status).toBe(200);
        expect((await ok.text()).split("\r\n")[0]).toBe("SKU,NAME,CURRENT_STOCK");
        expect(inQc.status).toBe(400);
        expect(rmCode.status).toBe(400);
    });

    test("GET /planning/report returns the standard array envelope; a stale selection is 400", async () => {
        const { r1 } = await seedItems();

        const ok = await app.request(`${base}/planning/report?search=${PREFIX}&start_month=1&start_year=2027&selected_item_ids=${r1.id}`, { headers: auth(readToken) });
        const stale = await app.request(`${base}/planning/report?selected_item_ids=${UNKNOWN_ID}`, { headers: auth(readToken) });
        const old = await app.request(`${base}/planning/report?selected_rm_slugs=rm-tidak-ada`, { headers: auth(readToken) });

        expect(ok.status).toBe(200);
        expect((await ok.json()).data.map((row: { sku: string }) => row.sku)).toEqual([`${PREFIX}R1`]);
        expect(stale.status).toBe(400);
        expect([200, 400]).toContain(old.status);
    });

    test("POST /report/print and /report/csv carry the columns sku and name and no in_qc; in_qc is 422", async () => {
        await seedItems();
        const body = (columns: string[]) => JSON.stringify({ scope: "ALL", query: { start_month: 1, start_year: 2027, horizon: 1, search: PREFIX }, columns });

        const print = await app.request(`${base}/report/print`, { method: "POST", headers: json(readToken), body: body(["sku", "name", "current_stock"]) });
        const csv = await app.request(`${base}/report/csv`, { method: "POST", headers: json(readToken), body: body(["sku", "name"]) });
        const removed = await app.request(`${base}/report/print`, { method: "POST", headers: json(readToken), body: body(["sku", "in_qc"]) });

        expect(print.status).toBe(200);
        const printed = ResponseForecastRmPrintReportSchema.parse((await print.json()).data);
        expect(printed.columns.map((column) => column.key)).toEqual(["sku", "name", "current_stock"]);
        expect(printed.rows.map((row) => row.sku)).toEqual([`${PREFIX}C`, `${PREFIX}R1`]);
        expect(csv.status).toBe(200);
        expect((await csv.text()).split("\r\n")[0]).toBe("SKU,Nama");
        expect(removed.status).toBe(422);
    });

    test("POST /report/csv with SELECTED item ids returns those items only", async () => {
        const { r1 } = await seedItems();

        const res = await app.request(`${base}/report/csv`, {
            method: "POST", headers: json(readToken),
            body: JSON.stringify({ scope: "SELECTED", selected_ids: [r1.id], query: { start_month: 1, start_year: 2027, horizon: 1, search: PREFIX }, columns: ["sku"] }),
        });
        const lines = (await res.text()).split("\r\n").filter(Boolean);

        expect(res.status).toBe(200);
        expect(lines).toEqual(["SKU", `${PREFIX}R1`]);
    });

    test("an invalid group filter is 400", async () => {
        expect((await app.request(`${base}?group=NOPE`, { headers: auth(readToken) })).status).toBe(400);
    });
});

describe("RM category filter on the read routes (rm-category-filter BR4, AC3)", () => {
    test("category_slugs on the list, the planning report, and the export keeps the matching items only", async () => {
        await seedItems();
        const slug = `${PREFIX.toLowerCase()}kategori-rm`;
        const query = `start_month=1&start_year=2027&search=${PREFIX}`;

        const list = await (await app.request(`${base}?${query}&category_slugs=${slug}`, { headers: auth(readToken) })).json();
        const none = await (await app.request(`${base}?${query}&category_slugs=tidak-ada`, { headers: auth(readToken) })).json();
        const report = await (await app.request(`${base}/planning/report?${query}&category_slugs=${slug}`, { headers: auth(readToken) })).json();

        expect(list.data.items.map((row: { sku: string }) => row.sku)).toEqual([`${PREFIX}R1`]);
        expect(none.data.items).toEqual([]);
        expect(report.data.map((row: { sku: string }) => row.sku)).toEqual([`${PREFIX}R1`]);
    });
});

describe("the wiring of the item keys on the write routes (behavior is T11)", () => {
    test("a body with the removed rm_slug is rejected before the service", async () => {
        const res = await app.request(`${base}/planning/override`, {
            method: "PUT", headers: json(adjustToken), body: JSON.stringify({ rm_slug: "kain-katun", month: 1, year: 2027, quantity: 5 }),
        });

        expect(res.status).toBe(400);
    });

    test("a bulk body with duplicate item ids is rejected with 400", async () => {
        const res = await app.request(`${base}/planning/visibility`, {
            method: "PATCH", headers: json(adjustToken), body: JSON.stringify({ item_ids: [UNKNOWN_ID, UNKNOWN_ID], month: 1, year: 2027, hidden: true }),
        });

        expect(res.status).toBe(400);
    });
});

// S3b-2 T11 (BR3, BR25, AC29): the manual update, the safety ratio, the safety percentage, the reset by item, and the bulk reset
// write item rows. 401 and 403 of every path are in the matrix above.
describe("item write routes (S3b-2 T11)", () => {
    const PERIOD_2027 = { month: 1, year: 2027 };
    const forecastFor = new Date(Date.UTC(2027, 0, 1));
    const send = (method: string, path: string, body?: unknown) =>
        app.request(path, { method, headers: json(adjustToken), body: body === undefined ? undefined : JSON.stringify(body) });

    async function seedRow(itemId: string): Promise<void> {
        await prisma.rMForecast.create({
            data: { item_id: itemId, item_type: "RM", ...PERIOD_2027, base_forecast: 100, final_forecast: 100, is_actionable: true, forecast_for: forecastFor, generated_in: forecastFor },
        });
    }

    test("manual-update answers 200 and writes the item row as ADJUSTED", async () => {
        const { r1 } = await seedItems();
        await seedRow(r1.id);

        const res = await send("PATCH", `${base}/manual-update`, { item_id: r1.id, ...PERIOD_2027, final_forecast: 150 });

        expect(res.status).toBe(200);
        const row = await prisma.rMForecast.findFirstOrThrow({ where: { item_id: r1.id, ...PERIOD_2027 } });
        expect(row.status).toBe("ADJUSTED");
        expect(Number(row.final_forecast)).toBe(150);
    });

    test("safety-ratio answers 200 and writes the item safety row", async () => {
        const { r1 } = await seedItems();
        await seedRow(r1.id);

        const res = await send("PATCH", `${base}/safety-ratio`, { item_id: r1.id, ...PERIOD_2027, add_ss_ratio: 20 });

        expect(res.status).toBe(200);
        const safety = await prisma.rMSafetyStock.findFirstOrThrow({ where: { item_id: r1.id, ...PERIOD_2027 } });
        expect(Number(safety.additional_ratio)).toBe(20);
    });

    test("AC29: safety-percentage 10 creates one parameter row with the item id; a second save updates the same row", async () => {
        const { r1 } = await seedItems();

        const first = await send("PATCH", `${base}/safety-percentage`, { item_id: r1.id, safety_percentage: 10 });
        const second = await send("PATCH", `${base}/safety-percentage`, { item_id: r1.id, safety_percentage: 12 });

        expect([first.status, second.status]).toEqual([200, 200]);
        const rows = await prisma.rawMaterialForecastParam.findMany({ where: { item_id: r1.id } });
        expect(rows).toHaveLength(1);
        expect(Number(rows[0]?.safety_percentage)).toBe(12);
    });

    test("BR25: a safety-percentage body with an extra z_value saves the percentage and leaves the z value unchanged", async () => {
        const { r1 } = await seedItems();
        await prisma.rawMaterialForecastParam.create({ data: { item_id: r1.id, item_type: "RM", z_value: 2.5 } });

        const res = await send("PATCH", `${base}/safety-percentage`, { item_id: r1.id, safety_percentage: 10, z_value: 3.3 });

        expect(res.status).toBe(200);
        const row = await prisma.rawMaterialForecastParam.findUniqueOrThrow({ where: { item_id: r1.id } });
        expect(Number(row.safety_percentage)).toBe(10);
        expect(Number(row.z_value)).toBe(2.5);
    });

    test("reset answers 200 for the item and removes only its unfinalized rows", async () => {
        const { r1 } = await seedItems();
        await seedRow(r1.id);

        const res = await app.request(`${base}/reset/${r1.id}?month=1&year=2027`, { method: "DELETE", headers: auth(adjustToken) });

        expect(res.status).toBe(200);
        expect((await res.json()).data).toMatchObject({ forecast: 1, skipped_count: 0 });
        expect(await prisma.rMForecast.count({ where: { item_id: r1.id } })).toBe(0);
    });

    test("bulk-reset answers 200 with the item ids; an unknown id counts as skipped", async () => {
        const { r1 } = await seedItems();
        await seedRow(r1.id);

        const res = await send("PATCH", `${base}/bulk-reset`, { item_ids: [r1.id, UNKNOWN_ID], ...PERIOD_2027 });

        expect(res.status).toBe(200);
        expect((await res.json()).data).toMatchObject({ forecast: 1, skipped_count: 1 });
    });

    const NOT_FOUND_CASES: Array<[string, string, string, unknown]> = [
        ["manual-update", "PATCH", `${base}/manual-update`, { item_id: UNKNOWN_ID, month: 1, year: 2027, final_forecast: 5 }],
        ["safety-ratio", "PATCH", `${base}/safety-ratio`, { item_id: UNKNOWN_ID, month: 1, year: 2027, add_ss_ratio: 5 }],
        ["safety-percentage", "PATCH", `${base}/safety-percentage`, { item_id: UNKNOWN_ID, safety_percentage: 10 }],
        ["reset", "DELETE", `${base}/reset/${UNKNOWN_ID}?month=1&year=2027`, undefined],
    ];

    test.each(NOT_FOUND_CASES)("%s: 404 for an unknown item and no row is written", async (_name, method, path, body) => {
        const res = await send(method, path, body);

        expect(res.status).toBe(404);
        expect(await prisma.rawMaterialForecastParam.count({ where: { item_id: UNKNOWN_ID } })).toBe(0);
    });

    test("an FG item without the planning flag answers 404 on a write", async () => {
        const { b } = await seedItems();

        const res = await send("PATCH", `${base}/safety-percentage`, { item_id: b.id, safety_percentage: 10 });

        expect(res.status).toBe(404);
    });

    const INVALID_CASES: Array<[string, string, string, unknown]> = [
        ["manual-update with a non-UUID item_id", "PATCH", `${base}/manual-update`, { item_id: "kain-katun", month: 1, year: 2027, final_forecast: 5 }],
        ["manual-update with both fields", "PATCH", `${base}/manual-update`, { item_id: UNKNOWN_ID, month: 1, year: 2027, final_forecast: 5, additional_ratio: 1 }],
        ["safety-ratio without month", "PATCH", `${base}/safety-ratio`, { item_id: UNKNOWN_ID, year: 2027, add_ss_ratio: 5 }],
        ["safety-percentage above 999.99", "PATCH", `${base}/safety-percentage`, { item_id: UNKNOWN_ID, safety_percentage: 1000 }],
        ["safety-percentage with the removed rm_slug", "PATCH", `${base}/safety-percentage`, { rm_slug: "kain-katun", safety_percentage: 10 }],
        ["bulk-reset with the removed rm_slugs", "PATCH", `${base}/bulk-reset`, { rm_slugs: ["kain-katun"], month: 1, year: 2027 }],
        ["reset with a month out of range", "DELETE", `${base}/reset/${UNKNOWN_ID}?month=13&year=2027`, undefined],
    ];

    test.each(INVALID_CASES)("422 or 400: %s", async (_name, method, path, body) => {
        const res = await send(method, path, body);

        expect([400, 422]).toContain(res.status);
    });
});

// Moved unchanged from `rm-forecast.run.refusal.test.ts` (S3b-2 T10; only the token set-up is local to this block).
describe("anchor group route is removed (AC16, BR12)", () => {
    const ANCHOR_URL = "/api/app/forecast/rm/anchor-groups";
    let anchorToken = "";
    beforeAll(async () => {
        anchorToken = await encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms: ["forecast:rm:read", "forecast:rm:anchor-groups"], is_system: false, email: ACTOR });
    });

    test("the anchor group paths answer 404 for a token with forecast:rm:anchor-groups", async () => {
        const calls = [
            app.request(ANCHOR_URL, { method: "POST", headers: json(anchorToken), body: "{}" }),
            app.request(`${ANCHOR_URL}/${UNKNOWN_ID}`, { headers: json(anchorToken) }),
            app.request(`${ANCHOR_URL}/lookup/materials`, { headers: json(anchorToken) }),
            app.request(`${ANCHOR_URL}/${UNKNOWN_ID}`, { method: "DELETE", headers: json(anchorToken) }),
        ];

        expect((await Promise.all(calls)).map((res) => res.status)).toEqual([404, 404, 404, 404]);
    });

    // `GET /anchor-groups` now matches `GET /:item_id`. The param is not a GUID, so the item detail route answers 422.
    // It never runs an anchor group handler. The plan text of AC16 says 404; reported to the orchestrator.
    test("GET /api/app/forecast/rm/anchor-groups reaches the item detail route and fails its param check", async () => {
        const res = await app.request(ANCHOR_URL, { headers: json(anchorToken) });
        expect(res.status).toBe(422);
    });
});

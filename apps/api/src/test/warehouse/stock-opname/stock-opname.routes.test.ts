import { afterAll, afterEach, beforeAll, describe, expect, test } from "bun:test";
import app from "../../../app.js";
import prisma from "../../../config/prisma.js";
import { encryptAccess } from "../../../lib/paseto.js";
import {
    ResponseAddStockOpnameItemSchema, ResponsePostStockOpnameSchema, ResponseStockOpnameCorrectionListSchema, ResponseStockOpnameCorrectionsSchema,
    ResponseStockOpnameCountsPreviewSchema, ResponseStockOpnameItemOptionSchema, ResponseStockOpnameItemSchema, ResponseStockOpnameListItemSchema,
    ResponseStockOpnamePjOptionSchema, ResponseStockOpnameSchema,
} from "@erp/shared/warehouse/stock-opname/stock-opname.schema";
import { ResponseWarehouseSchema } from "@erp/shared/warehouse/warehouse.schema";
import { TEST_STAFF_ID } from "../../setup.js";
import { ensureQcWarehouse } from "../../fixtures/qc-warehouse.js";
import { jakartaToday } from "../../../modules/application/warehouse/stock-opname/stock-opname.shared.js";
import { PERM, cleanupOpnames, cleanupRbacFixtures, createItemOpnameRow, createPerson, createPlanRow, type Person } from "./fixtures.js";
import { newItem, postStock, trashItem } from "../stock/stock.fixture.js";

const PREFIX = "sorr";
const WH = "sorr-wh-";
const ids = { wh: "", wh2: "", qc: "", qcSlug: "" };
const people = {} as Record<"planner" | "pj" | "approver" | "tolerance" | "scoped" | "reader", Person>;
const tokens = {} as Record<keyof typeof people | "none", string>;
const today = jakartaToday().today;
const period = today.slice(0, 7);
const base = "/api/app/warehouse/stock-opname";

const tokenOf = (person: Person) => encryptAccess({ sub: person.id, role: "test", perms: person.perms, is_system: false, email: person.email });
const headers = (token: string) => ({ Authorization: `Bearer ${token}`, "Content-Type": "application/json" });
const call = (method: string, path: string, token: string | null, body?: unknown) =>
    app.request(path, { method, headers: token ? headers(token) : { "Content-Type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
// The body is read field by field below and each shape is checked with the shared schema where it matters.
type Body = ReturnType<typeof JSON.parse>;
const json = async (res: Response): Promise<Body> => res.json();
const key = () => crypto.randomUUID();
const logCount = (person: Person, needle: string) => prisma.loggingActivity.count({ where: { email: person.email, description: { contains: needle } } });

// The ITEM opname tests (S7c2) create items with this SKU prefix. Lines go first (cleanupOpnames), then the item stock, then the items.
const ITEM_SKU = "sorr-i-";
async function cleanItems() {
    const items = { sku: { startsWith: ITEM_SKU } };
    await prisma.itemStockMovement.deleteMany({ where: { item: items } });
    await prisma.itemStockBalance.deleteMany({ where: { item: items } });
    await prisma.item.deleteMany({ where: items });
}

async function clean() {
    await cleanupOpnames(WH);
    await cleanItems();
    await prisma.stockMovement.deleteMany({ where: { location_id: { in: [ids.wh, ids.wh2] } } });
    await prisma.fGStock.deleteMany({ where: { fg: { code: { startsWith: "SORR-" } } } });
    await prisma.stockDocumentSequence.deleteMany();
    await prisma.warehouse.updateMany({ where: { slug: { startsWith: WH } }, data: { opname_tolerance_pct: 0 } });
}

beforeAll(async () => {
    await cleanupRbacFixtures(PREFIX);
    await clean();
    await prisma.finishGood.deleteMany({ where: { code: { startsWith: "SORR-" } } });
    await prisma.warehouse.deleteMany({ where: { slug: { startsWith: WH } } });
    ids.wh = (await prisma.warehouse.create({ data: { slug: `${WH}a`, name: "SORR A", type: ["FINISH_GOODS"] } })).id;
    ids.wh2 = (await prisma.warehouse.create({ data: { slug: `${WH}b`, name: "SORR B", type: ["FINISH_GOODS"] } })).id;
    const qcRow = await ensureQcWarehouse();
    ids.qc = qcRow.id;
    ids.qcSlug = qcRow.slug;
    await prisma.finishGood.create({ data: { code: "SORR-F1", slug: "sorr-f1", name: "Route Satu" } });
    await prisma.finishGood.create({ data: { code: "SORR-F2", slug: "sorr-f2", name: "Route Dua" } });
    people.planner = await createPerson(PREFIX, "planner", ["warehouse:read", PERM.read, PERM.write]);
    people.pj = await createPerson(PREFIX, "pj", ["warehouse:read", PERM.read, PERM.write, PERM.approve]);
    people.approver = await createPerson(PREFIX, "approver", ["warehouse:read", PERM.read, PERM.approve]);
    people.tolerance = await createPerson(PREFIX, "tolerance", ["warehouse:read", PERM.read, PERM.tolerance]);
    people.scoped = await createPerson(PREFIX, "scoped", [`warehouse:read:${WH}b`, PERM.read, PERM.write]);
    people.reader = await createPerson(PREFIX, "reader", ["warehouse:read", PERM.read]);
    for (const [name, person] of Object.entries(people)) tokens[name as keyof typeof people] = await tokenOf(person);
    tokens.none = await encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms: [], is_system: false, email: "staff@test.local" });
});

afterEach(clean);

afterAll(async () => {
    await clean();
    await prisma.loggingActivity.deleteMany({ where: { email: { startsWith: PREFIX } } });
    await prisma.finishGood.deleteMany({ where: { code: { startsWith: "SORR-" } } });
    await prisma.warehouse.deleteMany({ where: { slug: { startsWith: WH } } });
    await cleanupRbacFixtures(PREFIX);
});

const createBody = (extra: Record<string, unknown> = {}) => ({
    warehouse_slug: `${WH}a`, scheduled_on: today, pj_account_id: people.pj.id, idempotency_key: key(), ...extra,
});
const createPlan = async (token = tokens.planner, extra: Record<string, unknown> = {}) => {
    const res = await call("POST", base, token, createBody(extra));
    return { res, body: await json(res) };
};
// A LEGACY plan from the fixture (T7): the end-to-end flows below run the legacy start (monthly stock, entity lines), which needs a
// LEGACY header (A30). A plan made through the API is an ITEM plan since S7c2.
const legacyPlan = async (pjId: string = people.pj.id) => {
    const row = await createPlanRow({ warehouseId: ids.wh, pjId, scheduledOn: today, period });
    return { body: { data: { slug: row.slug, document_number: row.document_number } } };
};

describe("401 and 403 per route (T02)", () => {
    const slug = "so-000000-00000";
    const routes: Array<[string, string, unknown, keyof typeof people]> = [
        ["GET", base, undefined, "reader"],
        ["GET", `${base}/pj-options?warehouse=${WH}a`, undefined, "planner"],
        ["POST", base, { warehouse_slug: `${WH}a`, scheduled_on: today, pj_account_id: crypto.randomUUID(), idempotency_key: key() }, "planner"],
        ["PUT", `${base}/${slug}`, { scheduled_on: today }, "planner"],
        ["GET", `${base}/${slug}`, undefined, "reader"],
        ["GET", `${base}/${slug}/items`, undefined, "reader"],
        ["POST", `${base}/${slug}/start`, {}, "planner"],
        ["PUT", `${base}/${slug}/counts`, { items: [{ item_id: crypto.randomUUID(), entity_type: "FG", counted_qty: 1 }] }, "planner"],
        ["GET", `${base}/${slug}/count-template`, undefined, "planner"],
        ["GET", `${base}/${slug}/item-options`, undefined, "planner"],
        ["POST", `${base}/${slug}/items`, { idempotency_key: key(), item_id: crypto.randomUUID(), counted_qty: 1 }, "planner"],
        ["POST", `${base}/${slug}/corrections`, { idempotency_key: key(), reason: "x", items: [{ line_id: crypto.randomUUID(), counted_qty: 1 }] }, "planner"],
        ["GET", `${base}/${slug}/corrections`, undefined, "reader"],
        ["POST", `${base}/${slug}/finish`, {}, "planner"],
        ["POST", `${base}/${slug}/post`, { idempotency_key: key() }, "planner"],
        ["POST", `${base}/${slug}/approve`, { idempotency_key: key() }, "approver"],
        ["POST", `${base}/${slug}/return`, { note: "x" }, "approver"],
        ["POST", `${base}/${slug}/cancel`, { reason: "x" }, "planner"],
        ["PUT", `/api/app/warehouse/${WH}a/opname-tolerance`, { opname_tolerance_pct: 1 }, "tolerance"],
    ];
    for (const [method, path, body, holder] of routes) {
        test(`${method} ${path.replace(slug, ":slug").replace(/\?.*/, "")}: no token 401, no key 403, the key passes the guard`, async () => {
            expect((await call(method, path, null, body)).status).toBe(401);
            expect((await call(method, path, tokens.none, body)).status).toBe(403);
            expect([403, 401]).not.toContain((await call(method, path, tokens[holder], body)).status);
        });
    }

    test("the preview route needs a token and the write key", async () => {
        const form = new FormData();
        form.set("file", new File(["code,name,entity_type,counted_qty"], "c.csv", { type: "text/csv" }));
        const upload = (token: string | null) => app.request(`${base}/${slug}/counts/preview`, { method: "POST", headers: token ? { Authorization: `Bearer ${token}` } : {}, body: form });

        expect((await upload(null)).status).toBe(401);
        expect((await upload(tokens.none)).status).toBe(403);
        expect((await upload(tokens.reader)).status).toBe(403);
    });

    test("cancel accepts the approve key and refuses a read-only key", async () => {
        const row = await createPlanRow({ warehouseId: ids.wh, pjId: people.planner.id, status: "COUNTING" });

        expect((await call("POST", `${base}/${row.slug}/cancel`, tokens.reader, { reason: "x" })).status).toBe(403);
        expect((await call("POST", `${base}/${row.slug}/cancel`, tokens.approver, { reason: "x" })).status).toBe(200);
    });
});

describe("plan routes", () => {
    test("POST creates 201 with the shared response, then a replay answers the first plan with 200 and no second log (AC37)", async () => {
        const data = createBody();
        const first = await call("POST", base, tokens.planner, data);
        const firstBody = await json(first);
        const replay = await call("POST", base, tokens.planner, data);

        expect(first.status).toBe(201);
        expect(ResponseStockOpnameSchema.safeParse(firstBody.data).success).toBe(true);
        expect(firstBody.data).toMatchObject({ stock_domain: "ITEM", stock_period: null, count_month: null });
        expect(replay.status).toBe(200);
        expect((await json(replay)).data.slug).toBe(firstBody.data.slug);
        expect(await logCount(people.planner, firstBody.data.document_number)).toBe(1);
        expect(await prisma.stockOpname.count({ where: { warehouse: { slug: { startsWith: WH } } } })).toBe(1);
    });

    test("POST accepts the QC_INCOMING Warehouse with 201 (S4-2c BR49) and refuses a Warehouse outside the scope with 404 (AC2)", async () => {
        expect((await createPlan(tokens.planner, { warehouse_slug: ids.qcSlug })).res.status).toBe(201);
        expect((await createPlan(tokens.scoped, { warehouse_slug: `${WH}a`, pj_account_id: people.scoped.id })).res.status).toBe(404);
        expect((await createPlan(tokens.scoped, { warehouse_slug: `${WH}b`, pj_account_id: people.scoped.id })).res.status).toBe(201);
    });

    test("POST refuses a server-computed field with 422 (AB1, AB9)", async () => {
        for (const extra of [{ system_qty: 5 }, { status: "POSTED" }, { tolerance_pct: 50 }, { opname_tolerance_pct: 50 }]) {
            const { res } = await createPlan(tokens.planner, extra);
            expect(res.status).toBe(422);
        }
        expect(await prisma.stockOpname.count({ where: { warehouse: { slug: { startsWith: WH } } } })).toBe(0);
        expect((await call("POST", base, tokens.planner, { ...createBody(), idempotency_key: "not-a-uuid" })).status).toBe(422);
    });

    test("PUT edits an ITEM plan with a log, 409 after the start, 422 for a stock_period field (S7c2 removed it)", async () => {
        const { body } = await createPlan();
        const slug = body.data.slug as string;

        const edit = await call("PUT", `${base}/${slug}`, tokens.planner, { pj_account_id: people.planner.id });
        const bad = await call("PUT", `${base}/${slug}`, tokens.planner, { stock_period: "2099-01" });
        await prisma.stockOpname.update({ where: { slug }, data: { status: "COUNTING" } });
        const late = await call("PUT", `${base}/${slug}`, tokens.planner, { pj_account_id: people.pj.id });

        expect(edit.status).toBe(200);
        expect((await json(edit)).data).toMatchObject({ pj: { id: people.planner.id }, stock_domain: "ITEM", stock_period: null });
        expect(bad.status).toBe(422);
        expect(late.status).toBe(409);
        expect(await logCount(people.planner, `${body.data.document_number}: rencana diubah`)).toBe(1);
    });

    test("PUT on a LEGACY plan answers 409 STOCK_OPNAME_DOMAIN_INVALID and writes no log", async () => {
        const { body } = await legacyPlan();
        const slug = body.data.slug as string;

        const res = await call("PUT", `${base}/${slug}`, tokens.planner, { pj_account_id: people.planner.id });

        expect(res.status).toBe(409);
        expect((await json(res)).code).toBe("STOCK_OPNAME_DOMAIN_INVALID");
        expect(await logCount(people.planner, `${body.data.document_number}: rencana diubah`)).toBe(0);
    });

    test("GET list, detail, and pj-options answer the shared shapes and honor the scope (AB4)", async () => {
        const { body } = await createPlan();
        const slug = body.data.slug as string;

        const list = await json(await call("GET", `${base}?status=PLANNED`, tokens.reader));
        const detail = await call("GET", `${base}/${slug}`, tokens.reader);
        const options = await json(await call("GET", `${base}/pj-options?warehouse=${WH}a`, tokens.planner));
        const scopedList = await json(await call("GET", base, tokens.scoped));

        expect(list.data.items.every((item: unknown) => ResponseStockOpnameListItemSchema.safeParse(item).success)).toBe(true);
        expect(list.data.items.find((item: { slug: string }) => item.slug === slug)).toMatchObject({ status: "PLANNED", accuracy_pct: null });
        expect(list.data.items.map((item: { slug: string }) => item.slug)).toContain(slug);
        expect(detail.status).toBe(200);
        expect(options.data.every((option: unknown) => ResponseStockOpnamePjOptionSchema.safeParse(option).success)).toBe(true);
        expect(options.data.map((option: { id: string }) => option.id)).toContain(people.pj.id);
        expect(scopedList.data.items).toEqual([]);
        expect((await call("GET", `${base}/${slug}`, tokens.scoped)).status).toBe(404);
        expect((await call("GET", `${base}/${slug}/items`, tokens.scoped)).status).toBe(404);
        expect((await call("GET", `${base}/pj-options?warehouse=${WH}a`, tokens.scoped)).status).toBe(404);
        expect((await call("GET", `${base}/${slug}`, tokens.reader)).status).toBe(200);
    });

    test("list take: 500 is accepted, 501 is 422 VALIDATION_ERROR, and no take answers 25 (ADR 0026)", async () => {
        const max = await call("GET", `${base}?take=500`, tokens.reader);
        expect(max.status).toBe(200);
        expect((await json(max)).data.take).toBe(500);
        const over = await call("GET", `${base}?take=501`, tokens.reader);
        expect(over.status).toBe(422);
        expect((await json(over)).code).toBe("VALIDATION_ERROR");
        expect((await json(await call("GET", base, tokens.reader))).data.take).toBe(25);
    });

    test("GET /stock-opname is the opname list and the Warehouse detail keeps opname_tolerance_pct", async () => {
        const list = await call("GET", base, tokens.reader);
        const detail = await json(await call("GET", `/api/app/warehouse/${WH}a`, tokens.reader));

        expect(list.status).toBe(200);
        expect((await json(list)).data).toHaveProperty("items");
        expect(ResponseWarehouseSchema.safeParse(detail.data).success).toBe(true);
        expect(detail.data.opname_tolerance_pct).toBe(0);
    });
});

describe("count, decision, and tolerance routes (end to end)", () => {
    const itemIds = async (slug: string, token: string) => {
        const res = await json(await call("GET", `${base}/${slug}/items?take=100`, token));
        return res.data.items as Array<{ id: string; entity_type: "FG" | "RM"; code: string }>;
    };
    const countAll = (slug: string, token: string, items: Array<{ id: string; entity_type: "FG" | "RM" }>, qty: number) =>
        call("PUT", `${base}/${slug}/counts`, token, { items: items.map((item) => ({ item_id: item.id, entity_type: item.entity_type, counted_qty: qty })) });

    test("runs a plan through start, blind count, finish, approval, and posting with one activity log row per write", async () => {
        const { body } = await legacyPlan();
        const slug = body.data.slug as string;
        const number = body.data.document_number as string;

        const started = await call("POST", `${base}/${slug}/start`, tokens.pj, {});
        expect(started.status).toBe(200);
        expect((await json(started)).data).toMatchObject({ status: "COUNTING", count_round: 1 });
        expect(await logCount(people.pj, `${number}: mulai hitung`)).toBe(1);

        // Blind count (AC14, AB6): no system quantity, difference, percent, or result in any response.
        const detailBody = await json(await call("GET", `${base}/${slug}`, tokens.pj));
        const itemsBody = await json(await call("GET", `${base}/${slug}/items`, tokens.pj));
        expect(detailBody.data.summary).toMatchObject({ outside_count: null, accuracy_pct: null });
        for (const item of itemsBody.data.items) {
            expect(ResponseStockOpnameItemSchema.safeParse(item).success).toBe(true);
            expect([item.system_qty, item.difference, item.difference_pct, item.within_tolerance]).toEqual([null, null, null, null]);
        }
        const template = await call("GET", `${base}/${slug}/count-template`, tokens.pj);
        expect(template.status).toBe(200);
        expect(template.headers.get("content-type")).toContain("text/csv");
        expect(template.headers.get("cache-control")).toBe("no-store");
        const templateText = await template.text();
        expect(templateText).toContain("sku,counted_qty");
        expect(templateText).toContain("SORR-F1,");

        // Another Account with the write key is not the PJ (AC10, AB7).
        const items = await itemIds(slug, tokens.pj);
        expect((await countAll(slug, tokens.planner, items, 5)).status).toBe(403);
        const form = new FormData();
        form.set("file", new File(["sku,counted_qty\r\nSORR-F1,5"], "c.csv", { type: "text/csv" }));
        const forbidden = await app.request(`${base}/${slug}/counts/preview`, { method: "POST", headers: { Authorization: `Bearer ${tokens.planner}` }, body: form });
        expect(forbidden.status).toBe(403);

        const previewForm = new FormData();
        previewForm.set("file", new File(["sku,counted_qty\r\nSORR-F1,5\r\nNOPE,1"], "c.csv", { type: "text/csv" }));
        const preview = await app.request(`${base}/${slug}/counts/preview`, { method: "POST", headers: { Authorization: `Bearer ${tokens.pj}` }, body: previewForm });
        const previewBody = await json(preview);
        expect(preview.status).toBe(200);
        expect(ResponseStockOpnameCountsPreviewSchema.safeParse(previewBody.data).success).toBe(true);
        expect(previewBody.data).toMatchObject({ valid_count: 1, rejected: [{ code: "NOPE" }] });
        expect(await logCount(people.pj, `${number}: simpan hitungan`)).toBe(0);

        expect((await countAll(slug, tokens.pj, items, 5)).status).toBe(200);
        expect(await logCount(people.pj, `${number}: simpan hitungan`)).toBe(1);

        const finished = await json(await call("POST", `${base}/${slug}/finish`, tokens.pj, {}));
        expect(finished.data.status).toBe("WAITING_APPROVAL");
        expect(await logCount(people.pj, `${number}: selesai hitung`)).toBe(1);

        // The PJ posts nothing while it waits (AC25), and never approves its own opname (AC26, AB5).
        expect((await call("POST", `${base}/${slug}/post`, tokens.pj, { idempotency_key: key() })).status).toBe(409);
        expect((await call("POST", `${base}/${slug}/approve`, tokens.pj, { idempotency_key: key() })).status).toBe(403);

        const approveKey = key();
        const approved = await call("POST", `${base}/${slug}/approve`, tokens.approver, { idempotency_key: approveKey });
        const approvedBody = await json(approved);
        expect(approved.status).toBe(200);
        expect(ResponsePostStockOpnameSchema.safeParse(approvedBody.data).success).toBe(true);
        expect(approvedBody.data).toMatchObject({ status: "POSTED", replayed: false });
        expect(approvedBody.data.decisions).toMatchObject([{ type: "APPROVE" }]);

        const replay = await json(await call("POST", `${base}/${slug}/approve`, tokens.approver, { idempotency_key: approveKey }));
        expect(replay.data.replayed).toBe(true);
        expect(await logCount(people.approver, `${number}: disetujui dan diposting`)).toBe(1);
        const row = await prisma.stockOpname.findUniqueOrThrow({ where: { slug } });
        expect(await prisma.stockMovement.count({ where: { posting_group_id: row.posting_group_id ?? "none" } })).toBe(items.length);
    });

    test("the PJ posts a COUNTED opname, a replay writes no second log, and a new key answers 409 (AC24, AC37)", async () => {
        const { body } = await legacyPlan();
        const slug = body.data.slug as string;
        await call("POST", `${base}/${slug}/start`, tokens.pj, {});
        const items = await itemIds(slug, tokens.pj);
        await countAll(slug, tokens.pj, items, 0);
        const finished = await json(await call("POST", `${base}/${slug}/finish`, tokens.pj, {}));
        expect(finished.data.status).toBe("COUNTED");
        const postKey = key();

        const posted = await call("POST", `${base}/${slug}/post`, tokens.pj, { idempotency_key: postKey });
        const replay = await json(await call("POST", `${base}/${slug}/post`, tokens.pj, { idempotency_key: postKey }));
        const another = await call("POST", `${base}/${slug}/post`, tokens.pj, { idempotency_key: key() });

        expect(posted.status).toBe(200);
        expect(replay.data.replayed).toBe(true);
        expect(another.status).toBe(409);
        expect(await logCount(people.pj, `${body.data.document_number}: diposting`)).toBe(1);
    });

    test("return and cancel write one log row each", async () => {
        const { body } = await legacyPlan();
        const slug = body.data.slug as string;
        const number = body.data.document_number as string;
        await prisma.stockOpname.update({ where: { slug }, data: { status: "WAITING_APPROVAL", count_month: new Date(`${period}-01T00:00:00.000Z`) } });

        const returned = await json(await call("POST", `${base}/${slug}/return`, tokens.approver, { note: "Hitung ulang" }));
        expect(returned.data).toMatchObject({ status: "COUNTING", count_round: 2 });
        expect((await call("POST", `${base}/${slug}/return`, tokens.approver, { note: " " })).status).toBe(422);
        const cancelled = await json(await call("POST", `${base}/${slug}/cancel`, tokens.pj, { reason: "Salah rencana" }));

        expect(cancelled.data).toMatchObject({ status: "CANCELLED", cancel_reason: "Salah rencana" });
        expect(await logCount(people.approver, `${number}: dikembalikan`)).toBe(1);
        expect(await logCount(people.pj, `${number}: dibatalkan`)).toBe(1);
    });

    test("an opname cancelled before its first finish keeps system quantity, difference, percent, and accuracy hidden (AC40)", async () => {
        const { body } = await legacyPlan();
        const slug = body.data.slug as string;
        await call("POST", `${base}/${slug}/start`, tokens.pj, {});
        const items = await itemIds(slug, tokens.pj);
        expect((await countAll(slug, tokens.pj, items, 7)).status).toBe(200);

        const cancelled = await call("POST", `${base}/${slug}/cancel`, tokens.pj, { reason: "Salah hitung" });
        const detail = await json(await call("GET", `${base}/${slug}`, tokens.pj));
        const list = await json(await call("GET", `${base}/${slug}/items`, tokens.pj));

        expect(cancelled.status).toBe(200);
        expect(detail.data).toMatchObject({ status: "CANCELLED", summary: { outside_count: null, accuracy_pct: null } });
        expect(list.data.items.length).toBeGreaterThan(0);
        for (const item of list.data.items) {
            expect(item.counted_qty).toBe(7);
            expect([item.system_qty, item.difference, item.difference_pct, item.within_tolerance]).toEqual([null, null, null, null]);
        }
        expect(JSON.stringify(detail.data)).not.toContain("system_qty");
    });

    test("an unknown field in a count body, a strict start body, and a missing idempotency key answer 422 (AB1)", async () => {
        const { body } = await createPlan();
        const slug = body.data.slug as string;

        expect((await call("PUT", `${base}/${slug}/counts`, tokens.pj, { items: [{ item_id: crypto.randomUUID(), entity_type: "FG", counted_qty: 1, system_qty: 9 }] })).status).toBe(422);
        expect((await call("POST", `${base}/${slug}/start`, tokens.pj, { status: "POSTED" })).status).toBe(422);
        expect((await call("POST", `${base}/${slug}/post`, tokens.pj, {})).status).toBe(422);
        expect((await call("POST", `${base}/${slug}/finish`, tokens.pj, { tolerance_pct: 99 })).status).toBe(422);
    });

    test("the tolerance route needs the tolerance key (AC33, AB9), logs, and keeps the tolerance out of a plan body", async () => {
        const denied = await call("PUT", `/api/app/warehouse/${WH}a/opname-tolerance`, tokens.approver, { opname_tolerance_pct: 5 });
        const changed = await call("PUT", `/api/app/warehouse/${WH}a/opname-tolerance`, tokens.tolerance, { opname_tolerance_pct: 5 });
        const outside = await call("PUT", `/api/app/warehouse/${WH}a/opname-tolerance`, tokens.tolerance, { opname_tolerance_pct: 101 });
        const strict = await call("PUT", `/api/app/warehouse/${WH}a/opname-tolerance`, tokens.tolerance, { opname_tolerance_pct: 5, status: "x" });
        const scopedOut = await call("PUT", `/api/app/warehouse/${ids.qcSlug}/opname-tolerance`, tokens.tolerance, { opname_tolerance_pct: 5 });

        expect(denied.status).toBe(403);
        expect(changed.status).toBe(200);
        expect((await json(changed)).data.opname_tolerance_pct).toBe(5);
        expect(outside.status).toBe(422);
        expect(strict.status).toBe(422);
        expect(scopedOut.status).toBe(400);
        expect(await logCount(people.tolerance, `Warehouse #${WH}a: toleransi opname 5%`)).toBe(1);
    });

    test("a CSV upload over 1 MB answers 413 before the parser runs, and an in-limit upload passes (S06)", async () => {
        const { body } = await legacyPlan();
        const slug = body.data.slug as string;
        await call("POST", `${base}/${slug}/start`, tokens.pj, {});
        const send = (size: number) => {
          const form = new FormData();
          form.set("file", new File(["code,name,entity_type,counted_qty\r\n", size === 0 ? "SORR-F1,x,FG,1" : "a".repeat(size)], "big.csv", { type: "text/csv" }));
          return app.request(`${base}/${slug}/counts/preview`, { method: "POST", headers: { Authorization: `Bearer ${tokens.pj}` }, body: form });
        };

        expect((await send(1_300_000)).status).toBe(413);
        expect((await send(1_048_576)).status).toBe(413);
        expect((await send(0)).status).toBe(200);
    });
});

describe("ITEM count, add item, and correction routes (S7c2)", () => {
    const itemOf = async (sku: string, type: "FG" | "RM" = "FG") => newItem(type, `${ITEM_SKU}${sku}`, `Route ${sku}`);

    // An ITEM opname in `status` with PJ `people.pj`; each line is counted, and has its initial count once the first count ended.
    async function itemOpname(status: "COUNTING" | "COUNTED" | "WAITING_APPROVAL", options: { round?: number; tolerance?: number; itemId?: string } = {}) {
        const a = options.itemId ?? await itemOf("a");
        const done = status !== "COUNTING" || (options.round ?? 1) > 1;
        const opname = await createItemOpnameRow({
            warehouseId: ids.wh, pjId: people.pj.id, status, tolerance: options.tolerance ?? 5, countRound: options.round ?? 1, finishedAt: done ? new Date() : null,
            lines: [{ itemId: a, itemType: "FG", systemQty: 10, countedQty: 8, initialCountedQty: done ? 8 : null }],
        });
        const line = await prisma.stockOpnameItem.findFirstOrThrow({ where: { stock_opname_id: opname.id } });
        return { opname, lineId: line.id, itemId: a };
    }
    const correctBody = (lineId: string, over: Record<string, unknown> = {}) =>
        ({ idempotency_key: key(), reason: "Hitung ulang rak A", items: [{ line_id: lineId, counted_qty: 10 }], ...over });

    test("runs an ITEM plan through start, count, finish, then AC115 correction, add item (AC34), and the history", async () => {
        const a = await itemOf("e2e-a");
        await postStock(ids.wh, [{ itemId: a, itemType: "FG", delta: 10 }]);
        await prisma.warehouse.update({ where: { id: ids.wh }, data: { opname_tolerance_pct: 5 } });
        const { body } = await createPlan();
        const slug = body.data.slug as string;
        const number = body.data.document_number as string;
        expect((await call("POST", `${base}/${slug}/start`, tokens.pj, {})).status).toBe(200);
        const lines = (await json(await call("GET", `${base}/${slug}/items`, tokens.pj))).data.items as Array<{ id: string; sku: string }>;
        const mine = lines.find((line) => line.sku === `${ITEM_SKU}e2e-a`)!;

        const save = await call("PUT", `${base}/${slug}/counts`, tokens.pj, { items: lines.map((line) => ({ line_id: line.id, counted_qty: 8 })) });
        const finish = await call("POST", `${base}/${slug}/finish`, tokens.pj, {});
        const corrected = await call("POST", `${base}/${slug}/corrections`, tokens.pj, correctBody(mine.id));
        const history = await call("GET", `${base}/${slug}/corrections`, tokens.reader);

        expect(save.status).toBe(200);
        expect(finish.status).toBe(200);
        expect((await json(finish)).data.status).toBe("WAITING_APPROVAL");
        expect(corrected.status).toBe(201);
        expect((await json(corrected)).data).toMatchObject({ status: "COUNTED", replayed: false, corrections: [{ before_qty: 8, corrected_qty: 10, reason: "Hitung ulang rak A", sku: `${ITEM_SKU}e2e-a` }] });
        const items = (await json(await call("GET", `${base}/${slug}/items`, tokens.pj))).data.items as Array<{ sku: string }>;
        expect(items.find((line) => line.sku === `${ITEM_SKU}e2e-a`)).toMatchObject({ counted_qty: 10, initial_counted_qty: 8, within_tolerance: true });
        const page = (await json(history)).data;
        expect(history.status).toBe(200);
        expect(ResponseStockOpnameCorrectionListSchema.safeParse(page).success).toBe(true);
        expect(page).toMatchObject({ total: 1, items: [{ before_qty: 8, corrected_qty: 10, actor: { id: people.pj.id } }] });
        expect(await logCount(people.pj, `${number}: koreksi hitungan`)).toBe(1);
        expect(await logCount(people.pj, `${number}: selesai hitung`)).toBe(1);
    });

    test("POST corrections: no reason or a blank reason is 422 on reason, an unchanged line 422, POSTED 409, a non-PJ 403", async () => {
        const { opname, lineId } = await itemOpname("WAITING_APPROVAL");
        const url = `${base}/${opname.slug}/corrections`;

        const missing = await call("POST", url, tokens.pj, { idempotency_key: key(), items: [{ line_id: lineId, counted_qty: 10 }] });
        const blank = await call("POST", url, tokens.pj, correctBody(lineId, { reason: "   " }));
        const unchanged = await call("POST", url, tokens.pj, correctBody(lineId, { items: [{ line_id: lineId, counted_qty: 8 }] }));
        const notPj = await call("POST", url, tokens.planner, correctBody(lineId));
        const strict = await call("POST", url, tokens.pj, correctBody(lineId, { status: "COUNTED" }));
        await prisma.stockOpname.update({ where: { id: opname.id }, data: { status: "POSTED" } });
        const posted = await call("POST", url, tokens.pj, correctBody(lineId));

        expect([missing.status, blank.status, unchanged.status, strict.status]).toEqual([422, 422, 422, 422]);
        expect(JSON.stringify((await json(missing)).details)).toContain("reason");
        expect(JSON.stringify((await json(blank)).details)).toContain("reason");
        expect(notPj.status).toBe(403);
        expect(posted.status).toBe(409);
        expect((await json(posted)).code).toBe("STOCK_OPNAME_STATUS_CONFLICT");
        expect(await prisma.stockOpnameCountCorrection.count({ where: { stock_opname_id: opname.id } })).toBe(0);
    });

    test("POST corrections: 201 then a replay answers 200 with replayed true and no second log; another payload is 409", async () => {
        const { opname, lineId } = await itemOpname("WAITING_APPROVAL");
        const url = `${base}/${opname.slug}/corrections`;
        const data = correctBody(lineId);

        const first = await call("POST", url, tokens.pj, data);
        const replay = await call("POST", url, tokens.pj, data);
        const conflict = await call("POST", url, tokens.pj, { ...data, reason: "Alasan lain" });

        expect(first.status).toBe(201);
        const firstBody = await json(first);
        expect(ResponseStockOpnameCorrectionsSchema.safeParse(firstBody.data).success).toBe(true);
        expect(firstBody.data).toMatchObject({ status: "COUNTED", replayed: false });
        expect(replay.status).toBe(200);
        const replayBody = await json(replay);
        expect(replayBody.data).toMatchObject({ replayed: true, status: "COUNTED" });
        expect(replayBody.data.corrections[0].id).toBe(firstBody.data.corrections[0].id);
        expect(conflict.status).toBe(409);
        expect((await json(conflict)).code).toBe("IDEMPOTENCY_CONFLICT");
        expect(await logCount(people.pj, `${opname.document_number}: koreksi hitungan`)).toBe(1);
    });

    test("GET corrections is paged, needs only the read key, and is empty while the result is hidden", async () => {
        const { opname, lineId } = await itemOpname("WAITING_APPROVAL");
        await call("POST", `${base}/${opname.slug}/corrections`, tokens.pj, correctBody(lineId));

        const ok = await json(await call("GET", `${base}/${opname.slug}/corrections?take=1&page=1`, tokens.reader));
        const tooBig = await call("GET", `${base}/${opname.slug}/corrections?take=501`, tokens.reader);
        await prisma.stockOpname.update({ where: { id: opname.id }, data: { status: "COUNTING", count_round: 1, finished_at: null } });
        const hidden = await json(await call("GET", `${base}/${opname.slug}/corrections`, tokens.reader));

        expect(ok.data).toMatchObject({ total: 1, page: 1, take: 1 });
        expect(ok.data.items).toHaveLength(1);
        expect(tooBig.status).toBe(422);
        expect(hidden.data).toMatchObject({ total: 0, items: [] });
        expect((await call("GET", `${base}/${opname.slug}/corrections`, tokens.scoped)).status).toBe(404);
    });

    test("POST items adds a line (AC34), logs once, and a replay answers 200 replayed true without a second line or log", async () => {
        const { opname } = await itemOpname("COUNTED");
        const gg = await itemOf("gg", "RM");
        const data = { idempotency_key: key(), item_id: gg, counted_qty: 20 };
        const url = `${base}/${opname.slug}/items`;

        const first = await call("POST", url, tokens.pj, data);
        const replay = await call("POST", url, tokens.pj, data);

        expect(first.status).toBe(201);
        const firstBody = await json(first);
        expect(ResponseAddStockOpnameItemSchema.safeParse(firstBody.data).success).toBe(true);
        expect(firstBody.data).toMatchObject({ status: "WAITING_APPROVAL", replayed: false, item: { sku: `${ITEM_SKU}gg`, system_qty: 0, counted_qty: 20, within_tolerance: false } });
        expect(replay.status).toBe(200);
        expect((await json(replay)).data).toMatchObject({ replayed: true, item: { id: firstBody.data.item.id } });
        expect(await prisma.stockOpnameItem.count({ where: { stock_opname_id: opname.id } })).toBe(2);
        expect(await logCount(people.pj, `${opname.document_number}: tambah barang`)).toBe(1);
    });

    // T15 F2 (S26, L139): the SKU is item master text. A line break in it never reaches the activity line.
    test("POST items: a SKU with a line break and a tab is stored in the activity line without control characters (T15 F2)", async () => {
        const { opname } = await itemOpname("COUNTED");
        const forged = await itemOf("forge", "RM");
        await prisma.item.update({ where: { id: forged }, data: { sku: `${ITEM_SKU}forge\nFORGED\tLINE` } });

        const res = await call("POST", `${base}/${opname.slug}/items`, tokens.pj, { idempotency_key: key(), item_id: forged, counted_qty: 4 });

        expect(res.status).toBe(201);
        const logs = await prisma.loggingActivity.findMany({ where: { email: people.pj.email, description: { contains: `${opname.document_number}: tambah barang` } } });
        expect(logs.map((row) => row.description)).toEqual([`Stock Opname ${opname.document_number}: tambah barang ${ITEM_SKU}forgeFORGEDLINE`]);
    });

    // T15 F3 (S06, S22): the largest valid body is far below 128 KiB. A larger body is refused with 413 before it is parsed.
    test("PUT counts, POST items, and POST corrections answer 413 for a body above 128 KiB, after the key check (T15 F3)", async () => {
        const { opname, lineId } = await itemOpname("COUNTING");
        const big = "x".repeat(200 * 1024);
        const sent = [
            await call("PUT", `${base}/${opname.slug}/counts`, tokens.pj, { items: [{ line_id: lineId, counted_qty: 1 }], reason: big }),
            await call("POST", `${base}/${opname.slug}/items`, tokens.pj, { idempotency_key: key(), item_id: crypto.randomUUID(), counted_qty: 1, note: big }),
            await call("POST", `${base}/${opname.slug}/corrections`, tokens.pj, correctBody(lineId, { reason: big })),
        ];
        const noKey = await call("PUT", `${base}/${opname.slug}/counts`, tokens.none, { reason: big });

        expect(sent.map((res) => res.status)).toEqual([413, 413, 413]);
        expect((await json(sent[0]!)).message).toContain("128 KB");
        expect(noKey.status).toBe(403);
    });

    test("POST items: a listed item 409 STOCK_OPNAME_ITEM_EXISTS,a trashed item 400, a missing count 422, a non-PJ 403", async () => {
        const { opname, itemId } = await itemOpname("COUNTED");
        const trashed = await itemOf("trashed");
        await trashItem(trashed);
        const url = `${base}/${opname.slug}/items`;
        const body = (item: string, extra: Record<string, unknown> = {}) => ({ idempotency_key: key(), item_id: item, counted_qty: 3, ...extra });

        const exists = await call("POST", url, tokens.pj, body(itemId));
        const invalid = await call("POST", url, tokens.pj, body(trashed));
        const noCount = await call("POST", url, tokens.pj, { idempotency_key: key(), item_id: itemId });
        const strict = await call("POST", url, tokens.pj, body(itemId, { system_qty: 5 }));
        const notPj = await call("POST", url, tokens.planner, body(await itemOf("fresh")));

        expect(exists.status).toBe(409);
        expect((await json(exists)).code).toBe("STOCK_OPNAME_ITEM_EXISTS");
        expect(invalid.status).toBe(400);
        expect((await json(invalid)).code).toBe("STOCK_OPNAME_ITEM_INVALID");
        expect(noCount.status).toBe(422);
        expect(strict.status).toBe(422);
        expect(notPj.status).toBe(403);
        expect(await prisma.stockOpnameItem.count({ where: { stock_opname_id: opname.id } })).toBe(1);
    });

    test("GET item-options masks cutoff_good_qty while the result is hidden and needs the write key", async () => {
        // Stock first: an active opname freezes the Warehouse.
        const fresh = await itemOf("fresh", "RM");
        await postStock(ids.wh, [{ itemId: fresh, itemType: "RM", delta: 6 }]);
        const hidden = await itemOpname("COUNTING");
        const url = (slug: string) => `${base}/${slug}/item-options?search=${ITEM_SKU}`;

        const first = await call("GET", url(hidden.opname.slug), tokens.pj);
        const firstBody = await json(first);
        await prisma.stockOpname.update({ where: { id: hidden.opname.id }, data: { status: "COUNTED", finished_at: new Date() } });
        const shown = await json(await call("GET", url(hidden.opname.slug), tokens.pj));

        expect(first.status).toBe(200);
        expect(firstBody.data.every((option: unknown) => ResponseStockOpnameItemOptionSchema.safeParse(option).success)).toBe(true);
        expect(firstBody.data.map((option: { sku: string }) => option.sku)).toEqual([`${ITEM_SKU}fresh`]);
        expect(firstBody.data[0].cutoff_good_qty).toBeNull();
        expect(shown.data[0].cutoff_good_qty).toBe(6);
        expect((await call("GET", url(hidden.opname.slug), tokens.reader)).status).toBe(403);
        expect((await call("GET", `${base}/${hidden.opname.slug}/item-options?take=101`, tokens.pj)).status).toBe(422);
    });

    test("PUT counts in a returned round: a changed counted line needs reason and idempotency_key (422), then 200 with the key", async () => {
        const { opname, lineId } = await itemOpname("COUNTING", { round: 2 });
        const url = `${base}/${opname.slug}/counts`;
        const items = [{ line_id: lineId, counted_qty: 10 }];

        const noReason = await call("PUT", url, tokens.pj, { items });
        const noKey = await call("PUT", url, tokens.pj, { items, reason: "Hitung ulang" });
        const ok = await call("PUT", url, tokens.pj, { items, reason: "Hitung ulang", idempotency_key: key() });
        const legacyBody = await call("PUT", url, tokens.pj, { items: [{ item_id: lineId, entity_type: "FG", counted_qty: 1 }] });

        expect([noReason.status, noKey.status]).toEqual([422, 422]);
        expect(JSON.stringify((await json(noReason)).details)).toContain("reason");
        expect(JSON.stringify((await json(noKey)).details)).toContain("idempotency_key");
        expect(ok.status).toBe(200);
        expect(legacyBody.status).toBe(422);
        expect(await prisma.stockOpnameCountCorrection.count({ where: { stock_opname_id: opname.id } })).toBe(1);
    });

    test("PUT counts: a replay of a correction save answers 200 and writes no second activity log (S11, B5-F1)", async () => {
        const { opname, lineId } = await itemOpname("COUNTING", { round: 2 });
        const url = `${base}/${opname.slug}/counts`;
        const data = { items: [{ line_id: lineId, counted_qty: 10 }], reason: "Hitung ulang", idempotency_key: key() };

        const first = await call("PUT", url, tokens.pj, data);
        const replay = await call("PUT", url, tokens.pj, data);

        expect([first.status, replay.status]).toEqual([200, 200]);
        expect(await prisma.stockOpnameCountCorrection.count({ where: { stock_opname_id: opname.id } })).toBe(1);
        expect(await logCount(people.pj, `${opname.document_number}: simpan hitungan`)).toBe(1);
    });

    test("POST approve and return of an ITEM opname: the PJ with the approve key approves it, cannot return it, and a user without the key gets 403 (BR60, AC116)", async () => {
        const a = await itemOf("dec-a");
        await postStock(ids.wh, [{ itemId: a, itemType: "FG", delta: 10 }]);
        const { opname } = await itemOpname("WAITING_APPROVAL", { tolerance: 5, itemId: a });

        const noKey = await call("POST", `${base}/${opname.slug}/approve`, tokens.planner, { idempotency_key: key() });
        const pjReturn = await call("POST", `${base}/${opname.slug}/return`, tokens.pj, { note: "Hitung ulang" });
        const approveKey = key();
        const approved = await call("POST", `${base}/${opname.slug}/approve`, tokens.pj, { idempotency_key: approveKey });
        const approvedBody = await json(approved);
        const replay = await json(await call("POST", `${base}/${opname.slug}/approve`, tokens.pj, { idempotency_key: approveKey }));

        expect(noKey.status).toBe(403);
        expect(pjReturn.status).toBe(403);
        expect(approved.status).toBe(200);
        expect(ResponsePostStockOpnameSchema.safeParse(approvedBody.data).success).toBe(true);
        expect(approvedBody.data).toMatchObject({ status: "POSTED", replayed: false, decisions: [{ type: "APPROVE", decided_by: { id: people.pj.id } }] });
        expect(replay.data.replayed).toBe(true);
        expect(await logCount(people.pj, `${opname.document_number}: disetujui dan diposting`)).toBe(1);
        const moved = await prisma.itemStockMovement.findMany({ where: { stock_opname_id: opname.id } });
        expect(moved.map((row) => [row.movement_type, row.qty.toNumber(), row.actor])).toEqual([["OUT", 2, people.pj.email]]);
    });

    test("ITEM-only routes answer 409 STOCK_OPNAME_DOMAIN_INVALID on a LEGACY opname", async () => {
        const row = await createPlanRow({ warehouseId: ids.wh, pjId: people.pj.id, status: "COUNTED" });

        const calls = [
            await call("GET", `${base}/${row.slug}/item-options`, tokens.pj),
            await call("POST", `${base}/${row.slug}/items`, tokens.pj, { idempotency_key: key(), item_id: crypto.randomUUID(), counted_qty: 1 }),
            await call("POST", `${base}/${row.slug}/corrections`, tokens.pj, correctBody(crypto.randomUUID())),
            await call("GET", `${base}/${row.slug}/corrections`, tokens.reader),
        ];

        expect(calls.map((res) => res.status)).toEqual([409, 409, 409, 409]);
        for (const res of calls) expect((await json(res)).code).toBe("STOCK_OPNAME_DOMAIN_INVALID");
    });
});

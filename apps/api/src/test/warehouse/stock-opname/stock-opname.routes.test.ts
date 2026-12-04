import { afterAll, afterEach, beforeAll, describe, expect, test } from "bun:test";
import app from "../../../app.js";
import prisma from "../../../config/prisma.js";
import { encryptAccess } from "../../../lib/paseto.js";
import {
    ResponsePostStockOpnameSchema, ResponseStockOpnameCountsPreviewSchema, ResponseStockOpnameItemSchema, ResponseStockOpnameListItemSchema,
    ResponseStockOpnamePjOptionSchema, ResponseStockOpnameSchema,
} from "@erp/shared/warehouse/stock-opname/stock-opname.schema";
import { ResponseWarehouseSchema } from "@erp/shared/warehouse/warehouse.schema";
import { TEST_STAFF_ID } from "../../setup.js";
import { jakartaToday } from "../../../modules/application/warehouse/stock-opname/stock-opname.shared.js";
import { PERM, cleanupOpnames, cleanupRbacFixtures, createPerson, createPlanRow, type Person } from "./fixtures.js";

const PREFIX = "sorr";
const WH = "sorr-wh-";
const ids = { wh: "", wh2: "", qc: "" };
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

async function clean() {
    await cleanupOpnames(WH);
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
    ids.qc = (await prisma.warehouse.create({ data: { slug: `${WH}qc`, name: "SORR QC", type: ["RAW_MATERIAL"], stock_role: "QC_INCOMING" } })).id;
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

    test("POST refuses a QC_INCOMING Warehouse with 400 (AC1) and a Warehouse outside the scope with 404 (AC2)", async () => {
        expect((await createPlan(tokens.planner, { warehouse_slug: `${WH}qc` })).res.status).toBe(400);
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
        const scopedOut = await call("PUT", `/api/app/warehouse/${WH}qc/opname-tolerance`, tokens.tolerance, { opname_tolerance_pct: 5 });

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

import { afterAll, afterEach, beforeAll, describe, expect, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import * as planServiceModule from "../../../modules/application/warehouse/stock-opname/plan/plan.service.js";
import type { WarehouseScope } from "../../../modules/application/warehouse/warehouse.shared.js";
import { ResponseStockOpnameListItemSchema, ResponseStockOpnameSchema, type RequestCreateStockOpnameDTO } from "@erp/shared/warehouse/stock-opname/stock-opname.schema";
import { PERM, actorOf, cleanupOpnames, cleanupRbacFixtures, createPerson, month, systemActor, type Person } from "./fixtures.js";

// These tests check the rows, the summary, and the detail fields. The system actor only adds `next_steps` to them;
// the my-tasks tests cover the steps and the `view` filter.
const planService = {
    ...planServiceModule,
    list: (query: Parameters<typeof planServiceModule.list>[0], scope: WarehouseScope) => planServiceModule.list(query, scope, systemActor),
    detail: (slug: string, scope: WarehouseScope) => planServiceModule.detail(slug, scope, systemActor),
};

const PREFIX = "sopl";
const WH = "sopl-wh-";
const all: WarehouseScope = { all: true };
const people = {} as Record<"planner" | "pj" | "otherPj" | "noWrite" | "wrongScope", Person>;
const ids = { gfg: "", gfg2: "", qc: "", fg1: "", fg2: "", fg3: "" };

async function clean() {
    await cleanupOpnames(WH);
    await prisma.warehouse.updateMany({ where: { slug: { startsWith: WH } }, data: { opname_tolerance_pct: 0 } });
    await prisma.stockDocumentSequence.deleteMany();
}

beforeAll(async () => {
    await cleanupRbacFixtures(PREFIX);
    await prisma.finishGood.deleteMany({ where: { code: { startsWith: "SOPL-" } } });
    await prisma.warehouse.deleteMany({ where: { slug: { startsWith: WH } } });
    ids.gfg = (await prisma.warehouse.create({ data: { slug: `${WH}gfg`, name: "SOPL GFG", type: ["FINISH_GOODS"] } })).id;
    ids.gfg2 = (await prisma.warehouse.create({ data: { slug: `${WH}gfg2`, name: "SOPL GFG2", type: ["FINISH_GOODS"] } })).id;
    await prisma.warehouse.create({ data: { slug: `${WH}gfg3`, name: "SOPL GFG3", type: ["FINISH_GOODS"] } });
    ids.qc = (await prisma.warehouse.create({ data: { slug: `${WH}qc`, name: "SOPL QC", type: ["RAW_MATERIAL"], stock_role: "QC_INCOMING" } })).id;
    ids.fg1 = (await prisma.finishGood.create({ data: { code: "SOPL-A", slug: "sopl-a", name: "Alpha" } })).id;
    ids.fg2 = (await prisma.finishGood.create({ data: { code: "SOPL-B", slug: "sopl-b", name: "Beta" } })).id;
    ids.fg3 = (await prisma.finishGood.create({ data: { code: "SOPL-C", slug: "sopl-c", name: "Gamma" } })).id;
    people.planner = await createPerson(PREFIX, "planner", ["warehouse:read", PERM.read, PERM.write]);
    people.pj = await createPerson(PREFIX, "pj", ["warehouse:read", PERM.read, PERM.write]);
    people.otherPj = await createPerson(PREFIX, "other", [`warehouse:read:${WH}gfg`, PERM.write]);
    people.noWrite = await createPerson(PREFIX, "nowrite", ["warehouse:read", PERM.read]);
    people.wrongScope = await createPerson(PREFIX, "wrong", [`warehouse:read:${WH}gfg2`, PERM.write]);
});

afterEach(clean);

afterAll(async () => {
    await clean();
    await prisma.finishGood.deleteMany({ where: { code: { startsWith: "SOPL-" } } });
    await prisma.warehouse.deleteMany({ where: { slug: { startsWith: WH } } });
    await cleanupRbacFixtures(PREFIX);
});

const input = (extra: Partial<RequestCreateStockOpnameDTO> = {}): RequestCreateStockOpnameDTO => ({
    warehouse_slug: `${WH}gfg`, scheduled_on: "2026-11-28", stock_period: "2026-11", pj_account_id: people.pj.id,
    idempotency_key: crypto.randomUUID(), ...extra,
});
const planner = () => actorOf(people.planner);
const create = (data = input(), scope: WarehouseScope = all) => planService.create(data, planner(), scope);

describe("plan create", () => {
    test("creates a PLANNED plan with the next SO number, the tolerance copy, and the PJ", async () => {
        await prisma.warehouse.update({ where: { id: ids.gfg }, data: { opname_tolerance_pct: "2.5" } });

        const { opname, replayed } = await create();

        expect(replayed).toBe(false);
        expect(ResponseStockOpnameSchema.safeParse(opname).success).toBe(true);
        expect(opname).toMatchObject({
            status: "PLANNED", scheduled_on: "2026-11-28", stock_period: "2026-11", count_month: null, count_round: 1,
            tolerance_pct: 2.5, warehouse: { slug: `${WH}gfg`, name: "SOPL GFG" }, pj: { id: people.pj.id },
            created_by: people.planner.email, started_at: null, posted_at: null, decisions: [],
            summary: { item_count: 0, counted_count: 0, outside_count: null, accuracy_pct: null },
        });
        expect(opname.document_number).toMatch(/^SO-\d{6}-00001$/);
        expect(opname.slug).toBe(opname.document_number.toLowerCase());
    });

    test("refuses a QC_INCOMING Warehouse with 400 and writes no plan (AC1)", async () => {
        await expect(create(input({ warehouse_slug: `${WH}qc` }))).rejects.toMatchObject({ statusCode: 400, code: "STOCK_OPNAME_WAREHOUSE_INVALID" });
        expect(await prisma.stockOpname.count({ where: { warehouse: { slug: { startsWith: WH } } } })).toBe(0);
    });

    test("refuses a deleted Warehouse with 400", async () => {
        await prisma.warehouse.update({ where: { id: ids.gfg2 }, data: { deleted_at: new Date() } });
        try {
            await expect(create(input({ warehouse_slug: `${WH}gfg2` }))).rejects.toMatchObject({ statusCode: 400, code: "STOCK_OPNAME_WAREHOUSE_INVALID" });
        } finally {
            await prisma.warehouse.update({ where: { id: ids.gfg2 }, data: { deleted_at: null } });
        }
    });

    test("answers 404 for a Warehouse outside the scope of the actor", async () => {
        const scope: WarehouseScope = { all: false, slugs: [`${WH}gfg2`] };

        await expect(create(input(), scope)).rejects.toMatchObject({ statusCode: 404 });
        await expect(create(input({ warehouse_slug: "sopl-wh-missing" }))).rejects.toMatchObject({ statusCode: 404 });
    });

    test("refuses a PJ without the write key or without the scope of the Warehouse with 422 (AC3)", async () => {
        for (const pj of [people.noWrite, people.wrongScope]) {
            await expect(create(input({ pj_account_id: pj.id }))).rejects.toMatchObject({ statusCode: 422, code: "STOCK_OPNAME_PJ_INVALID" });
        }
        await expect(create(input({ pj_account_id: crypto.randomUUID() }))).rejects.toMatchObject({ statusCode: 422, code: "STOCK_OPNAME_PJ_INVALID" });
        expect(await prisma.stockOpname.count({ where: { warehouse: { slug: { startsWith: WH } } } })).toBe(0);
    });

    test("accepts a PJ whose scoped key names the Warehouse and a system position as PJ", async () => {
        const scoped = await create(input({ pj_account_id: people.otherPj.id }));

        expect(scoped.opname.pj.id).toBe(people.otherPj.id);
        await expect(create(input({ pj_account_id: systemActor.id }))).resolves.toBeDefined();
    });

    test("refuses a period that is not the month of the schedule or the next one with 422 (AC4)", async () => {
        await expect(create(input({ stock_period: "2027-01" }))).rejects.toMatchObject({ statusCode: 422, code: "VALIDATION_ERROR" });
        await expect(create(input({ stock_period: "2026-10" }))).rejects.toMatchObject({ statusCode: 422 });
        await expect(create(input({ stock_period: "2026-12" }))).resolves.toBeDefined();
    });

    test("keeps the tolerance of the plan when the Warehouse setting changes (AC5)", async () => {
        await prisma.warehouse.update({ where: { id: ids.gfg }, data: { opname_tolerance_pct: "2" } });
        const { opname } = await create();

        await prisma.warehouse.update({ where: { id: ids.gfg }, data: { opname_tolerance_pct: "5" } });

        expect((await planService.detail(opname.slug, all)).tolerance_pct).toBe(2);
    });

    test("a new Warehouse has tolerance 0 (AC34)", async () => {
        const { opname } = await create();

        expect(opname.tolerance_pct).toBe(0);
    });
});

describe("plan create idempotency (S11)", () => {
    test("replays the first plan with replayed true and creates no second plan", async () => {
        const data = input();
        const first = await create(data);

        const second = await create(data);

        expect(second.replayed).toBe(true);
        expect(second.opname.slug).toBe(first.opname.slug);
        expect(await prisma.stockOpname.count({ where: { warehouse: { slug: { startsWith: WH } } } })).toBe(1);
    });

    test("answers 409 IDEMPOTENCY_CONFLICT for the same key with another payload", async () => {
        const data = input();
        await create(data);

        await expect(create({ ...data, scheduled_on: "2026-11-29" })).rejects.toMatchObject({ statusCode: 409, code: "IDEMPOTENCY_CONFLICT" });
    });

    test("answers 409 IDEMPOTENCY_CONFLICT for the same key from another actor", async () => {
        const data = input();
        await create(data);

        await expect(planService.create(data, actorOf(people.pj), all)).rejects.toMatchObject({ statusCode: 409, code: "IDEMPOTENCY_CONFLICT" });
    });

    test("applies the Warehouse scope before it answers a replay: 404 once the scope is gone (L3)", async () => {
    const data = input();
    await create(data);

    await expect(create(data, { all: false, slugs: [`${WH}gfg2`] })).rejects.toMatchObject({ statusCode: 404 });
    await expect(create(data)).resolves.toMatchObject({ replayed: true });
  });

  test("parallel identical calls create one plan and burn no number", async () => {
        const data = input();

        const results = await Promise.all(Array.from({ length: 4 }, () => create(data)));

        expect(results.filter((r) => !r.replayed)).toHaveLength(1);
        expect(new Set(results.map((r) => r.opname.slug)).size).toBe(1);
        expect(await prisma.stockOpname.count({ where: { warehouse: { slug: { startsWith: WH } } } })).toBe(1);
        expect((await create(input())).opname.document_number).toMatch(/-00002$/);
    });
});

describe("plan update", () => {
    test("edits date, period, and PJ of a planned plan", async () => {
        const { opname } = await create();

        const updated = await planService.update(opname.slug, { scheduled_on: "2026-12-02", stock_period: "2026-12", pj_account_id: people.otherPj.id }, planner(), all);

        expect(updated).toMatchObject({ scheduled_on: "2026-12-02", stock_period: "2026-12", pj: { id: people.otherPj.id }, status: "PLANNED", tolerance_pct: 0 });
    });

    test("checks a changed period against the stored date with 422 (AC4)", async () => {
        const { opname } = await create();

        await expect(planService.update(opname.slug, { stock_period: "2027-01" }, planner(), all)).rejects.toMatchObject({ statusCode: 422, code: "VALIDATION_ERROR" });
        await expect(planService.update(opname.slug, { scheduled_on: "2027-03-01" }, planner(), all)).rejects.toMatchObject({ statusCode: 422 });
    });

    test("refuses an invalid PJ with 422", async () => {
        const { opname } = await create();

        await expect(planService.update(opname.slug, { pj_account_id: people.noWrite.id }, planner(), all)).rejects.toMatchObject({ statusCode: 422, code: "STOCK_OPNAME_PJ_INVALID" });
    });

    test("answers 409 once the opname started (AC6)", async () => {
        const { opname } = await create();
        await prisma.stockOpname.update({ where: { slug: opname.slug }, data: { status: "COUNTING", count_month: month("2026-11") } });

        await expect(planService.update(opname.slug, { pj_account_id: people.otherPj.id }, planner(), all)).rejects.toMatchObject({ statusCode: 409, code: "STOCK_OPNAME_STATUS_CONFLICT" });
    });

    test("answers 404 outside the scope", async () => {
        const { opname } = await create();

        await expect(planService.update(opname.slug, { scheduled_on: "2026-11-29" }, planner(), { all: false, slugs: [`${WH}gfg2`] })).rejects.toMatchObject({ statusCode: 404 });
    });
});

describe("plan list and detail", () => {
    test("lists only the opnames in the scope, filters, and pages", async () => {
        const a = await create();
        await create(input({ warehouse_slug: `${WH}gfg2`, stock_period: "2026-12" }));
        await prisma.stockOpname.update({ where: { slug: a.opname.slug }, data: { status: "POSTED" } });
        const base = { page: 1, take: 25, sortBy: "updated_at", sortOrder: "desc" } as const;

        const scoped = await planService.list(base, { all: false, slugs: [`${WH}gfg`] });
        const posted = await planService.list({ ...base, status: "POSTED" }, all);
        const byPeriod = await planService.list({ ...base, stock_period: "2026-12" }, all);
        const bySearch = await planService.list({ ...base, search: a.opname.document_number.slice(3, 9) }, all);
        const byWarehouse = await planService.list({ ...base, warehouse: `${WH}gfg2` }, { all: false, slugs: [`${WH}gfg`] });
        const paged = await planService.list({ ...base, take: 1, page: 2 }, all);

        expect(scoped.items.map((i) => i.slug)).toEqual([a.opname.slug]);
        expect(posted.total).toBe(1);
        expect(byPeriod.items.map((i) => i.warehouse.slug)).toEqual([`${WH}gfg2`]);
        expect(bySearch.total).toBe(2);
        expect(byWarehouse.items).toEqual([]);
        expect(paged).toMatchObject({ total: 2, page: 2, take: 1 });
        expect(paged.items).toHaveLength(1);
    });

    test("lists the accuracy per row: null while planned or blind, a value once finished (BR16, BR10, AC23, AC40)", async () => {
        // One active opname per Warehouse (BR6): each COUNTING or COUNTED row gets its own.
        const seed = async (status: "COUNTING" | "COUNTED" | "CANCELLED", warehouse: string, data: { count_round?: number; finished_at?: Date } = {}) => {
            const { opname } = await create(input({ warehouse_slug: `${WH}${warehouse}` }));
            const row = await prisma.stockOpname.update({
                where: { slug: opname.slug },
                data: { status, count_month: month("2026-11"), count_round: 1, tolerance_pct: 2, ...data },
            });
            await prisma.stockOpnameItem.createMany({
                data: [
                    { stock_opname_id: row.id, entity_type: "FG", entity_id: ids.fg1, system_qty: 200, counted_qty: 196 },
                    { stock_opname_id: row.id, entity_type: "FG", entity_id: ids.fg2, system_qty: 50, counted_qty: 50 },
                    { stock_opname_id: row.id, entity_type: "FG", entity_id: ids.fg3, system_qty: 10, counted_qty: 10 },
                ],
            });
            return opname.slug;
        };
        const planned = (await create()).opname.slug;
        const blind = await seed("COUNTING", "gfg");
        const cancelledBlind = await seed("CANCELLED", "gfg");
        const finished = await seed("COUNTED", "gfg2");
        const returned = await seed("COUNTING", "gfg3", { count_round: 2, finished_at: new Date() });

        const page = await planService.list({ page: 1, take: 25, sortBy: "updated_at", sortOrder: "desc" }, all);
        expect(page.total).toBe(5);
        const accuracy = Object.fromEntries(page.items.map((item) => [item.slug, item.accuracy_pct]));

        expect(accuracy).toEqual({ [planned]: null, [blind]: null, [cancelledBlind]: null, [finished]: 66.67, [returned]: 66.67 });
        expect(ResponseStockOpnameListItemSchema.safeParse(page.items[0]).success).toBe(true);
    });

    test("detail answers 404 outside the scope and carries decisions", async () => {
        const { opname } = await create();
        await prisma.stockOpnameDecision.create({ data: { stock_opname_id: (await prisma.stockOpname.findUniqueOrThrow({ where: { slug: opname.slug } })).id, type: "RETURN", round: 1, note: "hitung ulang", decided_by_id: people.pj.id } });

        const detail = await planService.detail(opname.slug, all);

        expect(detail.decisions).toMatchObject([{ type: "RETURN", note: "hitung ulang", round: 1, decided_by: { id: people.pj.id } }]);
        await expect(planService.detail(opname.slug, { all: false, slugs: [`${WH}gfg2`] })).rejects.toMatchObject({ statusCode: 404 });
    });
});

describe("plan items (blind count, BR10)", () => {
    async function seedItems(status: "COUNTING" | "COUNTED", round = 1) {
        const { opname } = await create();
        const row = await prisma.stockOpname.update({
            where: { slug: opname.slug },
            data: { status, count_month: month("2026-11"), count_round: round, tolerance_pct: 2 },
        });
        await prisma.stockOpnameItem.createMany({
            data: [
                { stock_opname_id: row.id, entity_type: "FG", entity_id: ids.fg1, system_qty: 200, counted_qty: 196 },
                { stock_opname_id: row.id, entity_type: "FG", entity_id: ids.fg2, system_qty: 0, counted_qty: 5 },
            ],
        });
        return opname.slug;
    }
    const itemQuery = { page: 1, take: 100, sortBy: "code", sortOrder: "asc", uncounted_only: false, outside_only: false } as const;

    test("hides system quantity, difference, percent, and the result summary while the first count runs", async () => {
        const slug = await seedItems("COUNTING");

        const items = await planService.listItems(slug, itemQuery, all);
        const detail = await planService.detail(slug, all);

        expect(items.items).toMatchObject([
            { code: "SOPL-A", name: "Alpha", counted_qty: 196, system_qty: null, difference: null, difference_pct: null, within_tolerance: null },
            { code: "SOPL-B", counted_qty: 5, system_qty: null, difference: null, difference_pct: null, within_tolerance: null },
        ]);
        expect(detail.summary).toEqual({ item_count: 2, counted_count: 2, outside_count: null, accuracy_pct: null });
    });

    test("shows the result after a return (round 2) and when counted, with difference and tolerance", async () => {
        const slug = await seedItems("COUNTED");

        const items = await planService.listItems(slug, itemQuery, all);
        const detail = await planService.detail(slug, all);

        expect(items.items).toMatchObject([
            { code: "SOPL-A", system_qty: 200, difference: -4, difference_pct: -2, within_tolerance: true },
            { code: "SOPL-B", system_qty: 0, difference: 5, difference_pct: null, within_tolerance: false },
        ]);
        expect(detail.summary).toEqual({ item_count: 2, counted_count: 2, outside_count: 1, accuracy_pct: 0 });
        await prisma.stockOpname.update({ where: { slug }, data: { status: "CANCELLED" } });
        const second = await seedItems("COUNTING", 2);
        expect((await planService.listItems(second, itemQuery, all)).items[0]?.system_qty).toBe(200);
    });

    test("filters by search, uncounted_only, and outside_only, sorts, and pages", async () => {
        const slug = await seedItems("COUNTED");
        await prisma.stockOpnameItem.updateMany({ where: { entity_id: ids.fg2 }, data: { counted_qty: null } });

        expect((await planService.listItems(slug, { ...itemQuery, search: "alp" }, all)).items.map((i) => i.code)).toEqual(["SOPL-A"]);
        expect((await planService.listItems(slug, { ...itemQuery, uncounted_only: true }, all)).items.map((i) => i.code)).toEqual(["SOPL-B"]);
        expect((await planService.listItems(slug, { ...itemQuery, sortBy: "name", sortOrder: "desc" }, all)).items.map((i) => i.code)).toEqual(["SOPL-B", "SOPL-A"]);
        const paged = await planService.listItems(slug, { ...itemQuery, take: 1, page: 2 }, all);
        expect(paged).toMatchObject({ total: 2, page: 2, take: 1 });
        await prisma.stockOpnameItem.updateMany({ where: { entity_id: ids.fg2 }, data: { counted_qty: 5 } });
        expect((await planService.listItems(slug, { ...itemQuery, outside_only: true }, all)).items.map((i) => i.code)).toEqual(["SOPL-B"]);
        expect((await planService.listItems(slug, { ...itemQuery, sortBy: "difference_pct", sortOrder: "desc" }, all)).items.map((i) => i.code)).toEqual(["SOPL-B", "SOPL-A"]);
    });

    test("sorts the outside-only list by the requested key with a stable tie-breaker (S2 F4)", async () => {
        const slug = await seedItems("COUNTED");
        // Both items are outside the tolerance; the percent order (B -50, A +50) is the reverse of the code order.
        await prisma.stockOpnameItem.updateMany({ where: { entity_id: ids.fg1 }, data: { system_qty: 200, counted_qty: 300 } });
        await prisma.stockOpnameItem.updateMany({ where: { entity_id: ids.fg2 }, data: { system_qty: 10, counted_qty: 5 } });
        const codes = async (sortBy: "code" | "name" | "difference_pct", sortOrder: "asc" | "desc") =>
            (await planService.listItems(slug, { ...itemQuery, outside_only: true, sortBy, sortOrder }, all)).items.map((item) => item.code);

        expect(await codes("code", "asc")).toEqual(["SOPL-A", "SOPL-B"]);
        expect(await codes("code", "desc")).toEqual(["SOPL-B", "SOPL-A"]);
        expect(await codes("name", "desc")).toEqual(["SOPL-B", "SOPL-A"]);
        expect(await codes("difference_pct", "asc")).toEqual(["SOPL-B", "SOPL-A"]);
        expect(await codes("difference_pct", "desc")).toEqual(["SOPL-A", "SOPL-B"]);
    });

    test("keeps the result hidden for an opname cancelled before its first finish, and shows it once it was finished (BR10, L6)", async () => {
    const slug = await seedItems("COUNTING");
    await prisma.stockOpname.update({ where: { slug }, data: { status: "CANCELLED", cancelled_at: new Date(), cancel_reason: "x" } });

    const hiddenItems = await planService.listItems(slug, itemQuery, all);
    const hiddenDetail = await planService.detail(slug, all);

    expect(hiddenItems.items.every((item) => item.system_qty === null && item.difference === null && item.difference_pct === null && item.within_tolerance === null)).toBe(true);
    expect(hiddenDetail.summary).toMatchObject({ outside_count: null, accuracy_pct: null });
    await prisma.stockOpname.update({ where: { slug }, data: { finished_at: new Date() } });
    expect((await planService.listItems(slug, itemQuery, all)).items[0]?.system_qty).toBe(200);
    expect((await planService.detail(slug, all)).summary.outside_count).toBe(1);
  });

  test("pages and sorts by code and name: a page beyond the end still has the total (L1)", async () => {
    const slug = await seedItems("COUNTED");

    const page = await planService.listItems(slug, { ...itemQuery, take: 1, page: 2, sortBy: "name", sortOrder: "desc" }, all);
    const beyond = await planService.listItems(slug, { ...itemQuery, take: 1, page: 5 }, all);
    const percent = await planService.listItems(slug, { ...itemQuery, sortBy: "difference_pct", sortOrder: "desc" }, all);

    expect(page.items.map((i) => i.code)).toEqual(["SOPL-A"]);
    expect(page.total).toBe(2);
    expect(beyond).toMatchObject({ items: [], total: 2, page: 5 });
    expect(percent.items.map((i) => i.code)).toEqual(["SOPL-B", "SOPL-A"]);
  });

  test("escapes LIKE characters of the search text", async () => {
    const slug = await seedItems("COUNTED");

    expect((await planService.listItems(slug, { ...itemQuery, search: "%" }, all)).total).toBe(0);
    expect((await planService.listItems(slug, { ...itemQuery, search: "_" }, all)).total).toBe(0);
    expect((await planService.listItems(slug, { ...itemQuery, search: "sopl-" }, all)).total).toBe(2);
  });

  test("ignores outside_only while the result is hidden and answers 404 outside the scope", async () => {
        const slug = await seedItems("COUNTING");

        expect((await planService.listItems(slug, { ...itemQuery, outside_only: true }, all)).total).toBe(2);
        await expect(planService.listItems(slug, itemQuery, { all: false, slugs: [`${WH}gfg2`] })).rejects.toMatchObject({ statusCode: 404 });
    });
});

describe("plan PJ options", () => {
    test("lists only Accounts that can be PJ of the Warehouse (BR2), with search", async () => {
        const options = await planService.pjOptions({ warehouse: `${WH}gfg` }, all);
        const emails = options.map((o) => o.email);

        expect(emails).toContain(people.pj.email);
        expect(emails).toContain(people.otherPj.email);
        expect(emails).not.toContain(people.noWrite.email);
        expect(emails).not.toContain(people.wrongScope.email);
        expect(options.find((o) => o.id === people.pj.id)).toMatchObject({ name: "pj" });
        expect((await planService.pjOptions({ warehouse: `${WH}gfg`, search: "sopl-nowrite" }, all))).toEqual([]);
        expect((await planService.pjOptions({ warehouse: `${WH}gfg`, search: "sopl-pj" }, all)).map((o) => o.id)).toEqual([people.pj.id]);
    });

    test("answers 404 outside the scope and an empty list for a QC_INCOMING Warehouse", async () => {
        await expect(planService.pjOptions({ warehouse: `${WH}gfg` }, { all: false, slugs: [`${WH}gfg2`] })).rejects.toMatchObject({ statusCode: 404 });
        expect(await planService.pjOptions({ warehouse: `${WH}qc` }, all)).toEqual([]);
    });
});

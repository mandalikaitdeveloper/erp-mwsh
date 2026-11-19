import { afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import app from "../../../../app.js";
import prisma from "../../../../config/prisma.js";
import { encryptAccess } from "../../../../lib/paseto.js";
import { createDraft } from "../../../../modules/application/purchase/po/po.service.js";
import type { RequestUser } from "../../../../types/index.js";
import { TEST_STAFF_ID } from "../../../setup.js";
import { ResponsePurchaseReadyWorkOrderListSchema } from "@erp/shared/purchase/po/candidates/candidates.schema";

// T9: GET /purchase/po/candidates/ready (BR1, BR15, BR20, D10, S05). AC1, AC2, AC25, AC29, AC30, AB4.

const RUN = Date.now().toString(36).slice(-6);
const PREFIX = `rdy${RUN}`;
const ACTOR = "ready-route@test.local";
const MONTH = 6;
const YEAR = 2037;
const path = (query = "") => `/api/app/purchase/po/candidates/ready?month=${MONTH}&year=${YEAR}${query}`;
const auth = (token: string) => ({ Authorization: `Bearer ${token}` });
const system: RequestUser = { id: "system", role: "staff", perms: [], email: ACTOR, is_system: true };
const token = (perms: string[]) => encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms, is_system: false, email: ACTOR });
let localToken = "";
let localImportToken = "";
let allToken = "";
let noneToken = "";

type Fixture = { id: string; name: string; category: "LOCAL" | "IMPORT" | "FRAGRANCE"; qty: number; status?: "DRAFT" | "APPROVED"; deleted?: boolean };
const woIds = new Map<string, number>();

async function cleanup(): Promise<void> {
    const pos = await prisma.purchaseOrder.findMany({ where: { supplier: { code: { startsWith: PREFIX.toUpperCase() } } }, select: { id: true } });
    const poIds = pos.map((po) => po.id);
    await prisma.rMWorkOrderChange.deleteMany({ where: { rm_id: { startsWith: PREFIX } } });
    await prisma.pOWorkOrderAllocation.deleteMany({ where: { po_item: { po_id: { in: poIds } } } });
    await prisma.purchaseOrderItem.deleteMany({ where: { po_id: { in: poIds } } });
    await prisma.purchaseOrderPaymentTerm.deleteMany({ where: { po_id: { in: poIds } } });
    await prisma.purchaseOrderCharge.deleteMany({ where: { po_id: { in: poIds } } });
    await prisma.purchaseOrderChange.deleteMany({ where: { po_id: { in: poIds } } });
    await prisma.purchaseOrder.deleteMany({ where: { id: { in: poIds } } });
    await prisma.rMWorkOrder.deleteMany({ where: { rm_id: { startsWith: PREFIX } } });
    await prisma.supplierMaterial.deleteMany({ where: { raw_material_id: { startsWith: PREFIX } } });
    await prisma.rawMaterial.deleteMany({ where: { id: { startsWith: PREFIX } } });
    await prisma.supplier.deleteMany({ where: { code: { startsWith: PREFIX.toUpperCase() } } });
    await prisma.warehouse.deleteMany({ where: { slug: `${PREFIX}-wh` } });
}

async function seed(fixtures: Fixture[]): Promise<void> {
    for (const category of ["LOCAL", "IMPORT", "FRAGRANCE"] as const) {
        await prisma.supplier.create({
            data: {
                code: `${PREFIX.toUpperCase()}${category[0]}`, slug: `${PREFIX}-${category.toLowerCase()}`, name: `Supplier ${category} ${PREFIX}`,
                source: category === "IMPORT" ? "IMPORT" : "LOCAL", currency: "IDR", is_fragrance: category === "FRAGRANCE",
            },
        });
    }
    for (const fixture of fixtures) {
        const supplier = await prisma.supplier.findUniqueOrThrow({ where: { slug: `${PREFIX}-${fixture.category.toLowerCase()}` } });
        await prisma.rawMaterial.create({
            data: { id: fixture.id, slug: fixture.id, barcode: fixture.id, name: fixture.name, is_others: false, ...(fixture.deleted ? { deleted_at: new Date() } : {}) },
        });
        await prisma.supplierMaterial.create({ data: { supplier_id: supplier.id, currency: "IDR", raw_material_id: fixture.id, unit_price: 1000, min_buy: 1, lead_time: 7, is_preferred: true } });
        const wo = await prisma.rMWorkOrder.create({
            data: {
                rm_id: fixture.id, month: MONTH, year: YEAR, quantity: fixture.qty, status: fixture.status ?? "APPROVED",
                approved_by: ACTOR, approved_at: new Date(), created_by: ACTOR,
            },
        });
        woIds.set(fixture.id, wo.id);
    }
    await prisma.warehouse.create({ data: { slug: `${PREFIX}-wh`, name: `WH ${PREFIX}`, type: ["RAW_MATERIAL"], updated_by: ACTOR } });
}

async function read(tokenValue: string, query = "") {
    const response = await app.request(path(query), { headers: auth(tokenValue) });
    return { response, body: response.status === 200 ? ResponsePurchaseReadyWorkOrderListSchema.parse(((await response.json()) as { data: unknown }).data) : null };
}

beforeAll(async () => {
    localToken = await token(["purchase:po:local:read"]);
    localImportToken = await token(["purchase:po:local:read", "purchase:po:import:read"]);
    allToken = await token(["purchase:po:local:read", "purchase:po:import:read", "purchase:po:fragrance:read"]);
    noneToken = await token(["purchase:po:local:write"]);
});
beforeEach(cleanup);
afterEach(cleanup);

describe("GET /po/candidates/ready auth and validation", () => {
    test("401 without a token, 403 without a category read key", async () => {
        expect((await app.request(path())).status).toBe(401);
        expect((await app.request(path(), { headers: auth(noneToken) })).status).toBe(403);
    });

    test("400 for a page of 0, a take over 100, an unknown field, or a bad month", async () => {
        for (const query of ["&page=0", "&take=101", "&take=0", "&foo=1", "&category=NOPE"]) {
            expect((await app.request(path(query), { headers: auth(localToken) })).status).toBe(400);
        }
        expect((await app.request("/api/app/purchase/po/candidates/ready?month=13", { headers: auth(localToken) })).status).toBe(400);
    });

    // AB4: an explicit category the viewer cannot read is refused, not silently empty.
    test("403 for a category the viewer cannot read", async () => {
        await seed([{ id: `${PREFIX}-a`, name: "Alpha", category: "IMPORT", qty: 10 }]);

        expect((await app.request(path("&category=IMPORT"), { headers: auth(localToken) })).status).toBe(403);
    });
});

describe("GET /po/candidates/ready eligibility (BR1, AC1, AC2)", () => {
    test("lists approved Work Orders with quantity left and skips draft, deleted, and fully allocated ones", async () => {
        await seed([
            { id: `${PREFIX}-ok`, name: "Alpha ok", category: "LOCAL", qty: 100 },
            { id: `${PREFIX}-draft`, name: "Bravo draft", category: "LOCAL", qty: 100, status: "DRAFT" },
            { id: `${PREFIX}-gone`, name: "Charlie gone", category: "LOCAL", qty: 100, deleted: true },
            { id: `${PREFIX}-full`, name: "Delta full", category: "LOCAL", qty: 100 },
            { id: `${PREFIX}-part`, name: "Echo part", category: "LOCAL", qty: 100 },
        ]);
        for (const [id, qty] of [[`${PREFIX}-full`, 100], [`${PREFIX}-part`, 40]] as const) {
            await createDraft({
                supplier_slug: `${PREFIX}-local`, po_date: new Date(), destination_warehouse_slug: `${PREFIX}-wh`,
                items: [{ rm_slug: id, ordered_qty: qty, manual_qty: 0, unit_price: 1000, allocations: [{ work_order_id: woIds.get(id) ?? 0, allocated_qty: qty }] }],
            } as never, system, undefined, ACTOR);
        }

        const { body } = await read(localToken);

        expect(body?.items.map((row) => row.rm_slug)).toEqual([`${PREFIX}-ok`, `${PREFIX}-part`]);
        expect(body?.total).toBe(2);
        const part = body?.items.find((row) => row.rm_slug === `${PREFIX}-part`);
        expect(part).toMatchObject({ category: "LOCAL", approved_qty: 100, allocated_qty: 40, remaining_qty: 60, month: MONTH, year: YEAR, work_order_source: { kind: "GENERAL" } });
        expect(part?.work_order_id).toBe(woIds.get(`${PREFIX}-part`));
    });

    test("defaults to the current Jakarta business month and echoes the effective query", async () => {
        const now = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta", year: "numeric", month: "2-digit" }).format(new Date());
        const [year, month] = now.split("-").map(Number);
        const response = await app.request("/api/app/purchase/po/candidates/ready", { headers: auth(localToken) });

        expect(response.status).toBe(200);
        const body = ResponsePurchaseReadyWorkOrderListSchema.parse(((await response.json()) as { data: unknown }).data);
        expect(body.query).toMatchObject({ month, year, page: 1, take: 25 });
        expect(body).toMatchObject({ page: 1, take: 25 });
    });

    test("filters by material search with literal wildcards", async () => {
        await seed([
            { id: `${PREFIX}-a`, name: "Rose Absolute", category: "LOCAL", qty: 10 },
            { id: `${PREFIX}-b`, name: "Jasmine 100%", category: "LOCAL", qty: 10 },
            { id: `${PREFIX}-c`, name: "Jasmine 100x", category: "LOCAL", qty: 10 },
        ]);

        expect((await read(localToken, "&search=absolute")).body?.items.map((row) => row.rm_name)).toEqual(["Rose Absolute"]);
        expect((await read(localToken, `&search=${encodeURIComponent("100%")}`)).body?.items.map((row) => row.rm_name)).toEqual(["Jasmine 100%"]);
        expect((await read(localToken, `&search=${PREFIX}-c`)).body?.items.map((row) => row.rm_name)).toEqual(["Jasmine 100x"]);
    });
});

describe("GET /po/candidates/ready paging and category scope (D10, S05, AC29, AC30)", () => {
    const five: Fixture[] = ["Echo", "Alpha", "Delta", "Bravo", "Charlie"].map((name, index) => ({ id: `${PREFIX}-${index}`, name, category: "LOCAL" as const, qty: 10 }));

    test("pages in a stable order: material name, material id, then Work Order id", async () => {
        await seed(five);

        const names: string[] = [];
        for (const page of [1, 2, 3]) {
            const { body } = await read(localToken, `&take=2&page=${page}`);
            expect(body?.total).toBe(5);
            expect(body).toMatchObject({ page, take: 2 });
            names.push(...(body?.items.map((row) => row.rm_name) ?? []));
        }
        expect(names).toEqual(["Alpha", "Bravo", "Charlie", "Delta", "Echo"]);
        const beyond = await read(localToken, "&take=2&page=4");
        expect(beyond.body?.items).toEqual([]);
        expect(beyond.body?.total).toBe(5);
    });

    test("orders two Work Orders of one material by Work Order id", async () => {
        await seed([{ id: `${PREFIX}-a`, name: "Same", category: "LOCAL", qty: 10 }]);
        const second = await prisma.rMWorkOrder.create({ data: { rm_id: `${PREFIX}-a`, month: MONTH, year: YEAR, quantity: 5, status: "APPROVED", source: "DISCONTINUE", approved_by: ACTOR, approved_at: new Date(), created_by: ACTOR } });

        const { body } = await read(localToken);

        const ids = body?.items.map((row) => row.work_order_id) ?? [];
        expect(ids).toEqual([woIds.get(`${PREFIX}-a`) ?? 0, second.id]);
    });

    test("counts and pages only the viewer's authorized categories", async () => {
        await seed([
            { id: `${PREFIX}-l1`, name: "L1", category: "LOCAL", qty: 10 },
            { id: `${PREFIX}-l2`, name: "L2", category: "LOCAL", qty: 10 },
            { id: `${PREFIX}-i1`, name: "I1", category: "IMPORT", qty: 10 },
            { id: `${PREFIX}-f1`, name: "F1", category: "FRAGRANCE", qty: 10 },
        ]);

        const localOnly = await read(localToken);
        expect(localOnly.body?.total).toBe(2);
        expect(localOnly.body?.items.every((row) => row.category === "LOCAL")).toBe(true);

        const two = await read(localImportToken);
        expect(two.body?.total).toBe(3);
        expect(new Set(two.body?.items.map((row) => row.category))).toEqual(new Set(["LOCAL", "IMPORT"]));
        const pagedTwo = await read(localImportToken, "&take=1&page=3");
        expect(pagedTwo.body?.total).toBe(3);
        expect(pagedTwo.body?.items).toHaveLength(1);

        expect((await read(allToken)).body?.total).toBe(4);
        const picked = await read(allToken, "&category=IMPORT");
        expect(picked.body?.items.map((row) => row.rm_name)).toEqual(["I1"]);
        expect(picked.body?.total).toBe(1);
    });

    test("a fragrance supplier counts as FRAGRANCE whatever its source", async () => {
        await seed([{ id: `${PREFIX}-f1`, name: "F1", category: "FRAGRANCE", qty: 10 }]);
        await prisma.supplier.update({ where: { slug: `${PREFIX}-fragrance` }, data: { source: "IMPORT" } });

        expect((await read(localImportToken)).body?.total).toBe(0);
        expect((await read(allToken, "&category=FRAGRANCE")).body?.items.map((row) => row.category)).toEqual(["FRAGRANCE"]);
    });
});

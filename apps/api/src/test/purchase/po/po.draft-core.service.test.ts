import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test, setSystemTime } from "bun:test";
import { Client } from "pg";
import prisma from "../../../config/prisma.js";
import { createDraft, createManualDraft, detail, replaceDraft } from "../../../modules/application/purchase/po/po.service.js";
import { poItemFixture, type PoItemRef } from "./po-item.fixture.js";
import type { RequestUser } from "../../../types/index.js";
import { currentPeriodMonth } from "@erp/shared/lib/period-month";
import { cleanupUnitFixtures } from "../../forecast/sign-off/sign-off.fixtures.js";

// T19 (be-draft): the draft core service of docs/modules/purchase/draft-po-management (BR5, BR8, BR19; AC6, AC9, AC23 write part,
// AC25, AC34; AB1, AB9). The service takes the request of the draft schemas: no quantity, no price, and a line Priority are allowed.

const RUN = Date.now().toString(36).slice(-6);
const CODE = `DCS${RUN}`;
const fixture = poItemFixture(`${CODE}-`);
const ACTOR = "draft-core@test.local";
const system: RequestUser = { id: "system", role: "staff", perms: [], email: ACTOR, is_system: true };
const FIXED_NOW = new Date("2026-11-15T03:00:00.000Z");
const BUSINESS_PERIOD = currentPeriodMonth(FIXED_NOW);
const BUSINESS_YEAR = Number(BUSINESS_PERIOD.slice(0, 4));
const BUSINESS_MONTH = Number(BUSINESS_PERIOD.slice(5, 7));
const SUPPLIER_SLUG = `dcs-${RUN}`;
let rm: PoItemRef;
let supplierId = 0;
let workOrderId = 0;

async function cleanup(): Promise<void> {
    const poIds = (await prisma.purchaseOrder.findMany({ where: { supplier: { code: CODE } }, select: { id: true } })).map((po) => po.id);
    await prisma.purchaseCandidateDraftRequest.deleteMany({ where: { po_id: { in: poIds } } });
    await prisma.purchaseApproval.deleteMany({ where: { purchase_order_id: { in: poIds } } });
    await prisma.purchaseOrderChange.deleteMany({ where: { po_id: { in: poIds } } });
    await prisma.pOWorkOrderAllocation.deleteMany({ where: { po_item: { po_id: { in: poIds } } } });
    await prisma.purchaseOrderItem.deleteMany({ where: { po_id: { in: poIds } } });
    await prisma.purchaseOrderPaymentTerm.deleteMany({ where: { po_id: { in: poIds } } });
    await prisma.purchaseOrderCharge.deleteMany({ where: { po_id: { in: poIds } } });
    await prisma.purchaseOrder.deleteMany({ where: { id: { in: poIds } } });
    await fixture.cleanup();
    await prisma.supplier.deleteMany({ where: { code: CODE } });
}

beforeAll(() => { setSystemTime(FIXED_NOW); });
afterAll(async () => { setSystemTime(); await cleanup(); });
afterEach(async () => { await cleanupUnitFixtures(); });
beforeEach(async () => {
    await cleanup();
    const supplier = await prisma.supplier.create({ data: { code: CODE, slug: SUPPLIER_SLUG, name: `DCS ${RUN}`, source: "LOCAL", currency: "IDR" } });
    supplierId = supplier.id;
    rm = await fixture.createItem(`${CODE}-RM`);
    await fixture.linkSupplier(rm.id, supplierId, 1000);
    workOrderId = (await fixture.createWorkOrder(rm.id, BUSINESS_MONTH, BUSINESS_YEAR, 20_000)).id;
});

type LineInput = Record<string, unknown>;
const manualLine = (extra: LineInput = {}): LineInput => fixture.itemLine(rm, { ordered_qty: 5, manual_qty: 5, manual_reason: "Stok", unit_price: 1500, ...extra });
const woLine = (extra: LineInput = {}): LineInput => fixture.itemLine(rm, {
    ordered_qty: 10_000, manual_qty: 0, unit_price: 1500, allocations: [{ work_order_id: workOrderId, allocated_qty: 10_000 }], ...extra,
});
const body = (items: LineInput[], extra: Record<string, unknown> = {}) => ({ supplier_slug: SUPPLIER_SLUG, items, ...extra });
const create = (items: LineInput[], extra: Record<string, unknown> = {}) => createDraft(body(items, extra) as never, system, undefined, ACTOR);
const replace = (slug: string, version: number, items: LineInput[], extra: Record<string, unknown> = {}) =>
    replaceDraft(slug, { ...body(items, extra), expected_version: version } as never, system, undefined, ACTOR);
const storedLines = (slug: string) => prisma.purchaseOrderItem.findMany({
    where: { po: { slug } }, orderBy: { created_at: "asc" },
    select: { id: true, slug: true, ordered_qty: true, unit_price: true, manual_priority: true, allocations: { select: { allocated_qty: true } } },
});
const rejection = async (run: () => Promise<unknown>): Promise<Record<string, unknown>> => {
    try { await run(); } catch (error) { return error as Record<string, unknown>; }
    throw new Error("expected a rejection");
};

describe("AC9, BR8: a draft with 0 lines", () => {
    test("saves as a DRAFT without a PO number", async () => {
        const draft = await create([]);

        expect(draft).toMatchObject({ status: "DRAFT", po_number: null, version: 1 });
        expect(draft.items).toEqual([]);
        expect(await storedLines(draft.slug)).toEqual([]);
    });
});

describe("AC25, BR8: a line without quantity and price", () => {
    test("stores 0 and the gate reports items", async () => {
        const draft = await create([fixture.itemLine(rm, {})]);

        const [line] = await storedLines(draft.slug);
        expect(line?.ordered_qty.toNumber()).toBe(0);
        expect(line?.unit_price.toNumber()).toBe(0);
        expect(draft.po_number).toBeNull();
        expect((await detail(draft.slug, system)).completeness_missing).toContain("items");
    });

    test("an explicit null quantity and price store 0 too", async () => {
        const draft = await create([fixture.itemLine(rm, { ordered_qty: null, unit_price: null })]);

        const [line] = await storedLines(draft.slug);
        expect([line?.ordered_qty.toNumber(), line?.unit_price.toNumber()]).toEqual([0, 0]);
    });

    test("a line without an item answers a validation error on that row", async () => {
        const error = await rejection(() => create([manualLine(), { unit_id: rm.unitId, ordered_qty: 1, unit_price: 1 }]));

        expect(error).toMatchObject({ statusCode: 400 });
        expect(JSON.stringify(error.details)).toContain("item_id");
        expect(await prisma.purchaseOrder.count({ where: { supplier: { code: CODE } } })).toBe(0);
    });
});

describe("AC6, BR5: a WO line price change", () => {
    test("keeps the allocation 10,000 and the line total is 14,500,000", async () => {
        const draft = await create([woLine()]);

        const saved = await replace(draft.slug, draft.version, [woLine({ unit_price: 1450 })]);

        const [line] = await storedLines(draft.slug);
        expect(line?.allocations.map((row) => row.allocated_qty.toNumber())).toEqual([10_000]);
        expect(line?.unit_price.toNumber()).toBe(1450);
        expect(saved.items?.[0]?.line_total).toBe(14_500_000);
        expect(saved.version).toBe(2);
    });
});

describe("AC34, AB1, BR5: the Priority of a WO line", () => {
    test("a different Priority answers 409 PO_LINE_PRIORITY_LOCKED and nothing changes", async () => {
        const draft = await create([woLine()]);

        const error = await rejection(() => replace(draft.slug, draft.version, [woLine({ priority: "PRIORITY", unit_price: 1450 })]));

        expect(error).toMatchObject({ statusCode: 409, code: "PO_LINE_PRIORITY_LOCKED" });
        const [line] = await storedLines(draft.slug);
        expect(line?.unit_price.toNumber()).toBe(1500);
        expect((await prisma.purchaseOrder.findUniqueOrThrow({ where: { slug: draft.slug } })).version).toBe(1);
    });

    test("the same value passes and stores no manual_priority", async () => {
        const draft = await create([woLine()]);

        await replace(draft.slug, draft.version, [woLine({ priority: "NON_PRIORITY" })]);

        const [line] = await storedLines(draft.slug);
        expect(line?.manual_priority).toBeNull();
    });

    test("a create with a WO line and another Priority answers 409 and writes nothing", async () => {
        const error = await rejection(() => create([woLine({ priority: "PRIORITY" })]));

        expect(error).toMatchObject({ statusCode: 409, code: "PO_LINE_PRIORITY_LOCKED" });
        expect(await prisma.purchaseOrder.count({ where: { supplier: { code: CODE } } })).toBe(0);
    });
});

describe("AC23, BR19: the Priority of a manual line", () => {
    test("is NON_PRIORITY by default and PRIORITY when sent", async () => {
        const second = await fixture.createItem(`${CODE}-RM2`);
        await fixture.linkSupplier(second.id, supplierId, 1000);
        const draft = await create([manualLine(), fixture.itemLine(second, { ordered_qty: 3, manual_qty: 3, manual_reason: "Stok", unit_price: 1000, priority: "PRIORITY" })]);

        const lines = await storedLines(draft.slug);
        expect(lines.map((line) => line.manual_priority).sort()).toEqual(["NON_PRIORITY", "PRIORITY"]);
    });

    test("a replace changes it while the PO is a DRAFT", async () => {
        const draft = await create([manualLine({ priority: "PRIORITY" })]);

        await replace(draft.slug, draft.version, [manualLine({ priority: null })]);

        expect((await storedLines(draft.slug))[0]?.manual_priority).toBe("NON_PRIORITY");
    });
});

describe("AB9, BR8: sync_master_price on an empty price", () => {
    test.each([[null], [0], [undefined]])("price %p answers 400 on that row and the master price stays", async (price) => {
        const error = await rejection(() => create([manualLine({ unit_price: price, sync_master_price: true })]));

        expect(error).toMatchObject({ statusCode: 400 });
        expect(JSON.stringify(error.details)).toContain("unit_price");
        const link = await prisma.itemSupplier.findFirstOrThrow({ where: { item_id: rm.id, supplier_id: supplierId } });
        expect(link.unit_price.toNumber()).toBe(1000);
        expect(await prisma.purchaseOrder.count({ where: { supplier: { code: CODE } } })).toBe(0);
    });

    test("a sent price still syncs", async () => {
        await create([manualLine({ unit_price: 1200, sync_master_price: true })]);

        const link = await prisma.itemSupplier.findFirstOrThrow({ where: { item_id: rm.id, supplier_id: supplierId } });
        expect(link.unit_price.toNumber()).toBe(1200);
    });
});

describe("createManualDraft keeps the draft body", () => {
    test("accepts 0 lines with an idempotency key", async () => {
        const result = await createManualDraft({ ...body([]), idempotency_key: crypto.randomUUID() } as never, system, ACTOR);

        expect(result.data).toMatchObject({ status: "DRAFT", po_number: null });
    });
});

describe("L381: a replace that waits on the PO row lock", () => {
    test("gets 409 STALE_PURCHASE_ORDER_VERSION when another replace commits first", async () => {
        const draft = await create([manualLine()]);
        const holder = new Client({ connectionString: process.env.DATABASE_URL });
        await holder.connect();
        try {
            await holder.query("BEGIN");
            await holder.query("SELECT id FROM purchase_orders WHERE slug = $1 FOR UPDATE", [draft.slug]);
            const holderPid = (await holder.query<{ pid: number }>("SELECT pg_backend_pid() AS pid")).rows[0]!.pid;
            const waiting = replace(draft.slug, draft.version, [manualLine({ ordered_qty: 7, manual_qty: 7 })])
                .then(() => null, (error: unknown) => error as Record<string, unknown>);
            let blocked = false;
            for (let attempt = 0; attempt < 150 && !blocked; attempt += 1) {
                const rows = await holder.query<{ n: number }>("SELECT COUNT(*)::int AS n FROM pg_stat_activity WHERE $1 = ANY(pg_blocking_pids(pid))", [holderPid]);
                blocked = (rows.rows[0]?.n ?? 0) > 0;
                if (!blocked) await Bun.sleep(20);
            }
            // The other replace commits: it bumps the version while the waiting replace still holds the old one.
            await holder.query("UPDATE purchase_orders SET version = version + 1 WHERE slug = $1", [draft.slug]);
            await holder.query("COMMIT");
            const error = await waiting;

            expect(blocked).toBe(true);
            expect(error).toMatchObject({ statusCode: 409, code: "STALE_PURCHASE_ORDER_VERSION" });
            expect((await storedLines(draft.slug))[0]?.ordered_qty.toNumber()).toBe(5);
        } finally {
            await holder.end();
        }
    });
});

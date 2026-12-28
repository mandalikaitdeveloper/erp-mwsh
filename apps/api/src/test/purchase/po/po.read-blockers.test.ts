import { afterAll, beforeEach, describe, expect, test } from "bun:test";
import { Pool } from "pg";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient, type PurchaseOrderStatus, type RMWorkOrderPriority } from "@prisma/client";
import prisma from "../../../config/prisma.js";
import { detail, list, loadDraftBlockerCounts } from "../../../modules/application/purchase/po/po.service.js";
import type { QueryPurchaseOrderDTO } from "../../../modules/application/purchase/po/po.schema.js";
import { PO_ITEM_ACTOR as ACTOR, poItemFixture, type PoItemRef } from "./po-item.fixture.js";
import type { RequestUser } from "../../../types/index.js";

// bun test --serial src/test/purchase/po/po.read-blockers.test.ts
// draft-po-management T24 (BR3, BR4, BR6, BR10, BR11; AC5, AC12, AC13, AC22, AC24): the detail reads Priority, blockers, and line
// details; the list reads `priority_summary` and `blocker_count` with `in` lists (D09).
const PREFIX = "prbl";
const fixture = poItemFixture(PREFIX);
const system: RequestUser = { id: "po-read-blockers", role: "staff", perms: [], email: ACTOR, is_system: true };
let supplierId = 0;
let supplierSlug = "";
let counter = 0;
const items: PoItemRef[] = [];

const cleanup = async (): Promise<void> => {
    await fixture.cleanup();
    await prisma.supplier.deleteMany({ where: { slug: { startsWith: `${PREFIX}-` } } });
};

type LineSeed = { qty?: number; price?: number; manual_qty?: number; manual_priority?: RMWorkOrderPriority | null; reason?: string | null; allocated?: number };
async function seedPo(status: PurchaseOrderStatus, lines: LineSeed[], opts: { eta?: boolean; terms?: boolean } = {}): Promise<string> {
    counter += 1;
    const slug = `${PREFIX}-po-${counter}`;
    const po = await prisma.purchaseOrder.create({ data: {
        slug, po_number: status === "DRAFT" || status === "PENDING_APPROVAL" ? null : `${PREFIX}-${counter}`, supplier_id: supplierId,
        source: lines.some((line) => line.allocated !== undefined) ? "FORECAST_WORK_ORDER" : "MANUAL", status, currency: "IDR", exchange_rate: 1,
        po_date: new Date("2026-03-01T00:00:00.000Z"), expected_delivery_date: opts.eta === false ? null : new Date("2026-04-01T00:00:00.000Z"),
        total_amount: 1000, total_amount_idr: 1000, supplier_payable_amount: 1000, supplier_payable_amount_idr: 1000, created_by: ACTOR, updated_by: ACTOR,
    } });
    if (opts.terms !== false) {
        await prisma.purchaseOrderPaymentTerm.create({ data: {
            slug: `${slug}-term`, po_id: po.id, sort_order: 0, percent_of_total: 100, due_date: new Date("2026-04-01T00:00:00.000Z"),
            amount: 1000, amount_idr: 1000, planned_amount: 1000, planned_amount_idr: 1000,
        } });
    }
    for (const [index, line] of lines.entries()) {
        const ref = items[index]!;
        const item = await prisma.item.findUniqueOrThrow({ where: { id: ref.id } });
        const row = await prisma.purchaseOrderItem.create({ data: {
            slug: `${slug}-line-${index}`, po_id: po.id, item_id: item.id, item_type: item.type, unit_id: item.unit_id, item_unit_ratio_n: 1, item_unit_ratio_d: 1,
            rm_code_snapshot: item.sku, rm_name_snapshot: item.name, ordered_qty: line.qty ?? 10, unit_price: line.price ?? 1000, manual_qty: line.manual_qty ?? 0,
            manual_priority: line.manual_priority ?? null, manual_reason: line.reason ?? null, override_reason: "Harga sesuai kesepakatan",
        } });
        if (line.allocated !== undefined) {
            // One Work Order per item and month (unique): a later PO of the suite reuses it.
            const order = (await prisma.rMWorkOrder.findFirst({ where: { item_id: item.id, month: 12, year: 2026 } })) ?? await fixture.createWorkOrder(item.id, 12, 2026, 50_000);
            await prisma.pOWorkOrderAllocation.create({ data: { work_order_id: order.id, po_item_id: row.id, allocated_qty: line.allocated, created_by: ACTOR } });
        }
    }
    return slug;
}

beforeEach(async () => {
    await cleanup();
    const supplier = await fixture.createSupplier("1");
    supplierId = supplier.id;
    supplierSlug = supplier.slug;
    items.length = 0;
    for (const index of [0, 1, 2]) {
        const item = await fixture.createItem(`${PREFIX}-rm-${index}`);
        await fixture.linkSupplier(item.id, supplier.id, 1000);
        items.push(item);
    }
});
afterAll(cleanup);

describe("detail Priority and line details", () => {
    test("AC5: 2 PRIORITY lines and 1 NON_PRIORITY line give MIXED, and each line keeps its label", async () => {
        const slug = await seedPo("DRAFT", [{ manual_priority: "PRIORITY" }, { manual_priority: "PRIORITY" }, { manual_priority: "NON_PRIORITY" }]);
        const data = await detail(slug, system);
        expect(data.priority_summary).toBe("MIXED");
        expect(data.line_details).toEqual({
            [`${slug}-line-0`]: { priority: "PRIORITY", priority_origin: "MANUAL", allocated_qty: null, above_allocation: false },
            [`${slug}-line-1`]: { priority: "PRIORITY", priority_origin: "MANUAL", allocated_qty: null, above_allocation: false },
            [`${slug}-line-2`]: { priority: "NON_PRIORITY", priority_origin: "MANUAL", allocated_qty: null, above_allocation: false },
        });
    });

    test("BR4: every line the same gives that Priority; a PO with 0 lines gives null", async () => {
        expect((await detail(await seedPo("DRAFT", [{ manual_priority: "PRIORITY" }, { manual_priority: "PRIORITY" }]), system)).priority_summary).toBe("PRIORITY");
        expect((await detail(await seedPo("DRAFT", [{}]), system)).priority_summary).toBe("NON_PRIORITY");
        expect((await detail(await seedPo("DRAFT", []), system)).priority_summary).toBeNull();
    });

    test("AC24: a legacy WO line without a snapshot plus a manual PRIORITY line gives MIXED; the stored allocation stays null", async () => {
        const slug = await seedPo("DRAFT", [{ allocated: 10, qty: 10 }, { manual_priority: "PRIORITY" }]);
        const data = await detail(slug, system);
        expect(data.priority_summary).toBe("MIXED");
        expect(data.line_details?.[`${slug}-line-0`]).toMatchObject({ priority: "NON_PRIORITY", priority_origin: "WORK_ORDER" });
        const stored = await prisma.pOWorkOrderAllocation.findMany({ where: { po_item: { po: { slug } } } });
        expect(stored.map((row) => row.work_order_priority)).toEqual([null]);
    });

    test("AC22: allocation 10,000 with quantity 12,000 shows allocated_qty 10,000 and above_allocation true", async () => {
        const slug = await seedPo("DRAFT", [{ qty: 12_000, manual_qty: 2_000, allocated: 10_000 }, { qty: 10_000, allocated: 10_000 }]);
        const data = await detail(slug, system);
        expect(data.line_details?.[`${slug}-line-0`]).toMatchObject({ allocated_qty: 10_000, above_allocation: true, priority_origin: "WORK_ORDER" });
        expect(data.line_details?.[`${slug}-line-1`]).toMatchObject({ allocated_qty: 10_000, above_allocation: false });
        expect(data.source).toBe("FORECAST_WORK_ORDER");
    });

    test("BR6: the allocated_qty is the allocation minus its cancelled quantity", async () => {
        const slug = await seedPo("DRAFT", [{ qty: 10_000, allocated: 10_000 }]);
        await prisma.pOWorkOrderAllocation.updateMany({ where: { po_item: { po: { slug } } }, data: { cancelled_qty: 1_500 } });
        expect((await detail(slug, system)).line_details?.[`${slug}-line-0`]?.allocated_qty).toBe(8_500);
    });
});

describe("detail blockers", () => {
    test("AC12: three blockers, each with the owner PURCHASE_STAFF and an action", async () => {
        const slug = await seedPo("DRAFT", [{ qty: 0 }], { eta: false, terms: false });
        const data = await detail(slug, system);
        expect(data.blockers).toEqual([
            { cause: "LINES_INCOMPLETE", owners: ["PURCHASE_STAFF"], action: "COMPLETE_LINES", item_slugs: [] },
            { cause: "ETA_MISSING", owners: ["PURCHASE_STAFF"], action: "FILL_ETA", item_slugs: [] },
            { cause: "PAYMENT_TERMS_INVALID", owners: ["PURCHASE_STAFF"], action: "SET_PAYMENT_TERMS", item_slugs: [] },
        ]);
    });

    test("a complete draft has no blocker; a quantity above the allocation with a note is a warning, not a blocker", async () => {
        const slug = await seedPo("DRAFT", [{ qty: 12_000, manual_qty: 2_000, allocated: 10_000, reason: "Stok aman" }]);
        const data = await detail(slug, system);
        expect(data.blockers).toEqual([]);
        expect(data.line_details?.[`${slug}-line-0`]?.above_allocation).toBe(true);
    });

    test("AC28: a quantity above the allocation without a note is the cause WO_QTY_NOTE_MISSING on that line", async () => {
        const slug = await seedPo("DRAFT", [{ qty: 12_000, manual_qty: 2_000, allocated: 10_000 }]);
        const data = await detail(slug, system);
        expect(data.blockers).toEqual([{ cause: "WO_QTY_NOTE_MISSING", owners: ["PURCHASE_STAFF"], action: "FILL_WO_QTY_NOTE", item_slugs: [`${slug}-line-0`] }]);
    });

    test("AC13: PENDING_APPROVAL gives IN_APPROVAL only", async () => {
        const slug = await seedPo("PENDING_APPROVAL", [{ qty: 0 }], { eta: false, terms: false });
        expect((await detail(slug, system)).blockers).toEqual([{ cause: "IN_APPROVAL", owners: ["PO_APPROVER"], action: "VIEW_APPROVAL", item_slugs: [] }]);
    });

    test("every other status gives []", async () => {
        expect((await detail(await seedPo("ORDERED", [{}]), system)).blockers).toEqual([]);
    });
});

describe("list rows", () => {
    const rows = async (query: Partial<QueryPurchaseOrderDTO> = {}) =>
        (await list({ supplier_slug: supplierSlug, page: 1, take: 100, tab: "draft", ...query } as QueryPurchaseOrderDTO, system)).items;

    test("blocker_count is an integer on DRAFT rows and null elsewhere; priority_summary is on every row", async () => {
        const blocked = await seedPo("DRAFT", [{ qty: 0, manual_priority: "PRIORITY" }], { eta: false, terms: false });
        const clean = await seedPo("DRAFT", [{ allocated: 10, qty: 10 }]);
        const waiting = await seedPo("PENDING_APPROVAL", [{}]);
        const ordered = await seedPo("ORDERED", []);
        const draftRows = await rows();
        expect(draftRows.find((row) => row.slug === blocked)).toMatchObject({ blocker_count: 3, priority_summary: "PRIORITY" });
        expect(draftRows.find((row) => row.slug === clean)).toMatchObject({ blocker_count: 0, priority_summary: "NON_PRIORITY" });
        expect((await rows({ tab: "waiting_approval" })).find((row) => row.slug === waiting)).toMatchObject({ blocker_count: null, priority_summary: "NON_PRIORITY" });
        expect((await rows({ tab: "ordered" })).find((row) => row.slug === ordered)).toMatchObject({ blocker_count: null, priority_summary: null });
    });

    test("the count of a list row equals the blockers of its detail", async () => {
        const slug = await seedPo("DRAFT", [{ qty: 12_000, manual_qty: 2_000, allocated: 10_000 }], { eta: false });
        const row = (await rows()).find((entry) => entry.slug === slug);
        expect(row?.blocker_count).toBe((await detail(slug, system)).blockers?.length);
        expect(row?.blocker_count).toBe(2);
    });

    // D09: the statements of the blocker counts do not grow with the page.
    test("D09: a page of 25 drafts runs the same statements as 1 draft", async () => {
        const slugs: string[] = [];
        for (let index = 0; index < 25; index += 1) slugs.push(await seedPo("DRAFT", [{ allocated: 10, qty: 10 }, { qty: 0 }], { eta: index % 2 === 0 }));
        const ids = (await prisma.purchaseOrder.findMany({ where: { slug: { in: slugs } }, select: { id: true } })).map((row) => row.id);
        const pool = new Pool({ connectionString: process.env.DATABASE_URL });
        const logged = new PrismaClient({ adapter: new PrismaPg(pool), log: [{ emit: "event", level: "query" }] });
        const queries: string[] = [];
        logged.$on("query", (event) => { queries.push(event.query); });
        try {
            const run = async (subset: string[]) => {
                queries.length = 0;
                const counts = await loadDraftBlockerCounts(logged, subset);
                return { counts, statements: queries.length };
            };
            const one = await run(ids.slice(0, 1));
            const many = await run(ids);
            expect(many.counts.size).toBe(25);
            expect(many.statements).toBe(one.statements);
            expect([...many.counts.values()].every((count) => Number.isInteger(count))).toBe(true);
        } finally {
            await logged.$disconnect();
            await pool.end();
        }
    });
});

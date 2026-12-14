import { afterAll, beforeEach, describe, expect, test } from "bun:test";
import { Client } from "pg";
import prisma from "../../../config/prisma.js";
import { list } from "../../../modules/application/purchase/po/po.service.js";
import type { QueryPurchaseOrderDTO } from "../../../modules/application/purchase/po/po.schema.js";
import { PO_ITEM_ACTOR as ACTOR, poItemFixture, type PoItemRef } from "./po-item.fixture.js";
import type { RequestUser } from "../../../types/index.js";

// bun test --serial src/test/purchase/po/po.list-estimate.test.ts
// Termin tracking S2 (T9): BR14 `Estimasi Selesai` = PO date + the smallest lead time (>= 1 day) of the PO supplier on the PO items.
// S4-1 T10 (BR3, BR12): the PO lines are item lines and the lead time is the `item_suppliers` row of the PO supplier.
// The PO rows are written directly, so the test needs no payment fixture (that fixture moves to items in T13).
const PREFIX = "ptt-est";
const OTHER_PREFIX = "ptt-est2";
const system: RequestUser = { id: "po-list-estimate", role: "staff", perms: [], email: ACTOR, is_system: true };
const dayOf = (value: string): Date => new Date(`${value}T00:00:00.000Z`);
const fixtures = [poItemFixture(PREFIX), poItemFixture(OTHER_PREFIX)] as const;
const [fixture, otherFixture] = fixtures;
type SeededPo = { id: string; slug: string; supplierId: number; supplierSlug: string; item: PoItemRef };
let po: SeededPo;

const cleanup = async (): Promise<void> => {
    // The longer prefix first: the fixture of "ptt-est" also matches the SKUs of "ptt-est2", whose POs must go before them.
    for (const owner of [otherFixture, fixture]) await owner.cleanup();
    await prisma.supplier.deleteMany({ where: { slug: { startsWith: `${PREFIX}-` } } });
};

/** An ORDERED item PO of one supplier with one item line and a lead time of 7 days (the fixture default). */
async function seedItemPo(owner: typeof fixture, prefix: string, poDate: string): Promise<SeededPo> {
    const supplier = await owner.createSupplier("1");
    const item = await owner.createItem(`${prefix}-rm-1`);
    await owner.linkSupplier(item.id, supplier.id, 1);
    const row = await prisma.purchaseOrder.create({ data: {
        slug: `${prefix}-po`, po_number: `${prefix}-0001`, supplier_id: supplier.id, source: "MANUAL", status: "ORDERED", currency: "IDR", exchange_rate: 1,
        po_date: dayOf(poDate), total_amount: 1, total_amount_idr: 1, supplier_payable_amount: 1, supplier_payable_amount_idr: 1, created_by: ACTOR, updated_by: ACTOR,
    } });
    await addLine(row.id, `${prefix}-item-1`, item);
    return { id: row.id, slug: row.slug, supplierId: supplier.id, supplierSlug: supplier.slug, item };
}
async function addLine(poId: string, slug: string, ref: PoItemRef): Promise<void> {
    const item = await prisma.item.findUniqueOrThrow({ where: { id: ref.id } });
    await prisma.purchaseOrderItem.create({ data: {
        slug, po_id: poId, item_id: item.id, item_type: item.type, unit_id: item.unit_id, item_unit_ratio_n: 1, item_unit_ratio_d: 1,
        rm_code_snapshot: item.sku, rm_name_snapshot: item.name, ordered_qty: 1, unit_price: 1,
    } });
}

beforeEach(async () => {
    await cleanup();
    po = await seedItemPo(fixture, PREFIX, "2026-03-01");
});
afterAll(cleanup);

const setLeadTime = async (itemId: string, leadTime: number | null, supplierId = po.supplierId): Promise<void> => {
    await prisma.itemSupplier.updateMany({ where: { supplier_id: supplierId, item_id: itemId }, data: { lead_time: leadTime } });
};
/** A second PO line of another item with its own supplier lead time. */
const addItemB = async (leadTime: number | null): Promise<void> => {
    const itemB = await fixture.createItem(`${PREFIX}-rm-b`);
    await fixture.linkSupplier(itemB.id, po.supplierId, 1);
    await setLeadTime(itemB.id, leadTime);
    await addLine(po.id, `${PREFIX}-item-b`, itemB);
};
const query = (over: Partial<QueryPurchaseOrderDTO> = {}): QueryPurchaseOrderDTO => ({ scope: "open", supplier_slug: po.supplierSlug, page: 1, take: 25, ...over }) as QueryPurchaseOrderDTO;
const estimateOf = async (over: Partial<QueryPurchaseOrderDTO> = {}) => {
    const row = (await list(query(over), system)).items.find((item) => item.slug === po.slug);
    expect(row).toBeDefined();
    return row?.estimated_completion_date;
};

describe("PO list: Estimasi Selesai (BR14)", () => {
    test("AC16: PO date 2026-03-01 with lead times 30 and 45 gives 2026-03-31", async () => {
        await setLeadTime(po.item.id, 30);
        await addItemB(45);

        expect(await estimateOf()).toEqual(dayOf("2026-03-31"));
    });

    // `item_suppliers_lead_time_check` refuses a lead time below 1 day, so "empty" is the only way an item has none.
    test("AC17: empty lead times give null", async () => {
        await setLeadTime(po.item.id, null);
        await addItemB(null);

        expect(await estimateOf()).toBeNull();
    });

    test("BR14: an item without a lead time of 1 day or more is ignored; the smallest of the others counts", async () => {
        await setLeadTime(po.item.id, null);
        await addItemB(45);

        expect(await estimateOf()).toEqual(dayOf("2026-04-15"));
    });

    test("BR14: the lead time of another supplier on the same item is ignored", async () => {
        await setLeadTime(po.item.id, 30);
        const foreign = await prisma.supplier.create({ data: { code: "PTTEF", slug: `${PREFIX}-foreign`, name: "foreign", source: "LOCAL", currency: "IDR", updated_by: ACTOR } });
        await prisma.itemSupplier.create({ data: { supplier_id: foreign.id, currency: "IDR", item_id: po.item.id, unit_price: 1, lead_time: 5 } });

        expect(await estimateOf()).toEqual(dayOf("2026-03-31"));
    });

    test("every scope and the search path return the field", async () => {
        await setLeadTime(po.item.id, 30);

        // The supplier name is `<PREFIX>S 1` (the item fixture); the search takes the SQL path.
        for (const over of [{ scope: "open" }, { scope: "all" }, { scope: "lifecycle" }, { scope: undefined }, { scope: "all", search: `${PREFIX.toUpperCase()}S 1` }] as Array<Partial<QueryPurchaseOrderDTO>>) {
            expect([JSON.stringify(over), await estimateOf(over)]).toEqual([JSON.stringify(over), dayOf("2026-03-31")]);
        }
    });

    test("N4: one grouped lead time query per page, however many rows the page holds", async () => {
        await setLeadTime(po.item.id, 30);
        await seedItemPo(otherFixture, OTHER_PREFIX, "2026-03-01");
        const countLeadTimeQueries = async (over: Partial<QueryPurchaseOrderDTO>): Promise<{ queries: number; rows: number }> => {
            const original = Client.prototype.query;
            let queries = 0;
            Client.prototype.query = function patched(this: Client, ...args: unknown[]) {
                const first = args[0];
                const text = typeof first === "string" ? first : typeof first === "object" && first !== null && "text" in first ? String((first as { text: unknown }).text) : "";
                if (text.includes("item_suppliers")) queries += 1;
                return (original as (...a: unknown[]) => unknown).apply(this, args);
            } as typeof Client.prototype.query;
            try {
                const page = await list(query(over), system);
                return { queries, rows: page.items.filter((row) => row.supplier.slug.startsWith("ptt-est")).length };
            } finally {
                Client.prototype.query = original;
            }
        };

        const one = await countLeadTimeQueries({});
        const two = await countLeadTimeQueries({ supplier_slug: undefined });

        expect([one.rows, two.rows]).toEqual([1, 2]);
        expect([one.queries, two.queries]).toEqual([1, 1]);
    });
});

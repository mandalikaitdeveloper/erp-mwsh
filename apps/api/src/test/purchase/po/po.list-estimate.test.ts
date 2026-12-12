import { afterAll, beforeEach, describe, expect, test } from "bun:test";
import { Client } from "pg";
import prisma from "../../../config/prisma.js";
import { list } from "../../../modules/application/purchase/po/po.service.js";
import type { QueryPurchaseOrderDTO } from "../../../modules/application/purchase/po/po.schema.js";
import { PAYMENT_FIXTURE_ACTOR as ACTOR, cleanupPaymentFixtures, dayOf, paymentFixtureSystem as system, seedPaymentPo, type PaymentPoFixture } from "./payment/payment.fixture.js";

// bun test --serial src/test/purchase/po/po.list-estimate.test.ts
// Termin tracking S2 (T9): BR14 `Estimasi Selesai` = PO date + the smallest lead time (>= 1 day) of the PO supplier on the PO items.
const PREFIX = "ptt-est";
const OTHER_PREFIX = "ptt-est2";
const RM_B = `rm-${PREFIX}-b`;
let po: PaymentPoFixture;

const cleanup = async (): Promise<void> => {
    await cleanupPaymentFixtures(PREFIX);
    await cleanupPaymentFixtures(OTHER_PREFIX);
    await prisma.supplier.deleteMany({ where: { slug: `${PREFIX}-foreign` } });
    await prisma.rawMaterial.deleteMany({ where: { id: RM_B } });
};

beforeEach(async () => {
    await cleanup();
    po = await seedPaymentPo(PREFIX, { poDate: "2026-03-01" });
});
afterAll(cleanup);

const supplierId = async (prefix = PREFIX): Promise<number> => (await prisma.supplier.findFirstOrThrow({ where: { slug: `${prefix}-supplier` }, select: { id: true } })).id;
const setLeadTime = async (rmId: string, leadTime: number | null, prefix = PREFIX): Promise<void> => {
    await prisma.supplierMaterial.updateMany({ where: { supplier_id: await supplierId(prefix), raw_material_id: rmId }, data: { lead_time: leadTime } });
};
/** A second PO item of the same RM catalogue entry with its own supplier lead time. */
const addItemB = async (leadTime: number | null): Promise<void> => {
    await prisma.rawMaterial.create({ data: { id: RM_B, slug: RM_B, barcode: `BC-${RM_B}`, name: `RM ${RM_B}`, is_others: false, updated_by: ACTOR } });
    await prisma.supplierMaterial.create({ data: { supplier_id: await supplierId(), currency: "IDR", raw_material_id: RM_B, unit_price: 1, lead_time: leadTime } });
    await prisma.purchaseOrderItem.create({ data: { slug: `${PREFIX}-item-b`, po_id: po.id, rm_id: RM_B, rm_name_snapshot: "B", ordered_qty: 1, unit_price: 1 } });
};
const query = (over: Partial<QueryPurchaseOrderDTO> = {}): QueryPurchaseOrderDTO => ({ scope: "open", supplier_slug: `${PREFIX}-supplier`, page: 1, take: 25, ...over }) as QueryPurchaseOrderDTO;
const estimateOf = async (over: Partial<QueryPurchaseOrderDTO> = {}) => {
    const row = (await list(query(over), system)).items.find((item) => item.slug === po.slug);
    expect(row).toBeDefined();
    return row?.estimated_completion_date;
};

describe("PO list: Estimasi Selesai (BR14)", () => {
    test("AC16: PO date 2026-03-01 with lead times 30 and 45 gives 2026-03-31", async () => {
        await setLeadTime(`rm-${PREFIX}`, 30);
        await addItemB(45);

        expect(await estimateOf()).toEqual(dayOf("2026-03-31"));
    });

    test("AC17: empty and 0 lead times give null", async () => {
        await setLeadTime(`rm-${PREFIX}`, null);
        await addItemB(0);

        expect(await estimateOf()).toBeNull();
    });

    test("BR14: an item without a lead time of 1 day or more is ignored; the smallest of the others counts", async () => {
        await setLeadTime(`rm-${PREFIX}`, 0);
        await addItemB(45);

        expect(await estimateOf()).toEqual(dayOf("2026-04-15"));
    });

    test("BR14: the lead time of another supplier on the same RM is ignored", async () => {
        await setLeadTime(`rm-${PREFIX}`, 30);
        const foreign = await prisma.supplier.create({ data: { code: "PTTEF", slug: `${PREFIX}-foreign`, name: "foreign", source: "LOCAL", currency: "IDR", updated_by: ACTOR } });
        await prisma.supplierMaterial.create({ data: { supplier_id: foreign.id, currency: "IDR", raw_material_id: `rm-${PREFIX}`, unit_price: 1, lead_time: 5 } });

        expect(await estimateOf()).toEqual(dayOf("2026-03-31"));
    });

    test("every scope and the search path return the field", async () => {
        await setLeadTime(`rm-${PREFIX}`, 30);

        for (const over of [{ scope: "open" }, { scope: "all" }, { scope: "lifecycle" }, { scope: undefined }, { scope: "all", search: `${PREFIX} supplier` }] as Array<Partial<QueryPurchaseOrderDTO>>) {
            expect([JSON.stringify(over), await estimateOf(over)]).toEqual([JSON.stringify(over), dayOf("2026-03-31")]);
        }
    });

    test("N4: one grouped lead time query per page, however many rows the page holds", async () => {
        await setLeadTime(`rm-${PREFIX}`, 30);
        await seedPaymentPo(OTHER_PREFIX, { poDate: "2026-03-01" });
        const countLeadTimeQueries = async (over: Partial<QueryPurchaseOrderDTO>): Promise<{ queries: number; rows: number }> => {
            const original = Client.prototype.query;
            let queries = 0;
            Client.prototype.query = function patched(this: Client, ...args: unknown[]) {
                const first = args[0];
                const text = typeof first === "string" ? first : typeof first === "object" && first !== null && "text" in first ? String((first as { text: unknown }).text) : "";
                if (text.includes("supplier_materials")) queries += 1;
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

import { afterAll, afterEach, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../../../config/prisma.js";
import { amendNowForTest } from "../../../fixtures/revision.js";
import { cleanupUnitFixtures } from "../../../forecast/sign-off/sign-off.fixtures.js";
import { poItemFixture } from "../po-item.fixture.js";
import type { RequestUser } from "../../../../types/index.js";

// D9 T11 (BR10, BR14, AC18–AC20, AC31): the amend cut of a line with an allocation cancel. The manual part is
// `manual − (cancelled − Σ cancelled_line_qty)`; each allocation keeps at least its exact cancel; a closed allocation
// gives no capacity; a rest that the item unit cannot store is refused with 422 on `items[i].ordered_qty` before any write.
// bun test --serial src/test/purchase/po/amend/amend.cancel-unit.test.ts

const PREFIX = "AMCU-";
const ACTOR = "po-amend-cancel-unit@test.local";
const fixture = poItemFixture(PREFIX);
const system: RequestUser = { id: "po-amend-cancel-unit-system", role: "superadmin", perms: [], is_system: true, email: ACTOR };

type AllocationSeed = { allocated: number; cancelled?: number; cancelledLine?: number };
type LineSeed = { ordered: number; cancelled?: number; manual?: number; ratio: [number, number]; allocations?: AllocationSeed[]; type?: "RM" | "FG" };
type SeededPo = { id: string; slug: string; version: number; lineId: string; lineSlug: string; allocationIds: string[] };

/** An ORDERED item PO with one line, its frozen ratio, and allocations written directly (the state after earlier cancels). */
async function seedPo(line: LineSeed): Promise<SeededPo> {
    const tag = crypto.randomUUID().slice(0, 8);
    const supplier = await fixture.createSupplier(tag);
    const warehouse = await prisma.warehouse.create({ data: { slug: `${PREFIX}wh-${tag}`.toLowerCase(), name: `${PREFIX}WH ${tag}`, type: ["RAW_MATERIAL"], updated_by: ACTOR } });
    const po = await prisma.purchaseOrder.create({
        data: {
            slug: `${PREFIX}po-${tag}`.toLowerCase(), po_number: `${PREFIX}${tag.toUpperCase()}`, supplier_id: supplier.id, destination_warehouse_id: warehouse.id,
            source: "MANUAL", status: "ORDERED", currency: "IDR", exchange_rate: 1, version: 1, po_date: new Date(), total_amount: 0, total_amount_idr: 0,
            supplier_payable_amount: 0, supplier_payable_amount_idr: 0, created_by: ACTOR, updated_by: ACTOR, ordered_by: ACTOR, ordered_at: new Date(),
        },
    });
    const type = line.type ?? "RM";
    // An FG item counts in whole units (BR15); its line unit BOX holds 12 PCS, set by the frozen ratio below.
    let item: { id: string; sku: string };
    let unitId: number;
    if (type === "FG") {
        const conversion = await fixture.createConversion(`BX${tag}`, "PCS", [["PCS", 12, "BOX", 1]]);
        item = await fixture.createFg({ sku: `${PREFIX}FG-${tag}` });
        unitId = conversion.units.BOX!;
    } else {
        const rm = await fixture.createItem(`${PREFIX}${tag}`);
        item = rm;
        unitId = rm.unitId;
    }
    await fixture.linkSupplier(item.id, supplier.id, 1000);
    const row = await prisma.purchaseOrderItem.create({
        data: {
            slug: `${PREFIX}item-${tag}`.toLowerCase(), po_id: po.id, item_id: item.id, item_type: type, unit_id: unitId,
            item_unit_ratio_n: line.ratio[0], item_unit_ratio_d: line.ratio[1], rm_code_snapshot: item.sku, rm_name_snapshot: item.sku,
            ordered_qty: line.ordered, cancelled_qty: line.cancelled ?? 0, manual_qty: line.manual ?? 0, unit_price: 1000,
        },
    });
    const allocationIds: string[] = [];
    for (const [index, allocation] of (line.allocations ?? []).entries()) {
        // Index 0 is the oldest Work Order (month 1), so the amend takes it last.
        const wo = type === "FG"
            ? await prisma.rMWorkOrder.create({ data: { item_id: item.id, item_type: "FG", month: index + 1, year: 2026, quantity: 1000, status: "APPROVED", approved_by: ACTOR, approved_at: new Date(), created_by: ACTOR } })
            : await fixture.createWorkOrder(item.id, index + 1, 2026, 1000);
        const created = await prisma.pOWorkOrderAllocation.create({
            data: { work_order_id: wo.id, po_item_id: row.id, allocated_qty: allocation.allocated, cancelled_qty: allocation.cancelled ?? 0, cancelled_line_qty: allocation.cancelledLine ?? 0, created_by: ACTOR },
        });
        allocationIds.push(created.id);
    }
    return { id: po.id, slug: po.slug, version: po.version, lineId: row.id, lineSlug: row.slug, allocationIds };
}

async function cleanup(): Promise<void> {
    await fixture.cleanup();
    await prisma.warehouse.deleteMany({ where: { slug: { startsWith: PREFIX.toLowerCase() } } });
    await cleanupUnitFixtures();
    await prisma.loggingActivity.deleteMany({ where: { email: ACTOR } });
}

/** Every stored value that an amend of the line quantity can change, in a stable order. */
async function storedState(po: SeededPo): Promise<{ po: { version: number; status: string }; line: string[]; allocations: string[][] }> {
    const header = await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: po.id }, select: { version: true, status: true } });
    const line = await prisma.purchaseOrderItem.findUniqueOrThrow({ where: { id: po.lineId }, select: { ordered_qty: true, manual_qty: true, cancelled_qty: true } });
    const allocations = await Promise.all(po.allocationIds.map(async (id) => {
        const row = await prisma.pOWorkOrderAllocation.findUnique({ where: { id }, select: { allocated_qty: true, cancelled_qty: true, cancelled_line_qty: true } });
        return row === null ? ["removed"] : [row.allocated_qty.toFixed(2), row.cancelled_qty.toFixed(2), row.cancelled_line_qty.toFixed(2)];
    }));
    return { po: header, line: [line.ordered_qty.toFixed(2), line.manual_qty.toFixed(2), line.cancelled_qty.toFixed(2)], allocations };
}

// PU3 T31 (N10): a quantity change is a request that waits for approval; the fixture applies it the way the approve does.
const amendTo = (po: SeededPo, orderedQty: number) => amendNowForTest(
    po.slug, { idempotency_key: crypto.randomUUID(), expected_version: po.version, reason: "Kurangi qty", items: [{ item_slug: po.lineSlug, ordered_qty: orderedQty }] }, system, ACTOR,
);
const QTY_REFUSAL = { statusCode: 422, code: "VALIDATION_ERROR", details: [{ path: ["items", 0, "ordered_qty"] }] };

beforeEach(cleanup);
afterEach(cleanup);
afterAll(cleanup);

describe("BR10: the manual part and the allocation cut after an allocation cancel", () => {
    test("AC18: 4 ROLL at 100 PCS per ROLL, a cancel of 1 ROLL on the allocation; the amend to 2 ROLL leaves manual 0 and allocated 200 PCS", async () => {
        const po = await seedPo({ ordered: 4, cancelled: 1, manual: 1, ratio: [100, 1], allocations: [{ allocated: 300, cancelled: 100, cancelledLine: 1 }] });

        await amendTo(po, 2);

        expect(await storedState(po)).toMatchObject({ line: ["2.00", "0.00", "1.00"], allocations: [["200.00", "100.00", "1.00"]] });
    });

    test("AC19: the newer allocation keeps 0.02 kg (exact cancel 0.01333), the older one takes the cut (0.10 → 0.09), the sum is 0.11", async () => {
        const po = await seedPo({
            ordered: 36, cancelled: 4, manual: 0, ratio: [1, 300],
            allocations: [{ allocated: 0.1 }, { allocated: 0.02, cancelled: 0.01, cancelledLine: 4 }],
        });

        await amendTo(po, 33);

        const state = await storedState(po);
        expect(state.line).toEqual(["33.00", "0.00", "4.00"]);
        expect(state.allocations).toEqual([["0.09", "0.00", "0.00"], ["0.02", "0.01", "4.00"]]);
    });
});

describe("BR10, BR14: a cut above the capacity of the allocations", () => {
    test("AC20 (1): three closed allocations (cancel 1.50 each, stored 0.01) give no capacity; the amend to 6 units answers 422 and writes nothing", async () => {
        const po = await seedPo({
            ordered: 9, cancelled: 4.5, manual: 0, ratio: [1, 300],
            allocations: [{ allocated: 0.01, cancelled: 0.01, cancelledLine: 1.5 }, { allocated: 0.01, cancelled: 0.01, cancelledLine: 1.5 }, { allocated: 0.01, cancelled: 0.01, cancelledLine: 1.5 }],
        });
        const before = await storedState(po);

        await expect(amendTo(po, 6)).rejects.toMatchObject(QTY_REFUSAL);

        expect(await storedState(po)).toEqual(before);
    });

    test("AC20 (2): three allocations of 0.02 kg with an exact cancel of 0.014 each (ceil 0.02); the amend to 15 units answers 422 and writes nothing", async () => {
        const po = await seedPo({
            ordered: 18, cancelled: 12.6, manual: 0, ratio: [1, 300],
            allocations: [{ allocated: 0.02, cancelled: 0.01, cancelledLine: 4.2 }, { allocated: 0.02, cancelled: 0.01, cancelledLine: 4.2 }, { allocated: 0.02, cancelled: 0.01, cancelledLine: 4.2 }],
        });
        const before = await storedState(po);

        await expect(amendTo(po, 15)).rejects.toMatchObject(QTY_REFUSAL);

        expect(await storedState(po)).toEqual(before);
    });
});

describe("BR10: the rest of a cut must be storable in the item unit (AC31)", () => {
    test("AC31 (1): RM, the manual part takes 2 of the cut of 3, and the rest of 1 unit (0.00333 kg) is refused with no write", async () => {
        const po = await seedPo({ ordered: 6, cancelled: 1, manual: 3, ratio: [1, 300], allocations: [{ allocated: 0.01 }] });
        const before = await storedState(po);

        await expect(amendTo(po, 3)).rejects.toMatchObject(QTY_REFUSAL);

        expect(await storedState(po)).toEqual(before);
    });

    test("AC31 (2): FG, an amend to 1.75 BOX works (manual takes 0.25); an amend to 1.5 BOX leaves 0.6 PCS and is refused with no write", async () => {
        const refused = await seedPo({ ordered: 2, cancelled: 0.05, manual: 0.5, ratio: [12, 1], type: "FG", allocations: [{ allocated: 18 }] });
        const refusedBefore = await storedState(refused);

        await expect(amendTo(refused, 1.5)).rejects.toMatchObject(QTY_REFUSAL);

        expect(await storedState(refused)).toEqual(refusedBefore);

        const accepted = await seedPo({ ordered: 2, cancelled: 0.05, manual: 0.5, ratio: [12, 1], type: "FG", allocations: [{ allocated: 18 }] });

        await amendTo(accepted, 1.75);

        expect(await storedState(accepted)).toMatchObject({ line: ["1.75", "0.25", "0.05"], allocations: [["18.00", "0.00", "0.00"]] });
    });
});

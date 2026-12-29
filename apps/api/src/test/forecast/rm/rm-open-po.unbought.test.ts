import { afterEach, beforeEach, describe, expect, setSystemTime, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import {
    fetchItemWorkOrderPoGapMap,
    fetchItemWorkOrderUnboughtMap,
} from "../../../modules/application/forecast/rm/internal/rm-open-po.shared.js";
import { cleanupProdev, createRmItem } from "../../prodev/prodev.fixtures.js";
import { createProdevWorkOrder, seedProjection } from "../../prodev/prodev.seed.js";
import { cleanupItemQcPos, ITEM_QC_ACTOR, seedItemOrderedPo, type ItemQcPo } from "../../purchase/po/po-item-qc.fixture.js";

// PU2 BR25-BR27 (AC39-AC44, AC46): "WO belum dibelikan". An APPROVED General Work Order of a month before the current
// business month, inside the 24-month window, whose ordered quantity (ORDERED, PARTIALLY_RECEIVED, RECEIVED allocations
// less cancelled) is below its quantity. The read changes no data (BR27).

const workOrderIds: number[] = [];
// January 2027 in Asia/Jakarta (AC39); the anchor of the Open PO window is the same month.
const JANUARY_2027 = new Date("2027-01-15T05:00:00.000Z");
const FEBRUARY_2027 = new Date("2027-02-15T05:00:00.000Z");

async function cleanup(): Promise<void> {
    setSystemTime();
    await prisma.pOWorkOrderAllocation.deleteMany({ where: { work_order_id: { in: workOrderIds } } });
    await prisma.rMWorkOrder.deleteMany({ where: { id: { in: workOrderIds } } });
    workOrderIds.length = 0;
    await cleanupProdev();
    await cleanupItemQcPos();
}
beforeEach(async () => {
    await cleanup();
    setSystemTime(JANUARY_2027);
});
afterEach(cleanup);

type Allocation = { poItemId: string; qty: number; cancelled?: number };
type WorkOrderSpec = { month: number; year: number; quantity: number; status?: "DRAFT" | "APPROVED" };

async function workOrder(itemId: string, spec: WorkOrderSpec, allocations: Allocation[] = []): Promise<number> {
    const order = await prisma.rMWorkOrder.create({
        data: {
            item_id: itemId, item_type: "RM", month: spec.month, year: spec.year, quantity: spec.quantity,
            status: spec.status ?? "APPROVED", approved_by: ITEM_QC_ACTOR, approved_at: new Date(), created_by: ITEM_QC_ACTOR,
        },
    });
    workOrderIds.push(order.id);
    for (const allocation of allocations) {
        await prisma.pOWorkOrderAllocation.create({
            data: {
                work_order_id: order.id, po_item_id: allocation.poItemId, allocated_qty: allocation.qty,
                cancelled_qty: allocation.cancelled ?? 0, created_by: ITEM_QC_ACTOR,
            },
        });
    }
    return order.id;
}

async function poWithStatus(status: "DRAFT" | "PENDING_APPROVAL" | "ORDERED" | "PARTIALLY_RECEIVED" | "RECEIVED" | "CANCELLED", quantity = 100_000): Promise<ItemQcPo> {
    const po = await seedItemOrderedPo([quantity]);
    await prisma.purchaseOrder.update({ where: { id: po.po_id }, data: { status } });
    return po;
}

describe("PU2 BR25: fetchItemWorkOrderUnboughtMap", () => {
    test("AC39: December 2026 WO of 10,000 with only 6,000 on a DRAFT PO gives the entry with PO 0", async () => {
        const draft = await poWithStatus("DRAFT");
        const itemId = draft.item_ids[0]!;
        await workOrder(itemId, { month: 12, year: 2026, quantity: 10_000 }, [{ poItemId: draft.po_item_ids[0]!, qty: 6_000 }]);

        const map = await fetchItemWorkOrderUnboughtMap(prisma, [itemId], 2027, 1);

        expect(map.get(itemId)).toEqual([{ year: 2026, month: 12, work_order_quantity: 10_000, po_quantity: 0 }]);
    });

    test("AC40: 6,000 on an ORDERED PO and 4,000 on a PARTIALLY_RECEIVED PO give no entry", async () => {
        const ordered = await poWithStatus("ORDERED");
        const partial = await poWithStatus("PARTIALLY_RECEIVED");
        const itemId = ordered.item_ids[0]!;
        await prisma.purchaseOrderItem.update({ where: { id: partial.po_item_ids[0]! }, data: { item_id: itemId } });
        await workOrder(itemId, { month: 12, year: 2026, quantity: 10_000 }, [
            { poItemId: ordered.po_item_ids[0]!, qty: 6_000 },
            { poItemId: partial.po_item_ids[0]!, qty: 4_000 },
        ]);

        const map = await fetchItemWorkOrderUnboughtMap(prisma, [itemId], 2027, 1);

        expect(map.has(itemId)).toBe(false);
    });

    test("AC41: a WO of the current month (January 2027) gives no entry", async () => {
        const po = await poWithStatus("DRAFT");
        const itemId = po.item_ids[0]!;
        await workOrder(itemId, { month: 1, year: 2027, quantity: 5_000 });

        const map = await fetchItemWorkOrderUnboughtMap(prisma, [itemId], 2027, 1);

        expect(map.has(itemId)).toBe(false);
    });

    test("AC42: CANCELLED and PENDING_APPROVAL allocations are not counted; ORDERED 500 gives PO 500", async () => {
        const cancelled = await poWithStatus("CANCELLED");
        const pending = await poWithStatus("PENDING_APPROVAL");
        const ordered = await poWithStatus("ORDERED");
        const itemId = ordered.item_ids[0]!;
        for (const other of [cancelled, pending]) {
            await prisma.purchaseOrderItem.update({ where: { id: other.po_item_ids[0]! }, data: { item_id: itemId } });
        }
        await workOrder(itemId, { month: 12, year: 2026, quantity: 3_000 }, [
            { poItemId: cancelled.po_item_ids[0]!, qty: 1_000 },
            { poItemId: pending.po_item_ids[0]!, qty: 1_500 },
            { poItemId: ordered.po_item_ids[0]!, qty: 500 },
        ]);

        const map = await fetchItemWorkOrderUnboughtMap(prisma, [itemId], 2027, 1);

        expect(map.get(itemId)).toEqual([{ year: 2026, month: 12, work_order_quantity: 3_000, po_quantity: 500 }]);
    });

    test("an allocation quantity cancelled on an ORDERED PO is not counted", async () => {
        const ordered = await poWithStatus("ORDERED");
        const itemId = ordered.item_ids[0]!;
        await workOrder(itemId, { month: 12, year: 2026, quantity: 1_000 }, [{ poItemId: ordered.po_item_ids[0]!, qty: 1_000, cancelled: 400 }]);

        const map = await fetchItemWorkOrderUnboughtMap(prisma, [itemId], 2027, 1);

        expect(map.get(itemId)).toEqual([{ year: 2026, month: 12, work_order_quantity: 1_000, po_quantity: 600 }]);
    });

    test("AC43: an over-ordered WO gives no entry and the existing gap map keeps its 2,000 difference", async () => {
        const ordered = await poWithStatus("ORDERED");
        const itemId = ordered.item_ids[0]!;
        await workOrder(itemId, { month: 12, year: 2026, quantity: 10_000 }, [{ poItemId: ordered.po_item_ids[0]!, qty: 12_000 }]);

        const unbought = await fetchItemWorkOrderUnboughtMap(prisma, [itemId], 2027, 1);
        const gaps = await fetchItemWorkOrderPoGapMap(prisma, [itemId], 2027, 1);

        expect(unbought.has(itemId)).toBe(false);
        expect(gaps.get(itemId)).toEqual([{ year: 2026, month: 12, work_order_quantity: 10_000, po_quantity: 12_000 }]);
    });

    test("AC44: a Prodev WO gives no entry", async () => {
        const po = await poWithStatus("DRAFT");
        const itemId = po.item_ids[0]!;
        const component = await createRmItem("unbought");
        const { projection } = await seedProjection("PU2U", [{ key: "PU2U1", bom: [{ component, quantity: 1 }] }]);
        const order = await createProdevWorkOrder({ itemId, itemType: "RM", projectionId: projection.id, quantity: 500, status: "APPROVED", month: 12, year: 2026 });
        workOrderIds.push(order.id);

        const map = await fetchItemWorkOrderUnboughtMap(prisma, [itemId], 2027, 1);

        expect(map.has(itemId)).toBe(false);
    });

    test("a DRAFT WO gives no entry (BR25: status APPROVED only)", async () => {
        const po = await poWithStatus("DRAFT");
        const itemId = po.item_ids[0]!;
        await workOrder(itemId, { month: 12, year: 2026, quantity: 500, status: "DRAFT" });

        const map = await fetchItemWorkOrderUnboughtMap(prisma, [itemId], 2027, 1);

        expect(map.has(itemId)).toBe(false);
    });

    test("AC46: in February 2027 WO 701 keeps its data and its entry; January 2027 now gives an entry too", async () => {
        const draft = await poWithStatus("DRAFT");
        const itemId = draft.item_ids[0]!;
        const orderId = await workOrder(itemId, { month: 12, year: 2026, quantity: 10_000 }, [{ poItemId: draft.po_item_ids[0]!, qty: 6_000 }]);
        setSystemTime(FEBRUARY_2027);

        const map = await fetchItemWorkOrderUnboughtMap(prisma, [itemId], 2027, 2);

        expect(map.get(itemId)).toEqual([{ year: 2026, month: 12, work_order_quantity: 10_000, po_quantity: 0 }]);
        const kept = await prisma.rMWorkOrder.findUniqueOrThrow({ where: { id: orderId }, include: { po_allocations: true } });
        expect(kept.status).toBe("APPROVED");
        expect(Number(kept.quantity)).toBe(10_000);
        expect(kept.po_allocations.map((a) => Number(a.allocated_qty))).toEqual([6_000]);
    });

    test("keeps only the newest 24 entries, oldest first, when more eligible months fit between an early anchor and the current month", async () => {
        // Anchor January 2025 gives floor January 2023; the clock is January 2027, so 48 months are eligible (more than 24).
        const po = await poWithStatus("DRAFT");
        const itemId = po.item_ids[0]!;
        const seeded: Array<{ year: number; month: number }> = [];
        for (let index = 0; index < 26; index += 1) {
            const key = 2023 * 12 + index; // January 2023 .. February 2025
            seeded.push({ year: Math.floor(key / 12), month: (key % 12) + 1 });
        }
        for (const { year, month } of seeded) await workOrder(itemId, { month, year, quantity: year * 100 + month });

        const map = await fetchItemWorkOrderUnboughtMap(prisma, [itemId], 2025, 1);

        const entries = map.get(itemId)!;
        expect(entries).toHaveLength(24);
        expect(entries).toEqual(
            seeded.slice(2).map(({ year, month }) => ({ year, month, work_order_quantity: year * 100 + month, po_quantity: 0 })),
        );
        expect(entries[0]).toMatchObject({ year: 2023, month: 3 });
        expect(entries[23]).toMatchObject({ year: 2025, month: 2 });
    });

    test("a month outside the 24-month window gives no entry; entries come oldest first", async () => {
        const po = await poWithStatus("DRAFT");
        const itemId = po.item_ids[0]!;
        await workOrder(itemId, { month: 12, year: 2024, quantity: 10 });
        await workOrder(itemId, { month: 1, year: 2025, quantity: 20 });
        await workOrder(itemId, { month: 12, year: 2026, quantity: 30 });

        const map = await fetchItemWorkOrderUnboughtMap(prisma, [itemId], 2027, 1);

        expect(map.get(itemId)).toEqual([
            { year: 2025, month: 1, work_order_quantity: 20, po_quantity: 0 },
            { year: 2026, month: 12, work_order_quantity: 30, po_quantity: 0 },
        ]);
    });

    test("D09: one statement per page, whatever the number of items", async () => {
        const first = await poWithStatus("DRAFT");
        const second = await poWithStatus("DRAFT");
        await workOrder(first.item_ids[0]!, { month: 12, year: 2026, quantity: 10 });
        await workOrder(second.item_ids[0]!, { month: 12, year: 2026, quantity: 20 });
        let calls = 0;
        const counting = {
            $queryRaw: ((...args: Parameters<typeof prisma.$queryRaw>) => {
                calls += 1;
                return prisma.$queryRaw(...args);
            }) as typeof prisma.$queryRaw,
        };

        const map = await fetchItemWorkOrderUnboughtMap(counting, [first.item_ids[0]!, second.item_ids[0]!], 2027, 1);

        expect(calls).toBe(1);
        expect(map.size).toBe(2);
    });

    test("an empty item list reads nothing", async () => {
        const map = await fetchItemWorkOrderUnboughtMap(prisma, [], 2027, 1);

        expect(map.size).toBe(0);
    });
});

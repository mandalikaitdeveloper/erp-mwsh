import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, spyOn, test } from "bun:test";
import { Prisma } from "@prisma/client";
import { Client } from "pg";
import { z } from "zod";
import app from "../../../app.js";
import prisma from "../../../config/prisma.js";
import { encryptAccess } from "../../../lib/paseto.js";
import { getAllPermissions } from "../../../lib/permissions.js";
import { detail } from "../../../modules/application/purchase/po/po.service.js";
import { deriveActiveLineQty, lockPurchaseOrderItems } from "../../../modules/application/purchase/internal/purchase-order.shared.js";
import { ResponsePurchaseOrderSchema } from "@erp/shared/purchase/po/po.schema";
import type { RequestUser } from "../../../types/index.js";
import { TEST_SUPERADMIN_ID } from "../../setup.js";
import { poItemFixture } from "./po-item.fixture.js";
import { cleanupUnitFixtures } from "../../forecast/sign-off/sign-off.fixtures.js";
import { cleanupItemQcPos, seedItemAwaitingIncoming, seedItemOrderedPo } from "./po-item-qc.fixture.js";
import { arriveShipmentOf, cleanupCoverage, receivePhysical, seedCountPo, seedCoverageWarehouse } from "../../qc/incoming/incoming.coverage.fixture.js";

// D9 T8 (BR5, BR8, BR13, BR14): the detail seam of the PO cancel. Every value is read from the PO-level map
// `cancel_capacity` of the raw GET: `room_qty` per line and `allocations[work_order_id]` = active_line_qty (api.md → PO detail).
// No item or allocation object gets a new key (H06, L034).
// bun test --serial src/test/purchase/po/po.active-line-qty.test.ts

const PREFIX = "PALQ-";
const ACTOR = "po-active-line@test.local";
const fixture = poItemFixture(PREFIX);
const system: RequestUser = { id: "system", role: "staff", perms: [], email: ACTOR, is_system: true };
const detailEnvelope = z.object({ status: z.literal("success"), data: ResponsePurchaseOrderSchema });
let token = "";

/** The prefixed PO, item, and WO rows of this file, and the released units of its WOs. */
async function cleanup(): Promise<void> {
    await fixture.cleanup();
    await cleanupUnitFixtures();
}

type AllocationSeed = { allocated: number; cancelled?: number; cancelledLine?: number; id?: string; createdAt?: Date };
type LineSeed = { ordered: number; cancelled?: number; manual?: number; ratio: [number, number]; allocations: AllocationSeed[] };
type SeededPo = { id: string; slug: string; itemSlugs: string[]; woIds: number[][] };

/** An ORDERED item PO with one item per line, the frozen line ratio, and allocations written directly (D9 states after a cancel). */
async function seedPo(lines: LineSeed[]): Promise<SeededPo> {
    const tag = crypto.randomUUID().slice(0, 8);
    const supplier = await fixture.createSupplier(tag);
    const woIds: number[][] = [];
    const itemSlugs: string[] = [];
    const po = await prisma.purchaseOrder.create({
        data: {
            slug: `${PREFIX}po-${tag}`.toLowerCase(), po_number: `${PREFIX}${tag.toUpperCase()}`, supplier_id: supplier.id, source: "MANUAL", status: "ORDERED",
            currency: "IDR", exchange_rate: 1, version: 1, po_date: new Date(), total_amount: 0, total_amount_idr: 0, supplier_payable_amount: 0,
            supplier_payable_amount_idr: 0, created_by: ACTOR, updated_by: ACTOR, ordered_by: ACTOR, ordered_at: new Date(),
        },
    });
    for (const [index, line] of lines.entries()) {
        const item = await fixture.createItem(`${PREFIX}${tag}-${index + 1}`);
        await fixture.linkSupplier(item.id, supplier.id, 1000);
        const row = await prisma.purchaseOrderItem.create({
            data: {
                slug: `${PREFIX}item-${tag}-${index + 1}`.toLowerCase(), po_id: po.id, item_id: item.id, item_type: "RM", unit_id: item.unitId,
                item_unit_ratio_n: line.ratio[0], item_unit_ratio_d: line.ratio[1], rm_code_snapshot: item.sku, rm_name_snapshot: item.sku,
                ordered_qty: line.ordered, cancelled_qty: line.cancelled ?? 0, manual_qty: line.manual ?? 0, unit_price: 1000,
            },
        });
        itemSlugs.push(row.slug);
        const ids: number[] = [];
        for (let month = 1; month <= line.allocations.length; month += 1) {
            const wo = await fixture.createWorkOrder(item.id, month, 2026, 1000);
            ids.push(wo.id);
        }
        woIds.push(ids);
        // Inserted one by one in the given order, so an order test controls the insert order.
        for (const [allocationIndex, allocation] of line.allocations.entries()) {
            await prisma.pOWorkOrderAllocation.create({
                data: {
                    ...(allocation.id === undefined ? {} : { id: allocation.id }),
                    work_order_id: ids[allocationIndex]!, po_item_id: row.id, allocated_qty: allocation.allocated, cancelled_qty: allocation.cancelled ?? 0,
                    cancelled_line_qty: allocation.cancelledLine ?? 0, created_by: ACTOR, ...(allocation.createdAt === undefined ? {} : { created_at: allocation.createdAt }),
                },
            });
        }
    }
    return { id: po.id, slug: po.slug, itemSlugs, woIds };
}

type RawDetail = { items: Array<Record<string, unknown> & { allocations: Array<Record<string, unknown>> }>; cancel_capacity?: unknown };

/** The raw GET detail: asserts the envelope parses with the shared schema (strict item object, H06) and returns the raw JSON. */
async function getRaw(slug: string): Promise<RawDetail> {
    const res = await app.request(`/api/app/purchase/po/${slug}`, { headers: { Authorization: `Bearer ${token}` } });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { data: RawDetail };
    expect(detailEnvelope.safeParse(body).success).toBe(true);
    // DE1: the allocation entries strip a new key on parse, so the raw JSON is the guard for them.
    for (const item of body.data.items) {
        expect(Object.keys(item)).not.toContain("cancel_room_qty");
        expect(Object.keys(item)).not.toContain("active_line_qty");
        for (const allocation of item.allocations) {
            expect(Object.keys(allocation)).not.toContain("active_line_qty");
            expect(Object.keys(allocation)).not.toContain("cancel_room_qty");
            expect(Object.keys(allocation)).not.toContain("cancelled_line_qty");
        }
    }
    return body.data;
}

const capacityOf = (raw: RawDetail, itemSlug: string) => (raw.cancel_capacity as Record<string, unknown> | undefined)?.[itemSlug];

beforeAll(async () => {
    token = await encryptAccess({ sub: TEST_SUPERADMIN_ID, role: "superadmin", perms: getAllPermissions().map((p) => p.key), is_system: true, email: ACTOR });
});

describe("D9 T8: cancel_capacity allocations (BR5, BR14)", () => {
    beforeEach(cleanup);
    afterEach(cleanup);

    test("AC7 (1): after a partial cancel of 2 ROLL at ratio 1/3, the allocation of 1 kg has active_line_qty 1 and the line room 1", async () => {
        const po = await seedPo([{ ordered: 3, cancelled: 2, ratio: [1, 3], allocations: [{ allocated: 1, cancelled: 0.67, cancelledLine: 2 }] }]);

        const raw = await getRaw(po.slug);

        expect(capacityOf(raw, po.itemSlugs[0]!)).toEqual({ room_qty: 1, allocations: { [String(po.woIds[0]![0])]: 1 } });
    });

    test("AC7 (2): after a partial cancel of 1 unit at ratio 1/300, the allocation of 0.01 kg has active_line_qty 2", async () => {
        const po = await seedPo([{ ordered: 3, cancelled: 1, ratio: [1, 300], allocations: [{ allocated: 0.01, cancelled: 0, cancelledLine: 1 }] }]);

        const raw = await getRaw(po.slug);

        expect(capacityOf(raw, po.itemSlugs[0]!)).toEqual({ room_qty: 2, allocations: { [String(po.woIds[0]![0])]: 2 } });
    });

    test("AC7 (3): an allocation closed by rounding (cancelled_qty 1.00 = allocated_qty) reads active_line_qty 0, not 0.01", async () => {
        const po = await seedPo([{ ordered: 3, cancelled: 2.99, ratio: [1, 3], allocations: [{ allocated: 1, cancelled: 1, cancelledLine: 2.99 }] }]);

        const raw = await getRaw(po.slug);

        expect(capacityOf(raw, po.itemSlugs[0]!)).toEqual({ room_qty: 0.01, allocations: { [String(po.woIds[0]![0])]: 0 } });
    });

    test("AC7 (4): at ratio 2/3 the allocation of 1.01 kg reads 1.51 (1.515 rounds down) and the one of 0.01 kg reads 0.01", async () => {
        const po = await seedPo([{ ordered: 1.53, ratio: [2, 3], allocations: [{ allocated: 1.01 }, { allocated: 0.01 }] }]);

        const raw = await getRaw(po.slug);

        const [first, second] = po.woIds[0]!;
        expect(capacityOf(raw, po.itemSlugs[0]!)).toEqual({ room_qty: 1.53, allocations: { [String(first)]: 1.51, [String(second)]: 0.01 } });
    });

    test("a ratio 1/1 line: an allocation of 100 with 30 cancelled reads active_line_qty 70", async () => {
        const po = await seedPo([{ ordered: 100, cancelled: 30, ratio: [1, 1], allocations: [{ allocated: 100, cancelled: 30, cancelledLine: 30 }] }]);

        const raw = await getRaw(po.slug);

        expect(capacityOf(raw, po.itemSlugs[0]!)).toEqual({ room_qty: 70, allocations: { [String(po.woIds[0]![0])]: 70 } });
    });
});

describe("D9 T8: the stable allocation order (BR8)", () => {
    beforeEach(cleanup);
    afterEach(cleanup);

    test("AC16: allocations with one created_at are listed by id, and an earlier created_at comes first, whatever the insert order", async () => {
        const later = new Date("2026-12-01T00:00:00.000Z");
        const earlier = new Date("2026-11-01T00:00:00.000Z");
        // Insert order: the larger id first; the earliest allocation has the largest id (L481: tie-break opposite to the main order).
        const po = await seedPo([{ ordered: 300, ratio: [1, 1], allocations: [
            { allocated: 100, id: "00000000-0000-4000-8000-000000000002", createdAt: later },
            { allocated: 100, id: "00000000-0000-4000-8000-000000000001", createdAt: later },
            { allocated: 100, id: "00000000-0000-4000-8000-000000000003", createdAt: earlier },
        ] }]);
        const [second, first, earliest] = po.woIds[0]!;

        const raw = await getRaw(po.slug);

        expect(raw.items[0]!.allocations.map((allocation) => allocation.work_order_id)).toEqual([earliest, first, second]);
    });
});

describe("D9 T8: cancel_capacity room_qty (BR13)", () => {
    test("AC26 (1): open_qty 100 with an active Incoming of 60 gives room_qty 40", async () => {
        await cleanupItemQcPos();
        try {
            const po = await seedItemOrderedPo([100]);
            await seedItemAwaitingIncoming(po, 60);

            const raw = await getRaw(po.po_slug);

            expect(raw.items[0]!.open_qty).toBe(100);
            expect(capacityOf(raw, po.po_item_slugs[0]!)).toEqual({ room_qty: 40, allocations: {} });
        } finally {
            await cleanupItemQcPos();
        }
    });

    test("AC26 (2): a COUNT Incoming lot of 30 received and not counted gives open_qty 100 and room_qty 70", async () => {
        await cleanupCoverage();
        try {
            const po = await seedCountPo(100);
            const warehouse = await seedCoverageWarehouse();
            const { incomingSlug } = await arriveShipmentOf(po, 30, warehouse);
            await receivePhysical(po, incomingSlug, 30);

            const raw = await getRaw(po.po_slug);

            expect(raw.items[0]!.open_qty).toBe(100);
            expect((capacityOf(raw, po.po_item_slugs[0]!) as { room_qty: number }).room_qty).toBe(70);
        } finally {
            await cleanupCoverage();
        }
    });
});

describe("D9 T8: read shape and the locked line projection", () => {
    beforeEach(cleanup);
    afterEach(cleanup);

    test("D04: the detail of a PO with 1 line and with 3 lines runs the same number of queries", async () => {
        const countQueries = async (slug: string): Promise<number> => {
            const querySpy = spyOn(Client.prototype, "query");
            querySpy.mockClear();
            try {
                await detail(slug, system);
                return querySpy.mock.calls.length;
            } finally {
                querySpy.mockRestore();
            }
        };
        const line = (): LineSeed => ({ ordered: 3, cancelled: 1, ratio: [1, 3], allocations: [{ allocated: 0.5, cancelled: 0.17, cancelledLine: 0.5 }, { allocated: 0.5 }] });
        const one = await seedPo([line()]);
        const three = await seedPo([line(), line(), line()]);

        const oneCount = await countQueries(one.slug);
        const threeCount = await countQueries(three.slug);

        expect(oneCount).toBeGreaterThan(0);
        expect(threeCount).toBe(oneCount);
    });

    test("P1-R1-F4: the locked line projection carries the frozen ratio", async () => {
        const po = await seedPo([{ ordered: 3, ratio: [1, 3], allocations: [] }]);

        const rows = await prisma.$transaction((tx) => lockPurchaseOrderItems(tx, po.id));

        expect(rows.map((row) => [String(row.item_unit_ratio_n), String(row.item_unit_ratio_d)])).toEqual([["1", "3"]]);
    });
});

describe("D9 T8: deriveActiveLineQty (unit)", () => {
    const allocation = (allocated: number, cancelled: number, cancelledLine: number) => ({
        allocated_qty: new Prisma.Decimal(allocated), cancelled_qty: new Prisma.Decimal(cancelled), cancelled_line_qty: new Prisma.Decimal(cancelledLine),
    });

    test("AC5: an allocation of 5 on a line with no ratio, after 2 is taken, has active_line_qty 3 (factor 1)", () => {
        expect(deriveActiveLineQty(allocation(5, 2, 2), null).toNumber()).toBe(3);
    });

    test("BR14: a closed allocation reads 0 whatever cancelled_line_qty holds", () => {
        expect(deriveActiveLineQty(allocation(1, 1, 2.99), { n: "1", d: "3" }).toNumber()).toBe(0);
    });

    test("BR5: floor2 of the exact line value, never half up", () => {
        expect(deriveActiveLineQty(allocation(1.01, 0, 0), { n: "2", d: "3" }).toNumber()).toBe(1.51);
    });

    test("BR5: the value is not below 0 when cancelled_line_qty passes floor2 of the line value", () => {
        expect(deriveActiveLineQty(allocation(0.01, 0, 3.01), { n: "1", d: "300" }).toNumber()).toBe(0);
    });
});

afterAll(cleanup);

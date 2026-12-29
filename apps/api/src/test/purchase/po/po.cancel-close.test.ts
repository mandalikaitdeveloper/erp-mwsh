import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import app from "../../../app.js";
import prisma from "../../../config/prisma.js";
import { encryptAccess } from "../../../lib/paseto.js";
import { getAllPermissions } from "../../../lib/permissions.js";
import { detail, fetchReservedByWorkOrder } from "../../../modules/application/purchase/po/po.service.js";
import { cancelRemainderForTest } from "../../fixtures/cancel-remainder.js";
import { amendNowForTest } from "../../fixtures/revision.js";
import type { PurchaseOrderCancellationDTO } from "@erp/shared/purchase/po/po.schema";
import type { RequestUser } from "../../../types/index.js";
import { TEST_SUPERADMIN_ID } from "../../setup.js";
import { cleanupUnitFixtures } from "../../forecast/sign-off/sign-off.fixtures.js";
import { arriveShipmentOf, cleanupCoverage, countLot, receivePhysical, seedCountPo, seedCoverageWarehouse } from "../../qc/incoming/incoming.coverage.fixture.js";
import { MATCHES_SJ } from "../../qc/incoming/incoming.count-body.fixture.js";
import { poItemFixture } from "./po-item.fixture.js";
import { cleanupItemQcPos, seedItemAwaitingIncoming, seedItemOrderedPo, seedItemReceipt, type ItemQcPo } from "./po-item-qc.fixture.js";

// D9 T10 (BR7, BR8, BR9, BR13, BR14, BR16): the close of a PO line. A cancel whose `cancel_qty` equals the line `open_qty`
// is a close. It is refused (422, close message) while an active Incoming or an uncounted receipt holds part of the line.
// Otherwise the server derives the split over the allocations that are not closed, in the stable order, by RA1 + RB1.
// bun test --serial src/test/purchase/po/po.cancel-close.test.ts

const PREFIX = "PCCL-";
const ACTOR = "po-cancel-close@test.local";
const CLOSE_MESSAGE = "Sisa item {slug} masih tertahan Incoming yang belum diterima atau barang diterima yang belum dihitung QC. Selesaikan atau batalkan Incoming yang belum diterima, atau tunggu hitung QC.";
const fixture = poItemFixture(PREFIX);
const system: RequestUser = { id: "system", role: "staff", perms: [], email: ACTOR, is_system: true };
let superToken = "";

type AllocationSeed = { allocated: number; cancelled?: number; cancelledLine?: number; id?: string; createdAt?: Date };
type LineSeed = {
    ordered: number; cancelled?: number; manual?: number; ratio: [number, number]; allocations?: AllocationSeed[];
    // Quantity already received and counted (a direct RECEIPT of the coverage), in the line unit.
    received?: number;
};
type SeededPo = { id: string; slug: string; warehouseId: string; items: Array<{ id: string; slug: string }>; woIds: number[][]; allocationIds: string[][] };

/** An ORDERED item PO with the frozen line ratio, allocations written directly, and an optional received quantity per line. */
async function seedPo(lines: LineSeed[]): Promise<SeededPo> {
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
    const items: SeededPo["items"] = [];
    const woIds: number[][] = [];
    const allocationIds: string[][] = [];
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
        items.push({ id: row.id, slug: row.slug });
        const ids: number[] = [];
        const allocations: string[] = [];
        for (const [allocationIndex, allocation] of (line.allocations ?? []).entries()) {
            const wo = await fixture.createWorkOrder(item.id, allocationIndex + 1, 2026, 1000);
            ids.push(wo.id);
            const created = await prisma.pOWorkOrderAllocation.create({
                data: {
                    ...(allocation.id === undefined ? {} : { id: allocation.id }), ...(allocation.createdAt === undefined ? {} : { created_at: allocation.createdAt }),
                    work_order_id: wo.id, po_item_id: row.id, allocated_qty: allocation.allocated, cancelled_qty: allocation.cancelled ?? 0,
                    cancelled_line_qty: allocation.cancelledLine ?? 0, created_by: ACTOR,
                },
            });
            allocations.push(created.id);
        }
        woIds.push(ids);
        allocationIds.push(allocations);
    }
    for (const [index, line] of lines.entries()) {
        if (line.received === undefined) continue;
        await seedItemReceipt({ po_id: po.id, warehouse_id: warehouse.id, po_item_ids: items.map((item) => item.id) } as never, { item_index: index, qty: line.received });
    }
    return { id: po.id, slug: po.slug, warehouseId: warehouse.id, items, woIds, allocationIds };
}

async function cleanup(): Promise<void> {
    const mine = { po: { supplier: { code: { startsWith: `${PREFIX.toUpperCase()}S-` } } } };
    await prisma.purchaseReceiptItem.deleteMany({ where: { po_item: mine } });
    await prisma.purchaseReceipt.deleteMany({ where: mine });
    await prisma.purchaseOrderCharge.deleteMany({ where: mine });
    // The Incoming and count seeds of AC26 sit on `PIQC-` POs; their allocations go first (Restrict FKs).
    await prisma.pOWorkOrderAllocation.deleteMany({ where: { po_item: { po: { supplier: { code: { startsWith: "PIQC-S-" } } } } } });
    await cleanupCoverage();
    await cleanupItemQcPos();
    await fixture.cleanup();
    await prisma.warehouse.deleteMany({ where: { slug: { startsWith: PREFIX.toLowerCase() } } });
    await cleanupUnitFixtures();
    await prisma.loggingActivity.deleteMany({ where: { email: ACTOR } });
}

/** Every stored value that a cancel can change: the PO version and status, the line `cancelled_qty`, and both allocation columns. */
async function storedState(poId: string): Promise<unknown> {
    const po = await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: poId }, select: { version: true, status: true } });
    const items = await prisma.purchaseOrderItem.findMany({ where: { po_id: poId }, orderBy: { slug: "asc" }, select: { slug: true, cancelled_qty: true } });
    const allocations = await prisma.pOWorkOrderAllocation.findMany({ where: { po_item: { po_id: poId } }, orderBy: { id: "asc" }, select: { id: true, cancelled_qty: true, cancelled_line_qty: true } });
    return JSON.parse(JSON.stringify({ po, items, allocations }));
}

/** [cancelled_line_qty, cancelled_qty] of one allocation. */
async function allocationOf(id: string): Promise<[number, number]> {
    const row = await prisma.pOWorkOrderAllocation.findUniqueOrThrow({ where: { id }, select: { cancelled_line_qty: true, cancelled_qty: true } });
    return [row.cancelled_line_qty.toNumber(), row.cancelled_qty.toNumber()];
}
const pairsOf = async (ids: string[]): Promise<Array<[number, number]>> => Promise.all(ids.map(allocationOf));
const lineCancelledOf = async (id: string): Promise<number> => (await prisma.purchaseOrderItem.findUniqueOrThrow({ where: { id }, select: { cancelled_qty: true } })).cancelled_qty.toNumber();
const versionOf = async (id: string): Promise<number> => (await prisma.purchaseOrder.findUniqueOrThrow({ where: { id }, select: { version: true } })).version;
const statusOf = async (id: string): Promise<string> => (await prisma.purchaseOrder.findUniqueOrThrow({ where: { id }, select: { status: true } })).status;
/** The WO reservation (allocated − cancelled) of each work order, in the order given; a WO without a row reads 0. */
const reservationsOf = async (woIds: number[]): Promise<number[]> => {
    const reserved = await fetchReservedByWorkOrder(prisma, woIds);
    return woIds.map((id) => reserved.get(id)?.toNumber() ?? 0);
};

/** One cancellation; the new dialog marks it with `cancel_unit: "LINE"` (BR16). */
const cancellation = (itemSlug: string, cancelQty: number, allocations: Array<[number, number]> = [], manual = 0, marked = true): PurchaseOrderCancellationDTO => ({
    item_slug: itemSlug, cancel_qty: cancelQty, manual_cancel_qty: manual,
    allocation_cancellations: allocations.map(([workOrderId, qty]) => ({ work_order_id: workOrderId, cancel_qty: qty })),
    ...(marked ? { cancel_unit: "LINE" as const } : {}),
});
/** A close with the empty split, the body of the new dialog (RA3). */
const closeOf = (itemSlug: string, qty: number): PurchaseOrderCancellationDTO => cancellation(itemSlug, qty);
const bodyOf = (version: number, cancellations: PurchaseOrderCancellationDTO[]) => ({ expected_version: version, reason: "Supplier tidak bisa kirim sisa", cancellations });
// The cancel endpoint stores a request (T14); the effect of a cancel runs through the core of the approve.
const cancelAs = async (po: { slug: string; id: string }, cancellations: PurchaseOrderCancellationDTO[]) =>
    cancelRemainderForTest(po.slug, bodyOf(await versionOf(po.id), cancellations), system, ACTOR);
const patch = async (po: { slug: string; id: string }, cancellations: PurchaseOrderCancellationDTO[]) => app.request(`/api/app/purchase/po/${po.slug}/cancel`, {
    method: "PATCH",
    headers: { Authorization: `Bearer ${superToken}`, "Content-Type": "application/json" },
    body: JSON.stringify({ ...bodyOf(await versionOf(po.id), cancellations), idempotency_key: crypto.randomUUID() }),
});

// AC8 line: 2 ROLL at 100 PCS per ROLL, an allocation of 100 PCS, a manual part of 1 ROLL.
const ac8Line = (): LineSeed => ({ ordered: 2, manual: 1, ratio: [100, 1], allocations: [{ allocated: 100 }] });
// AC16 line: 200 PCS at 1/1, two WOs of 100 PCS each with one `created_at`, inserted in the reverse of the `id` order, 100 PCS received.
const ac16Line = (): LineSeed => {
    const createdAt = new Date("2026-12-01T00:00:00.000Z");
    return { ordered: 200, ratio: [1, 1], received: 100, allocations: [{ allocated: 100, id: "pccl-b", createdAt }, { allocated: 100, id: "pccl-a", createdAt }] };
};

beforeAll(async () => {
    superToken = await encryptAccess({ sub: TEST_SUPERADMIN_ID, role: "superadmin", perms: getAllPermissions().map((p) => p.key), is_system: true, email: ACTOR });
});
beforeEach(cleanup);
afterEach(cleanup);
afterAll(cleanup);

describe("BR7, BR9: a close with the empty split (server half of AC8)", () => {
    test("AC8 / AB10 control: the empty-split close of 2 ROLL without cancel_unit answers 200; the allocation stores 1 × 100 = 100 PCS and the reservation is 0", async () => {
        const po = await seedPo([ac8Line()]);

        await cancelAs(po, [cancellation(po.items[0]!.slug, 2, [], 0, false)]);

        expect(await lineCancelledOf(po.items[0]!.id)).toBe(2);
        expect(await allocationOf(po.allocationIds[0]![0]!)).toEqual([1, 100]);
        expect(await reservationsOf(po.woIds[0]!)).toEqual([0]);
    });

    test("AC8: the new dialog close (the empty split with cancel_unit LINE) stores 100 PCS and ends the PO CANCELLED", async () => {
        const po = await seedPo([ac8Line()]);

        await cancelAs(po, [closeOf(po.items[0]!.slug, 2)]);

        expect(await allocationOf(po.allocationIds[0]![0]!)).toEqual([1, 100]);
        expect(await lineCancelledOf(po.items[0]!.id)).toBe(2);
        expect(await statusOf(po.id)).toBe("CANCELLED");
        expect(await reservationsOf(po.woIds[0]!)).toEqual([0]);
    });

    test("AC8: a partial cancel of 1 ROLL with the allocation entry 1 in ROLL stores 100 PCS", async () => {
        const po = await seedPo([ac8Line()]);

        await cancelAs(po, [cancellation(po.items[0]!.slug, 1, [[po.woIds[0]![0]!, 1]])]);

        expect(await allocationOf(po.allocationIds[0]![0]!)).toEqual([1, 100]);
        expect(await lineCancelledOf(po.items[0]!.id)).toBe(1);
        expect(await reservationsOf(po.woIds[0]!)).toEqual([0]);
    });

    test("AC10: with 100 of 200 PCS received, the close of the 100 PCS remainder with the whole split on the manual bucket takes 100 PCS from the allocation", async () => {
        const po = await seedPo([{ ordered: 200, ratio: [1, 1], received: 100, allocations: [{ allocated: 200 }] }]);

        await cancelAs(po, [cancellation(po.items[0]!.slug, 100, [], 100)]);

        expect(await allocationOf(po.allocationIds[0]![0]!)).toEqual([100, 100]);
        expect(await lineCancelledOf(po.items[0]!.id)).toBe(100);
        expect(await reservationsOf(po.woIds[0]!)).toEqual([100]);
    });

    test("AC11: after an old manual cancel of 50 (line cancelled 50, running total 0), the close of the 150 PCS remainder works and the allocation takes 150", async () => {
        const po = await seedPo([{ ordered: 200, cancelled: 50, ratio: [1, 1], allocations: [{ allocated: 200 }] }]);

        await cancelAs(po, [closeOf(po.items[0]!.slug, 150)]);

        expect(await allocationOf(po.allocationIds[0]![0]!)).toEqual([150, 150]);
        expect(await lineCancelledOf(po.items[0]!.id)).toBe(200);
        expect(await statusOf(po.id)).toBe("CANCELLED");
    });

    test("AC12: at ratio 3/2 the close of 0.02 unit over three allocations of 0.01 kg stores 0.01 kg on each, the running totals 0.01, 0.01, 0.00, and a reservation of 0", async () => {
        const po = await seedPo([{ ordered: 0.02, ratio: [3, 2], allocations: [{ allocated: 0.01 }, { allocated: 0.01 }, { allocated: 0.01 }] }]);

        await cancelAs(po, [closeOf(po.items[0]!.slug, 0.02)]);

        expect(await pairsOf(po.allocationIds[0]!)).toEqual([[0.01, 0.01], [0.01, 0.01], [0, 0.01]]);
        expect(await lineCancelledOf(po.items[0]!.id)).toBe(0.02);
        expect(await reservationsOf(po.woIds[0]!)).toEqual([0, 0, 0]);
    });

    test("AC12: on a copy, a partial cancel of 0.01 unit answers 422 in the manual bucket and in an allocation bucket (exact 0.015 kg > 0.01 kg)", async () => {
        const po = await seedPo([{ ordered: 0.02, ratio: [3, 2], allocations: [{ allocated: 0.01 }, { allocated: 0.01 }, { allocated: 0.01 }] }]);
        const before = await storedState(po.id);

        await expect(cancelAs(po, [cancellation(po.items[0]!.slug, 0.01, [], 0.01)])).rejects.toMatchObject({ statusCode: 422 });
        await expect(cancelAs(po, [cancellation(po.items[0]!.slug, 0.01, [[po.woIds[0]![0]!, 0.01]])])).rejects.toMatchObject({ statusCode: 422 });

        expect(await storedState(po.id)).toEqual(before);
    });
});

describe("RA1 + RB1: the storage rule of a close over many allocations", () => {
    test("AC13: ratio 10 kg, allocations 0.03, 0.08, 0.09 kg, 0.01 of 0.02 unit received: the close of 0.01 stores (0.01; 0.03), (0; 0), (0; 0) and leaves 0.17 kg reserved", async () => {
        const po = await seedPo([{ ordered: 0.02, ratio: [10, 1], received: 0.01, allocations: [{ allocated: 0.03 }, { allocated: 0.08 }, { allocated: 0.09 }] }]);

        await cancelAs(po, [closeOf(po.items[0]!.slug, 0.01)]);

        expect(await pairsOf(po.allocationIds[0]!)).toEqual([[0.01, 0.03], [0, 0], [0, 0]]);
        expect(await lineCancelledOf(po.items[0]!.id)).toBe(0.01);
        expect(await reservationsOf(po.woIds[0]!)).toEqual([0, 0.08, 0.09]);
    });

    test("AC14: ratio 6 kg, allocations 0.02, 0.05, 0.05 kg, 0.01 of 0.02 unit received: the close of 0.01 stores (0.01; 0.02), (0; 0), (0; 0) and leaves 0.10 kg reserved", async () => {
        const po = await seedPo([{ ordered: 0.02, ratio: [6, 1], received: 0.01, allocations: [{ allocated: 0.02 }, { allocated: 0.05 }, { allocated: 0.05 }] }]);

        await cancelAs(po, [closeOf(po.items[0]!.slug, 0.01)]);

        expect(await pairsOf(po.allocationIds[0]!)).toEqual([[0.01, 0.02], [0, 0], [0, 0]]);
        expect(await reservationsOf(po.woIds[0]!)).toEqual([0, 0.05, 0.05]);
    });

    test("AC15: ratio 5 kg, allocations 0.01, 0.01, 0.04, 0.04 kg: the tie goes to the first allocation: (0.01; 0.01), (0; 0.01), (0; 0), (0; 0); 0.08 kg stays reserved", async () => {
        const po = await seedPo([{ ordered: 0.02, ratio: [5, 1], received: 0.01, allocations: [{ allocated: 0.01 }, { allocated: 0.01 }, { allocated: 0.04 }, { allocated: 0.04 }] }]);

        await cancelAs(po, [closeOf(po.items[0]!.slug, 0.01)]);

        expect(await pairsOf(po.allocationIds[0]!)).toEqual([[0.01, 0.01], [0, 0.01], [0, 0], [0, 0]]);
        expect(await reservationsOf(po.woIds[0]!)).toEqual([0, 0, 0.04, 0.04]);
    });
});

describe("RB1: the partly filled allocation with a positive floor2 share (B1-R1-F3)", () => {
    test("ratio 0.4 kg, allocations 0.01 and 0.03 kg, 0.01 of 0.10 unit received: the close of 0.09 stores (0.03; 0.01) and (0.06; 0.02) and leaves 0.01 kg reserved", async () => {
        // e = 0.025 and 0.075; P = 0.09. a1 closes (R = 0.065), a2 is partly filled with f = 0.065: share floor2 = 0.06 unit, half_up2(0.06 × 0.4) = 0.02 kg.
        // T = 0.09 − 0.06 − floor2(0.025) = 0.01 goes to a1: share 0.02 + 0.01 = 0.03 unit, cancelled_qty = allocated_qty = 0.01 kg.
        // T-R2-F2: distinct created_at values, so the walk always reads the 0.01 kg allocation first (RA2), whatever the ids are.
        const po = await seedPo([{
            ordered: 0.1, ratio: [2, 5], received: 0.01,
            allocations: [{ allocated: 0.01, createdAt: new Date("2026-12-01T00:00:01.000Z") }, { allocated: 0.03, createdAt: new Date("2026-12-01T00:00:02.000Z") }],
        }]);

        await cancelAs(po, [closeOf(po.items[0]!.slug, 0.09)]);

        expect(await pairsOf(po.allocationIds[0]!)).toEqual([[0.03, 0.01], [0.06, 0.02]]);
        expect(await lineCancelledOf(po.items[0]!.id)).toBe(0.09);
        expect(await reservationsOf(po.woIds[0]!)).toEqual([0, 0.01]);
    });
});

describe("BR8, BR9: the stable order and the split of a close", () => {
    test("AC16: two WOs of 100 PCS with one created_at and reversed ids: the close of 100 closes the smaller id; the detail lists it first", async () => {
        const po = await seedPo([ac16Line()]);
        const [woB, woA] = po.woIds[0]!;

        await cancelAs(po, [closeOf(po.items[0]!.slug, 100)]);

        expect(await allocationOf("pccl-a")).toEqual([100, 100]);
        expect(await allocationOf("pccl-b")).toEqual([0, 0]);
        expect(await reservationsOf([woA!, woB!])).toEqual([0, 100]);
        const view = await detail(po.slug, system);
        expect(view.items?.[0]?.allocations?.map((allocation) => allocation.work_order_id)).toEqual([woA!, woB!]);
    });

    test("AC17 (i): the close of 100 with the split 60 + 30 (sum 90) answers 422 and changes nothing", async () => {
        const po = await seedPo([ac16Line()]);
        const [woB, woA] = po.woIds[0]!;
        const before = await storedState(po.id);

        await expect(cancelAs(po, [cancellation(po.items[0]!.slug, 100, [[woA!, 60], [woB!, 30]])])).rejects.toMatchObject({ statusCode: 422, code: "VALIDATION_ERROR" });

        expect(await storedState(po.id)).toEqual(before);
    });

    test("AC17 (ii): a partial cancel of 50 with the empty split answers 422 and changes nothing", async () => {
        const po = await seedPo([ac16Line()]);
        const before = await storedState(po.id);

        await expect(cancelAs(po, [cancellation(po.items[0]!.slug, 50)])).rejects.toMatchObject({ statusCode: 422, code: "VALIDATION_ERROR" });

        expect(await storedState(po.id)).toEqual(before);
    });

    test("AC17 (iii): the close of 100 with the split 100 on the later WO adds up, so the server ignores it: the smaller id takes the 100 PCS", async () => {
        const po = await seedPo([ac16Line()]);
        const [woB, woA] = po.woIds[0]!;

        await cancelAs(po, [cancellation(po.items[0]!.slug, 100, [[woB!, 100]])]);

        expect(await allocationOf("pccl-a")).toEqual([100, 100]);
        expect(await allocationOf("pccl-b")).toEqual([0, 0]);
        expect(await reservationsOf([woA!, woB!])).toEqual([0, 100]);
    });
});

describe("BR14: a closed allocation is skipped by a later close", () => {
    /** The second open line keeps the PO `PARTIALLY_RECEIVED`, so the amend of the first line is allowed. */
    const secondLine = (): LineSeed => ({ ordered: 5, manual: 5, ratio: [1, 1], received: 1 });
    const amendTo = async (po: SeededPo, orderedQty: number) => {
        const stored = await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: po.id }, select: { version: true } });
        // PU3 (N10): a quantity change now waits for approval; the test needs the applied change of the old amend.
        return amendNowForTest(po.slug, {
            idempotency_key: crypto.randomUUID(), expected_version: stored.version, reason: "Tambah qty",
            items: [{ item_slug: po.items[0]!.slug, ordered_qty: orderedQty }],
        } as Parameters<typeof amendNowForTest>[1], system, ACTOR);
    };

    test("AC27: after the first close (0; 0.03), (0; 0.03), (0.01; 0.04), (0; 0) the amend changes nothing; the second close stores (0.01; 0.10) on the fourth", async () => {
        const po = await seedPo([
            { ordered: 0.02, ratio: [10, 1], received: 0.01, allocations: [{ allocated: 0.03 }, { allocated: 0.03 }, { allocated: 0.04 }, { allocated: 0.1 }] },
            secondLine(),
        ]);
        const slug = po.items[0]!.slug;

        await cancelAs(po, [closeOf(slug, 0.01)]);

        expect(await pairsOf(po.allocationIds[0]!)).toEqual([[0, 0.03], [0, 0.03], [0.01, 0.04], [0, 0]]);
        expect(await reservationsOf(po.woIds[0]!)).toEqual([0, 0, 0, 0.1]);

        await amendTo(po, 0.03);

        expect(await pairsOf(po.allocationIds[0]!)).toEqual([[0, 0.03], [0, 0.03], [0.01, 0.04], [0, 0]]);
        expect(await reservationsOf(po.woIds[0]!)).toEqual([0, 0, 0, 0.1]);

        await cancelAs(po, [closeOf(slug, 0.01)]);

        expect(await pairsOf(po.allocationIds[0]!)).toEqual([[0, 0.03], [0, 0.03], [0.01, 0.04], [0.01, 0.1]]);
        expect(await reservationsOf(po.woIds[0]!)).toEqual([0, 0, 0, 0]);
    });

    test("AC28: after the first close (0.01; 0.01), (0.01; 0.01), (0; 0.01), (0; 0) the amend changes nothing; the second close stores (0.02; 0.03) on the fourth and the third is not charged again", async () => {
        const po = await seedPo([
            { ordered: 0.04, ratio: [3, 2], received: 0.02, allocations: [{ allocated: 0.01 }, { allocated: 0.01 }, { allocated: 0.01 }, { allocated: 0.03 }] },
            secondLine(),
        ]);
        const slug = po.items[0]!.slug;

        await cancelAs(po, [closeOf(slug, 0.02)]);

        expect(await pairsOf(po.allocationIds[0]!)).toEqual([[0.01, 0.01], [0.01, 0.01], [0, 0.01], [0, 0]]);
        expect(await reservationsOf(po.woIds[0]!)).toEqual([0, 0, 0, 0.03]);

        await amendTo(po, 0.06);

        // B1-R1-F5: the amend changes neither cancel column of any allocation, not only the reservation.
        expect(await pairsOf(po.allocationIds[0]!)).toEqual([[0.01, 0.01], [0.01, 0.01], [0, 0.01], [0, 0]]);
        expect(await reservationsOf(po.woIds[0]!)).toEqual([0, 0, 0, 0.03]);

        await cancelAs(po, [closeOf(slug, 0.02)]);

        expect(await pairsOf(po.allocationIds[0]!)).toEqual([[0.01, 0.01], [0.01, 0.01], [0, 0.01], [0.02, 0.03]]);
        expect(await reservationsOf(po.woIds[0]!)).toEqual([0, 0, 0, 0]);
    });

    test("AC29 (1): the allocation closed by rounding (2.99; 1.00) stays; the close of the last 0.01 ROLL goes to the manual part; the line is cancelled 3", async () => {
        const po = await seedPo([{ ordered: 3, cancelled: 2.99, ratio: [1, 3], allocations: [{ allocated: 1, cancelled: 1, cancelledLine: 2.99 }] }]);

        await cancelAs(po, [closeOf(po.items[0]!.slug, 0.01)]);

        expect(await allocationOf(po.allocationIds[0]![0]!)).toEqual([2.99, 1]);
        expect(await lineCancelledOf(po.items[0]!.id)).toBe(3);
        expect(await reservationsOf(po.woIds[0]!)).toEqual([0]);
    });
});

describe("BR13: a close is refused while an Incoming or an uncounted receipt holds part of the line", () => {
    /** The line of AC26: 100 PCS at 1/1, no manual part, one allocation of 100 PCS. */
    async function allocateWholeLine(po: ItemQcPo): Promise<{ allocationId: string; woId: number }> {
        await prisma.purchaseOrderItem.update({ where: { id: po.po_item_ids[0]! }, data: { manual_qty: 0 } });
        const wo = await fixture.createWorkOrder(po.item_ids[0]!, 1, 2026, 1000);
        const allocation = await prisma.pOWorkOrderAllocation.create({
            data: { work_order_id: wo.id, po_item_id: po.po_item_ids[0]!, allocated_qty: 100, cancelled_qty: 0, cancelled_line_qty: 0, created_by: ACTOR },
        });
        return { allocationId: allocation.id, woId: wo.id };
    }
    const closeRefusal = (slug: string) => CLOSE_MESSAGE.replace("{slug}", slug);
    const roomOf = async (po: ItemQcPo): Promise<{ open: number; room: number }> => {
        const view = await detail(po.po_slug, system);
        return { open: view.items![0]!.open_qty, room: view.cancel_capacity![po.po_item_slugs[0]!]!.room_qty };
    };

    test("AC26 (1): open 100 with an active Incoming of 60: the close answers the close message on cancellations[0].cancel_qty; partial 40 stores (40; 40); after the Incoming is cancelled the close of 60 works", async () => {
        const po = await seedItemOrderedPo([100]);
        const incoming = await seedItemAwaitingIncoming(po, 60);
        const { allocationId, woId } = await allocateWholeLine(po);
        const slug = po.po_item_slugs[0]!;
        const target = { slug: po.po_slug, id: po.po_id };
        expect(await roomOf(po)).toEqual({ open: 100, room: 40 });
        const before = await storedState(po.po_id);

        const refused = await patch(target, [closeOf(slug, 100)]);

        expect(refused.status).toBe(422);
        const refusal = (await refused.json()) as { message: string; details: unknown };
        expect(refusal.message).toBe(closeRefusal(slug));
        expect(refusal.details).toEqual([{ path: ["cancellations", 0, "cancel_qty"], message: closeRefusal(slug) }]);
        expect(await storedState(po.po_id)).toEqual(before);

        await cancelAs(target, [cancellation(slug, 40, [[woId, 40]])]);

        expect(await allocationOf(allocationId)).toEqual([40, 40]);
        expect(await reservationsOf([woId])).toEqual([60]);

        await prisma.qCIncoming.update({ where: { id: incoming.id }, data: { status: "CANCELLED", cancel_reason: "Batal", cancelled_by: ACTOR, cancelled_at: new Date() } });
        expect(await roomOf(po)).toEqual({ open: 60, room: 60 });
        await cancelAs(target, [closeOf(slug, 60)]);

        expect(await allocationOf(allocationId)).toEqual([100, 100]);
        expect(await lineCancelledOf(po.po_item_ids[0]!)).toBe(100);
        expect(await reservationsOf([woId])).toEqual([0]);
    });

    test("AC26 (2): a COUNT lot of 30 received and not counted: open 100, room 70, the close answers 422, partial 40 stores (40; 40); after the count, open 30 and room 30, the close of 30 stores (70; 70)", async () => {
        const po = await seedCountPo(100);
        const warehouse = await seedCoverageWarehouse();
        const { allocationId, woId } = await allocateWholeLine(po);
        const slug = po.po_item_slugs[0]!;
        const target = { slug: po.po_slug, id: po.po_id };
        const { incomingSlug } = await arriveShipmentOf(po, 30, warehouse);
        await receivePhysical(po, incomingSlug, 30);
        expect(await roomOf(po)).toEqual({ open: 100, room: 70 });
        const before = await storedState(po.po_id);

        const refused = await patch(target, [closeOf(slug, 100)]);

        expect(refused.status).toBe(422);
        expect(((await refused.json()) as { message: string }).message).toBe(closeRefusal(slug));
        expect(await storedState(po.po_id)).toEqual(before);

        await cancelAs(target, [cancellation(slug, 40, [[woId, 40]])]);
        expect(await allocationOf(allocationId)).toEqual([40, 40]);

        await countLot(incomingSlug, MATCHES_SJ);
        expect(await roomOf(po)).toEqual({ open: 30, room: 30 });
        await cancelAs(target, [closeOf(slug, 30)]);

        expect(await allocationOf(allocationId)).toEqual([70, 70]);
        expect(await reservationsOf([woId])).toEqual([30]);
    });

    test("a partial cancel above the room (not a close) keeps the room message", async () => {
        const po = await seedItemOrderedPo([100]);
        await seedItemAwaitingIncoming(po, 60);
        const before = await storedState(po.po_id);

        await expect(cancelAs({ slug: po.po_slug, id: po.po_id }, [cancellation(po.po_item_slugs[0]!, 41, [], 41)])).rejects.toThrow("Qty pembatalan melebihi sisa outstanding");

        expect(await storedState(po.po_id)).toEqual(before);
    });
});

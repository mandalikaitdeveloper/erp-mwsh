import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, spyOn, test } from "bun:test";
import { Client } from "pg";
import app from "../../../app.js";
import prisma from "../../../config/prisma.js";
import { encryptAccess } from "../../../lib/paseto.js";
import { getAllPermissions } from "../../../lib/permissions.js";
import { fetchReservedByWorkOrder } from "../../../modules/application/purchase/po/po.service.js";
import { cancelRemainderForTest } from "../../fixtures/cancel-remainder.js";
import type { PurchaseOrderCancellationDTO } from "@erp/shared/purchase/po/po.schema";
import type { RequestUser } from "../../../types/index.js";
import { TEST_STAFF_ID, TEST_SUPERADMIN_ID } from "../../setup.js";
import { legacyRm } from "../../fixtures/legacy-rows.js";
import { cleanupUnitFixtures } from "../../forecast/sign-off/sign-off.fixtures.js";
import { poItemFixture, type PoItemRef } from "./po-item.fixture.js";
import { seedItemReceipt } from "./po-item-qc.fixture.js";

// D9 T9 (BR1–BR4, BR6, BR11, BR14, BR15, BR16): the partial cancel of an allocation in the PO line unit. The cancel adds
// the line-unit quantity to `cancelled_line_qty`, converts the total exactly with the frozen line ratio, and stores
// `cancelled_qty` in the item unit. Check order (flow.md → Check order of the cancel): reason, PO, category, old PO,
// marker, version, status, then the per-line checks; nothing is written before every check passes.
// bun test --serial src/test/purchase/po/po.cancel-allocation-unit.test.ts

const PREFIX = "PCAU-";
const ACTOR = "po-cancel-unit@test.local";
const IMPORT_HOLDER = "po-cancel-unit-import@test.local";
const LOCAL_HOLDER = "po-cancel-unit-local@test.local";
const NO_ORDER = "po-cancel-unit-noorder@test.local";
const RELOAD = "Halaman sudah usang. Muat ulang halaman, lalu ulangi pembatalan.";
const fixture = poItemFixture(PREFIX);
const system: RequestUser = { id: "system", role: "staff", perms: [], email: ACTOR, is_system: true };
let superToken = "";
let importToken = "";
let localToken = "";
let noOrderToken = "";

type AllocationSeed = { allocated: number; cancelled?: number; cancelledLine?: number };
type LineSeed = {
    ordered: number; cancelled?: number; manual?: number; ratio: [number, number]; allocations?: AllocationSeed[];
    // A line on a given item and line unit (AC35); default: a new KG item in its item unit.
    item?: PoItemRef; unitId?: number;
};
type SeededPo = { id: string; slug: string; version: number; warehouseId: string; items: Array<{ id: string; slug: string }>; woIds: number[][]; allocationIds: string[][] };

/** An ORDERED item PO with the frozen line ratio and allocations written directly (the state after earlier cancels). */
async function seedPo(lines: LineSeed[], source: "LOCAL" | "IMPORT" = "LOCAL"): Promise<SeededPo> {
    const tag = crypto.randomUUID().slice(0, 8);
    const supplier = await fixture.createSupplier(tag);
    if (source === "IMPORT") await prisma.supplier.update({ where: { id: supplier.id }, data: { source: "IMPORT" } });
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
        const item = line.item ?? (await fixture.createItem(`${PREFIX}${tag}-${index + 1}`));
        await fixture.linkSupplier(item.id, supplier.id, 1000);
        const row = await prisma.purchaseOrderItem.create({
            data: {
                slug: `${PREFIX}item-${tag}-${index + 1}`.toLowerCase(), po_id: po.id, item_id: item.id, item_type: "RM", unit_id: line.unitId ?? item.unitId,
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
                    work_order_id: wo.id, po_item_id: row.id, allocated_qty: allocation.allocated, cancelled_qty: allocation.cancelled ?? 0,
                    cancelled_line_qty: allocation.cancelledLine ?? 0, created_by: ACTOR,
                },
            });
            allocations.push(created.id);
        }
        woIds.push(ids);
        allocationIds.push(allocations);
    }
    return { id: po.id, slug: po.slug, version: po.version, warehouseId: warehouse.id, items, woIds, allocationIds };
}

/** An old ORDERED IMPORT PO with one `rm_id` line of 5 (BR15). */
async function seedOldImportPo(): Promise<{ id: string; slug: string; version: number; itemSlug: string }> {
    const tag = crypto.randomUUID().slice(0, 8);
    const supplier = await fixture.createSupplier(tag);
    await prisma.supplier.update({ where: { id: supplier.id }, data: { source: "IMPORT" } });
    const rm = await legacyRm.create({ data: { id: `${PREFIX}rm-${tag}`, slug: `${PREFIX}rm-${tag}`.toLowerCase(), barcode: `${PREFIX}${tag}`, name: "Old RM", is_others: false, updated_by: ACTOR } });
    const po = await prisma.purchaseOrder.create({
        data: {
            slug: `${PREFIX}old-${tag}`.toLowerCase(), po_number: `${PREFIX}OLD-${tag}`, supplier_id: supplier.id, source: "MANUAL", status: "ORDERED",
            currency: "IDR", exchange_rate: 1, version: 1, po_date: new Date(), total_amount: 5000, total_amount_idr: 5000, supplier_payable_amount: 5000,
            supplier_payable_amount_idr: 5000, created_by: ACTOR, updated_by: ACTOR, ordered_by: ACTOR, ordered_at: new Date(),
        },
    });
    const line = await prisma.purchaseOrderItem.create({
        data: { slug: `${PREFIX}old-item-${tag}`.toLowerCase(), po_id: po.id, rm_id: rm.id, rm_code_snapshot: rm.barcode, rm_name_snapshot: rm.name, ordered_qty: 5, manual_qty: 5, unit_price: 1000 },
    });
    return { id: po.id, slug: po.slug, version: po.version, itemSlug: line.slug };
}

async function cleanup(): Promise<void> {
    const mine = { po: { supplier: { code: { startsWith: `${PREFIX.toUpperCase()}S-` } } } };
    await prisma.purchaseReceiptItem.deleteMany({ where: { po_item: mine } });
    await prisma.purchaseReceipt.deleteMany({ where: mine });
    await prisma.purchaseOrderCharge.deleteMany({ where: mine });
    await fixture.cleanup();
    await prisma.warehouse.deleteMany({ where: { slug: { startsWith: PREFIX.toLowerCase() } } });
    await legacyRm.deleteMany({ where: { id: { startsWith: PREFIX } } });
    await cleanupUnitFixtures();
    await prisma.loggingActivity.deleteMany({ where: { email: { in: [ACTOR, IMPORT_HOLDER, LOCAL_HOLDER, NO_ORDER] } } });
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
const lineCancelledOf = async (id: string): Promise<number> => (await prisma.purchaseOrderItem.findUniqueOrThrow({ where: { id }, select: { cancelled_qty: true } })).cancelled_qty.toNumber();
const versionOf = async (id: string): Promise<number> => (await prisma.purchaseOrder.findUniqueOrThrow({ where: { id }, select: { version: true } })).version;

/** One cancellation; the new dialog marks it with `cancel_unit: "LINE"` (BR16). */
const cancellation = (itemSlug: string, cancelQty: number, allocations: Array<[number, number]>, manual = 0, marked = true): PurchaseOrderCancellationDTO => ({
    item_slug: itemSlug, cancel_qty: cancelQty, manual_cancel_qty: manual,
    allocation_cancellations: allocations.map(([workOrderId, qty]) => ({ work_order_id: workOrderId, cancel_qty: qty })),
    ...(marked ? { cancel_unit: "LINE" as const } : {}),
});
const bodyOf = (version: number, cancellations: PurchaseOrderCancellationDTO[]) => ({ expected_version: version, reason: "Supplier tidak bisa kirim sisa", cancellations, idempotency_key: crypto.randomUUID() });
// The cancel endpoint stores a request (T14); the effect of a cancel runs through the core of the approve.
const cancelAs = async (po: { slug: string; id: string }, cancellations: PurchaseOrderCancellationDTO[]) => {
    const { idempotency_key: _key, ...body } = bodyOf(await versionOf(po.id), cancellations);
    return cancelRemainderForTest(po.slug, body, system, ACTOR);
};
const patch = (slug: string, payload: unknown, token: string | null = superToken) => app.request(`/api/app/purchase/po/${slug}/cancel`, {
    method: "PATCH",
    headers: { ...(token === null ? {} : { Authorization: `Bearer ${token}` }), "Content-Type": "application/json" },
    body: JSON.stringify(payload),
});

// AC1 line: 3 ROLL at 100 PCS per ROLL, an allocation of 200 PCS, a manual part of 1 ROLL.
const ac1Line = (): LineSeed => ({ ordered: 3, manual: 1, ratio: [100, 1], allocations: [{ allocated: 200 }] });
// AC8 line: 2 ROLL at 100 PCS per ROLL, an allocation of 100 PCS, a manual part of 1 ROLL.
const ac8Line = (): LineSeed => ({ ordered: 2, manual: 1, ratio: [100, 1], allocations: [{ allocated: 100 }] });
// AC4 line: 3.03 ROLL at 1/3 kg per ROLL, an allocation of 1 kg, a manual part of 0.03 ROLL.
const ac4Line = (cancelledLine: number, cancelledQty: number): LineSeed => ({
    ordered: 3.03, cancelled: cancelledLine, manual: 0.03, ratio: [1, 3], allocations: [{ allocated: 1, cancelled: cancelledQty, cancelledLine }],
});

beforeAll(async () => {
    superToken = await encryptAccess({ sub: TEST_SUPERADMIN_ID, role: "superadmin", perms: getAllPermissions().map((p) => p.key), is_system: true, email: ACTOR });
    importToken = await encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms: ["purchase:po:import:order", "purchase:po:import:read"], is_system: false, email: IMPORT_HOLDER });
    localToken = await encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms: ["purchase:po:local:order", "purchase:po:local:read"], is_system: false, email: LOCAL_HOLDER });
    noOrderToken = await encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms: ["purchase:po:import:read", "purchase:po:local:read"], is_system: false, email: NO_ORDER });
});
beforeEach(cleanup);
afterEach(cleanup);
afterAll(cleanup);

describe("BR1–BR4: the partial cancel converts the running line total with the frozen ratio", () => {
    test("AC1: 1 ROLL of a 200 PCS allocation stores (1; 100 PCS) and leaves a reservation of 100 PCS; a second 1 ROLL stores (2; 200 PCS)", async () => {
        const po = await seedPo([ac1Line()]);
        const [wo] = po.woIds[0]!;

        await cancelAs(po, [cancellation(po.items[0]!.slug, 1, [[wo!, 1]])]);

        expect(await allocationOf(po.allocationIds[0]![0]!)).toEqual([1, 100]);
        expect(await lineCancelledOf(po.items[0]!.id)).toBe(1);
        expect((await fetchReservedByWorkOrder(prisma, [wo!])).get(wo!)?.toNumber()).toBe(100);

        await cancelAs(po, [cancellation(po.items[0]!.slug, 1, [[wo!, 1]])]);

        expect(await allocationOf(po.allocationIds[0]![0]!)).toEqual([2, 200]);
        expect((await fetchReservedByWorkOrder(prisma, [wo!])).get(wo!)?.toNumber()).toBe(0);
    });

    test("AC2: 2.5 ROLL all on the 200 PCS allocation (exact 250 PCS) answers 422 and changes nothing", async () => {
        const po = await seedPo([ac1Line()]);
        const before = await storedState(po.id);

        await expect(cancelAs(po, [cancellation(po.items[0]!.slug, 2.5, [[po.woIds[0]![0]!, 2.5]])])).rejects.toMatchObject({ statusCode: 422, code: "VALIDATION_ERROR" });

        expect(await storedState(po.id)).toEqual(before);
    });

    test("AC3: three cancels of 1 ROLL at ratio 2/3 store 0.67, 1.33 (not 1.34), 2.00; 1.01 at step 3 and any cancel after the close answer 422", async () => {
        const po = await seedPo([{ ordered: 6, manual: 3, ratio: [2, 3], allocations: [{ allocated: 2 }] }]);
        const [wo] = po.woIds[0]!;
        const allocation = po.allocationIds[0]![0]!;
        const slug = po.items[0]!.slug;

        await cancelAs(po, [cancellation(slug, 1, [[wo!, 1]])]);
        expect(await allocationOf(allocation)).toEqual([1, 0.67]);
        await cancelAs(po, [cancellation(slug, 1, [[wo!, 1]])]);
        expect(await allocationOf(allocation)).toEqual([2, 1.33]);
        const beforeOver = await storedState(po.id);
        await expect(cancelAs(po, [cancellation(slug, 1.01, [[wo!, 1.01]])])).rejects.toMatchObject({ statusCode: 422 });
        expect(await storedState(po.id)).toEqual(beforeOver);
        await cancelAs(po, [cancellation(slug, 1, [[wo!, 1]])]);
        expect(await allocationOf(allocation)).toEqual([3, 2]);
        const beforeClosed = await storedState(po.id);

        await expect(cancelAs(po, [cancellation(slug, 0.5, [[wo!, 0.5]])])).rejects.toMatchObject({ statusCode: 422 });

        expect(await storedState(po.id)).toEqual(beforeClosed);
    });

    test("AC4: after 2.98 ROLL at ratio 1/3, 0.03 ROLL answers 422 (exact 1.00333 kg > 1 kg) and 0.02 ROLL stores (3.00; 1.00)", async () => {
        const po = await seedPo([ac4Line(2.98, 0.99)]);
        const [wo] = po.woIds[0]!;
        const before = await storedState(po.id);

        await expect(cancelAs(po, [cancellation(po.items[0]!.slug, 0.03, [[wo!, 0.03]])])).rejects.toMatchObject({ statusCode: 422 });
        expect(await storedState(po.id)).toEqual(before);

        await cancelAs(po, [cancellation(po.items[0]!.slug, 0.02, [[wo!, 0.02]])]);

        expect(await allocationOf(po.allocationIds[0]![0]!)).toEqual([3, 1]);
    });

    test("AC7 (1) and (3): at ratio 1/3 a partial cancel of 2 ROLL stores (2; 0.67); on a copy 2.99 ROLL stores (2.99; 1.00), closed by rounding", async () => {
        const one = await seedPo([{ ordered: 3, ratio: [1, 3], allocations: [{ allocated: 1 }] }]);
        const three = await seedPo([{ ordered: 3, ratio: [1, 3], allocations: [{ allocated: 1 }] }]);

        await cancelAs(one, [cancellation(one.items[0]!.slug, 2, [[one.woIds[0]![0]!, 2]])]);
        await cancelAs(three, [cancellation(three.items[0]!.slug, 2.99, [[three.woIds[0]![0]!, 2.99]])]);

        expect(await allocationOf(one.allocationIds[0]![0]!)).toEqual([2, 0.67]);
        expect(await allocationOf(three.allocationIds[0]![0]!)).toEqual([2.99, 1]);
    });

    test("AC7 (2): at ratio 1/300 a partial cancel of 1 unit on an allocation of 0.01 kg stores (1; 0.00)", async () => {
        const po = await seedPo([{ ordered: 3, ratio: [1, 300], allocations: [{ allocated: 0.01 }] }]);

        await cancelAs(po, [cancellation(po.items[0]!.slug, 1, [[po.woIds[0]![0]!, 1]])]);

        expect(await allocationOf(po.allocationIds[0]![0]!)).toEqual([1, 0]);
    });

    test("AC7 (4): at ratio 2/3 a partial cancel of 1.51 ROLL on the 1.01 kg allocation stores (1.51; 1.01) and leaves the 0.01 kg allocation", async () => {
        const po = await seedPo([{ ordered: 1.53, ratio: [2, 3], allocations: [{ allocated: 1.01 }, { allocated: 0.01 }] }]);

        await cancelAs(po, [cancellation(po.items[0]!.slug, 1.51, [[po.woIds[0]![0]!, 1.51]])]);

        expect(await allocationOf(po.allocationIds[0]![0]!)).toEqual([1.51, 1.01]);
        expect(await allocationOf(po.allocationIds[0]![1]!)).toEqual([0, 0]);
    });

    test("AC35: the unit master changes ROLL to 50 PCS; the cancel of 1 ROLL still stores 100 PCS (the frozen ratio)", async () => {
        const conversion = await fixture.createConversion("ROLL100", "PCS", [["PCS", 100, "ROLL", 1]]);
        const rm = await fixture.createRm({ sku: `${PREFIX}ROLL-${crypto.randomUUID().slice(0, 6)}`, unit: "PCS", conversionId: conversion.conversionId });
        const item: PoItemRef = { id: rm.id, sku: rm.sku, unitId: conversion.units.PCS! };
        const po = await seedPo([{ ...ac1Line(), item, unitId: conversion.units.ROLL! }]);
        await prisma.unitConversionLevel.updateMany({ where: { conversion_id: conversion.conversionId }, data: { parent_quantity: 50 } });

        await cancelAs(po, [cancellation(po.items[0]!.slug, 1, [[po.woIds[0]![0]!, 1]])]);

        expect(await allocationOf(po.allocationIds[0]![0]!)).toEqual([1, 100]);
    });
});

describe("BR14: a closed allocation takes no partial cancel", () => {
    test("AC29 (2): on the AC4 line after 2.99 ROLL (stored 1.00, closed), a partial cancel of 0.01 ROLL answers 422 and changes nothing", async () => {
        const po = await seedPo([ac4Line(2.99, 1)]);
        const before = await storedState(po.id);

        await expect(cancelAs(po, [cancellation(po.items[0]!.slug, 0.01, [[po.woIds[0]![0]!, 0.01]])])).rejects.toMatchObject({ statusCode: 422, code: "VALIDATION_ERROR" });

        expect(await storedState(po.id)).toEqual(before);
    });
});

describe("BR6: the manual bound of a partial cancel (floor 0)", () => {
    test("AC10: with a manual part of 0, a partial cancel of 50 with manual_cancel_qty 50 answers 422; quantities, version, and status stay", async () => {
        const po = await seedPo([{ ordered: 200, ratio: [1, 1], allocations: [{ allocated: 200 }] }]);
        await seedItemReceipt({ po_id: po.id, warehouse_id: po.warehouseId, po_item_ids: po.items.map((item) => item.id) } as never, { qty: 100 });
        const before = await storedState(po.id);

        const res = await patch(po.slug, bodyOf(await versionOf(po.id), [cancellation(po.items[0]!.slug, 50, [], 50)]));

        expect(res.status).toBe(422);
        expect(await storedState(po.id)).toEqual(before);
    });

    test("AC10 on a ratio line (B1-R1-F2): after the AC1 cancel of 1 ROLL the manual part is 1 − (1 − 1) = 1 ROLL, so a manual cancel of 1.01 ROLL answers 422 and changes nothing", async () => {
        const po = await seedPo([ac1Line()]);
        const [wo] = po.woIds[0]!;
        await cancelAs(po, [cancellation(po.items[0]!.slug, 1, [[wo!, 1]])]);
        expect(await allocationOf(po.allocationIds[0]![0]!)).toEqual([1, 100]);
        const before = await storedState(po.id);

        const res = await patch(po.slug, bodyOf(await versionOf(po.id), [cancellation(po.items[0]!.slug, 1.01, [], 1.01)]));

        expect(res.status).toBe(422);
        expect(((await res.json()) as { code: string }).code).toBe("VALIDATION_ERROR");
        expect(await storedState(po.id)).toEqual(before);
    });

    test("AC11: after an old manual cancel of 50 (manual part −50 → 0), a partial allocation cancel of 100 works and a manual cancel of 10 answers 422", async () => {
        const fully = (): LineSeed => ({ ordered: 200, cancelled: 50, ratio: [1, 1], allocations: [{ allocated: 200 }] });
        const po = await seedPo([fully()]);
        const copy = await seedPo([fully()]);

        await cancelAs(po, [cancellation(po.items[0]!.slug, 100, [[po.woIds[0]![0]!, 100]], 0)]);
        expect(await allocationOf(po.allocationIds[0]![0]!)).toEqual([100, 100]);
        expect(await lineCancelledOf(po.items[0]!.id)).toBe(150);

        const before = await storedState(copy.id);
        await expect(cancelAs(copy, [cancellation(copy.items[0]!.slug, 10, [], 10)])).rejects.toMatchObject({ statusCode: 422, code: "VALIDATION_ERROR" });
        expect(await storedState(copy.id)).toEqual(before);
    });
});

describe("BR11, BR15: the check order before any write", () => {
    test("AC22: a resend after the cancel that ended the PO CANCELLED answers 409 STALE_PURCHASE_ORDER_VERSION, not 422", async () => {
        const po = await seedPo([{ ordered: 2, manual: 1, ratio: [1, 1], allocations: [{ allocated: 1 }] }]);
        const body = bodyOf(1, [cancellation(po.items[0]!.slug, 2, [[po.woIds[0]![0]!, 1]], 1)]);
        await cancelAs(po, [cancellation(po.items[0]!.slug, 2, [[po.woIds[0]![0]!, 1]], 1)]);
        const before = await storedState(po.id);
        expect((before as { po: { status: string } }).po.status).toBe("CANCELLED");

        const resend = await patch(po.slug, body);

        expect(resend.status).toBe(409);
        expect(((await resend.json()) as { code: string }).code).toBe("STALE_PURCHASE_ORDER_VERSION");
        expect(await storedState(po.id)).toEqual(before);
    });

    // QA1-F4 (BR11, WB11): the first step of the order is the PO; an unknown slug answers 404 and nothing is written.
    test("BR11 (PO): an unknown PO slug answers 404 Purchase Order tidak ditemukan", async () => {
        const res = await patch(`${PREFIX.toLowerCase()}no-such-po`, bodyOf(1, [cancellation("any-line", 1, [], 1)]));

        expect(res.status).toBe(404);
        expect(((await res.json()) as { message: string }).message).toBe("Purchase Order tidak ditemukan");
    });

    // QA1-F4 (BR11, WB11): the last step of the order; a CANCELLED PO with the current version answers 422, not 409.
    test("BR11 (status): a CANCELLED PO with the current expected_version answers 422 and changes nothing", async () => {
        const po = await seedPo([{ ordered: 2, manual: 1, ratio: [1, 1], allocations: [{ allocated: 1 }] }]);
        await prisma.purchaseOrder.update({ where: { id: po.id }, data: { status: "CANCELLED" } });
        const before = await storedState(po.id);

        const res = await patch(po.slug, bodyOf(po.version, [cancellation(po.items[0]!.slug, 1, [], 1)]));

        expect(res.status).toBe(422);
        expect(((await res.json()) as { message: string }).message).toBe("Purchase Order tidak dapat dibatalkan pada status ini");
        expect(await storedState(po.id)).toEqual(before);
    });

    test("AC30: the IMPORT order holder cancels 1 on an old IMPORT PO with an RM line: 404 and no write", async () => {
        const old = await seedOldImportPo();
        const before = await storedState(old.id);

        const res = await patch(old.slug, bodyOf(old.version, [cancellation(old.itemSlug, 1, [], 1)]), importToken);

        expect(res.status).toBe(404);
        expect(((await res.json()) as { message: string }).message).toBe("Purchase Order tidak ditemukan");
        expect(await storedState(old.id)).toEqual(before);
    });

    test("BR15 order (DE5): an unmarked allocated body of the IMPORT holder on the old IMPORT PO answers 404, not 422", async () => {
        const old = await seedOldImportPo();
        const before = await storedState(old.id);

        const res = await patch(old.slug, bodyOf(old.version, [cancellation(old.itemSlug, 1, [[1, 1]], 0, false)]), importToken);

        expect(res.status).toBe(404);
        expect(((await res.json()) as { message: string }).message).toBe("Purchase Order tidak ditemukan");
        expect(await storedState(old.id)).toEqual(before);
    });
});

describe("BR16: the stale-tab marker", () => {
    test("AC36 (1): the old body (one allocation entry, no cancel_unit) on the AC1 line answers 422 on [\"root\"] and changes nothing", async () => {
        const po = await seedPo([ac1Line()]);
        const before = await storedState(po.id);

        const res = await patch(po.slug, bodyOf(po.version, [cancellation(po.items[0]!.slug, 1, [[po.woIds[0]![0]!, 1]], 0, false)]));

        expect(res.status).toBe(422);
        const body = (await res.json()) as { message: string; details: unknown };
        expect(body.message).toBe(RELOAD);
        expect(body.details).toEqual([{ path: ["root"], message: RELOAD }]);
        expect(await storedState(po.id)).toEqual(before);
    });

    test("AC36 (1): the old checkbox close on the AC8 line (cancel 2, one entry 2, manual 0, no marker) answers the same 422", async () => {
        const po = await seedPo([ac8Line()]);
        const before = await storedState(po.id);

        const res = await patch(po.slug, bodyOf(po.version, [cancellation(po.items[0]!.slug, 2, [[po.woIds[0]![0]!, 2]], 0, false)]));

        expect(res.status).toBe(422);
        expect(((await res.json()) as { details: unknown }).details).toEqual([{ path: ["root"], message: RELOAD }]);
        expect(await storedState(po.id)).toEqual(before);
    });

    test("AC36 (2): on a line without an allocation, the old manual-only partial and close (no marker) answer 200 each", async () => {
        const po = await seedPo([{ ordered: 2, manual: 2, ratio: [100, 1] }]);

        await cancelAs(po, [cancellation(po.items[0]!.slug, 1, [], 1, false)]);
        expect(await lineCancelledOf(po.items[0]!.id)).toBe(1);
        await cancelAs(po, [cancellation(po.items[0]!.slug, 1, [], 1, false)]);

        expect(await lineCancelledOf(po.items[0]!.id)).toBe(2);
    });

    test("AC36 (3): the new body with cancel_unit LINE on the AC1 line stores 100 PCS", async () => {
        const po = await seedPo([ac1Line()]);

        await cancelAs(po, [cancellation(po.items[0]!.slug, 1, [[po.woIds[0]![0]!, 1]])]);

        expect(await allocationOf(po.allocationIds[0]![0]!)).toEqual([1, 100]);
    });

    test("BR16 order (DD4): an unmarked allocated body from a token of another category answers 403, not 422", async () => {
        const po = await seedPo([ac1Line()], "IMPORT");
        const before = await storedState(po.id);

        const res = await patch(po.slug, bodyOf(po.version, [cancellation(po.items[0]!.slug, 1, [[po.woIds[0]![0]!, 1]], 0, false)]), localToken);

        expect(res.status).toBe(403);
        expect(await storedState(po.id)).toEqual(before);
    });

    test("version order (DE5): an unmarked allocated body with a stale expected_version answers 422 on [\"root\"], not 409", async () => {
        const po = await seedPo([ac1Line()]);
        await prisma.purchaseOrder.update({ where: { id: po.id }, data: { version: 2 } });
        const before = await storedState(po.id);

        const res = await patch(po.slug, bodyOf(1, [cancellation(po.items[0]!.slug, 1, [[po.woIds[0]![0]!, 1]], 0, false)]));

        expect(res.status).toBe(422);
        expect(((await res.json()) as { details: unknown }).details).toEqual([{ path: ["root"], message: RELOAD }]);
        expect(await storedState(po.id)).toEqual(before);
    });
});

describe("D09: the write shape", () => {
    test("a cancel of 1 and of 3 allocations runs one allocation UPDATE each", async () => {
        const countAllocationUpdates = async (run: () => Promise<unknown>): Promise<number> => {
            const querySpy = spyOn(Client.prototype, "query");
            querySpy.mockClear();
            try {
                await run();
                return querySpy.mock.calls.filter(([query]) => {
                    const text = typeof query === "string" ? query : (query as { text?: string } | undefined)?.text ?? "";
                    return text.includes("UPDATE \"po_work_order_allocations\"");
                }).length;
            } finally {
                querySpy.mockRestore();
            }
        };
        const one = await seedPo([ac1Line()]);
        const three = await seedPo([{ ordered: 3, ratio: [100, 1], allocations: [{ allocated: 100 }, { allocated: 100 }, { allocated: 100 }] }]);

        const oneCount = await countAllocationUpdates(() => cancelAs(one, [cancellation(one.items[0]!.slug, 1, [[one.woIds[0]![0]!, 1]])]));
        const threeCount = await countAllocationUpdates(() => cancelAs(three, [cancellation(three.items[0]!.slug, 1.5, three.woIds[0]!.map((wo) => [wo, 0.5] as [number, number]))]));

        expect(oneCount).toBe(1);
        expect(threeCount).toBe(1);
        expect(await allocationOf(three.allocationIds[0]![2]!)).toEqual([0.5, 50]);
    });
});

describe("Regressions (green on staging): AB4 cross-scope and AB8 duplicate entries", () => {
    test("AB4 (1): no token answers 401", async () => {
        const po = await seedPo([ac1Line()]);
        const before = await storedState(po.id);

        const res = await patch(po.slug, bodyOf(po.version, [cancellation(po.items[0]!.slug, 1, [[po.woIds[0]![0]!, 1]])]), null);

        expect(res.status).toBe(401);
        expect(await storedState(po.id)).toEqual(before);
    });

    test("AB4 (2): a token without any order permission answers 403 for a valid and for an invalid body", async () => {
        const po = await seedPo([ac1Line()]);
        const before = await storedState(po.id);

        const valid = await patch(po.slug, bodyOf(po.version, [cancellation(po.items[0]!.slug, 1, [[po.woIds[0]![0]!, 1]])]), noOrderToken);
        const invalid = await patch(po.slug, bodyOf(po.version, []), noOrderToken);

        expect([valid.status, invalid.status]).toEqual([403, 403]);
        expect(await storedState(po.id)).toEqual(before);
    });

    test("AB4 (3): a LOCAL order token answers 400 for an invalid body and 403 for a valid body, on an item and on an old IMPORT PO", async () => {
        const item = await seedPo([ac1Line()], "IMPORT");
        const old = await seedOldImportPo();
        const beforeItem = await storedState(item.id);
        const beforeOld = await storedState(old.id);

        const itemInvalid = await patch(item.slug, bodyOf(item.version, []), localToken);
        const itemValid = await patch(item.slug, bodyOf(item.version, [cancellation(item.items[0]!.slug, 1, [[item.woIds[0]![0]!, 1]])]), localToken);
        const oldInvalid = await patch(old.slug, bodyOf(old.version, []), localToken);
        const oldValid = await patch(old.slug, bodyOf(old.version, [cancellation(old.itemSlug, 1, [], 1)]), localToken);

        expect([itemInvalid.status, itemValid.status, oldInvalid.status, oldValid.status]).toEqual([400, 403, 400, 403]);
        expect(await storedState(item.id)).toEqual(beforeItem);
        expect(await storedState(old.id)).toEqual(beforeOld);
    });

    test("AB8: a repeated item_slug and a repeated work_order_id answer 400 on the shared schema path and change nothing", async () => {
        const po = await seedPo([ac1Line()]);
        const before = await storedState(po.id);
        const slug = po.items[0]!.slug;
        const [wo] = po.woIds[0]!;
        const pathsOf = async (res: Response) => ((await res.json()) as { details: Array<{ path: unknown[] }> }).details.map((issue) => issue.path);

        const repeatedItem = await patch(po.slug, bodyOf(po.version, [cancellation(slug, 0.5, [], 0.5), cancellation(slug, 0.5, [], 0.5)]));
        const repeatedWo = await patch(po.slug, bodyOf(po.version, [cancellation(slug, 1, [[wo!, 0.5], [wo!, 0.5]])]));

        expect(repeatedItem.status).toBe(400);
        expect(await pathsOf(repeatedItem)).toContainEqual(["cancellations", 1, "item_slug"]);
        expect(repeatedWo.status).toBe(400);
        expect(await pathsOf(repeatedWo)).toContainEqual(["cancellations", 0, "allocation_cancellations", 1, "work_order_id"]);
        expect(await storedState(po.id)).toEqual(before);
    });
});

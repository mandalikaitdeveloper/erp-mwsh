import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { Pool } from "pg";
import prisma from "../../../config/prisma.js";
import { env } from "../../../config/env.js";
import { itemPlanningFixture } from "./fixtures/item-planning.fixture.js";
import { cleanupLegacyRows, createLegacyRm } from "../../fixtures/legacy-rows.js";
import {
    listWorkOrders,
    resetWorkOrder,
    saveWorkOrder,
} from "../../../modules/application/forecast/rm/rm-forecast.service.js";
import { approveWorkOrderWithClient } from "../../../modules/application/forecast/rm/internal/rm-work-order.shared.js";
import { loadItemBomNeeds } from "../../../modules/application/forecast/recipe/recipe-bom.item.shared.js";
import { cancelPurchaseOrder } from "../../../modules/application/purchase/po/po.service.js";
import type { RequestUser } from "../../../types/index.js";

const PREFIX = "RMWO-";
const fixture = itemPlanningFixture(PREFIX);
const ACTOR = "rm-work-order-race@test.local";
const WO_ACTOR = "rm-work-order-coverage@test.local";
const WO_PREFIX = "PO-WO-";
// The Purchase item of the coverage test still names an old RM (purchase_order_items.rm_id), kept for its FK until S4.
// The old RM row of the old-row tests below (fixtures/legacy-rows.ts); the tests set it before they use it.
let OLD_RM_ID = "";

let ITEM_ID = "";

async function cleanup() {
    await cleanupLegacyRows();
    await fixture.cleanup();
}

const save = (body: { month: number; year: number; work_order_quantity: number; expected_work_order_id: number | null; expected_version: number }, itemId = ITEM_ID) =>
    saveWorkOrder({ item_id: itemId, ...body }, ACTOR);

beforeEach(async () => {
    await cleanup();
    await fixture.pinSetting();
    ITEM_ID = (await fixture.createRm({ sku: `${PREFIX}R1` })).id;
});
afterEach(async () => {
    await cleanup();
    await fixture.restoreSetting();
});

const approve = (draft: { id?: number; version?: number }, month: number, year: number) =>
    prisma.$transaction((tx) => approveWorkOrderWithClient(
        tx, { id: ITEM_ID, itemType: "RM" }, { month, year, work_order_id: draft.id!, expected_version: draft.version! }, ACTOR, null,
    ));

describe("saveWorkOrder on an item (BR13)", () => {
    test("AB3: two concurrent creates leave one row and no unique error", async () => {
        const results = await Promise.allSettled([
            save({ month: 1, year: 2027, work_order_quantity: 10, expected_work_order_id: null, expected_version: 0 }),
            save({ month: 1, year: 2027, work_order_quantity: 20, expected_work_order_id: null, expected_version: 0 }),
        ]);

        expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
        const rejected = results.filter((result): result is PromiseRejectedResult => result.status === "rejected");
        expect(rejected).toHaveLength(1);
        expect(rejected[0]!.reason).toMatchObject({ statusCode: 409, code: "STALE_RM_WORK_ORDER" });
        expect(await prisma.rMWorkOrder.count({ where: { item_id: ITEM_ID, month: 1, year: 2027 } })).toBe(1);
    });

    test("AC17: a second save changes the existing row and writes one change row with the item_id", async () => {
        const first = await save({ month: 1, year: 2027, work_order_quantity: 10, expected_work_order_id: null, expected_version: 0 });
        const second = await save({ month: 1, year: 2027, work_order_quantity: 25, expected_work_order_id: first.id!, expected_version: first.version! });

        expect(second.id).toBe(first.id);
        expect(await prisma.rMWorkOrder.count({ where: { item_id: ITEM_ID, month: 1, year: 2027 } })).toBe(1);
        const created = await prisma.rMWorkOrder.findUniqueOrThrow({ where: { id: first.id! } });
        expect(created).toMatchObject({ item_id: ITEM_ID, item_type: "RM", rm_id: null, source: "GENERAL" });
        expect(created.quantity.toNumber()).toBe(25);
        // The change id is not ordered by write time, so the types are compared as a set.
        const changes = await prisma.rMWorkOrderChange.findMany({ where: { item_id: ITEM_ID } });
        expect(changes.map((change) => change.type).sort()).toEqual(["CREATED", "QUANTITY_UPDATED"]);
        expect(changes.every((change) => change.rm_id === null && change.item_type === "RM")).toBe(true);
    });

    test("editing an approved row returns it to draft and requires reapproval", async () => {
        const draft = await save({ month: 1, year: 2027, work_order_quantity: 10, expected_work_order_id: null, expected_version: 0 });
        const approved = await approve(draft, 1, 2027);
        const updated = await save({ month: 1, year: 2027, work_order_quantity: 20, expected_work_order_id: approved.id!, expected_version: approved.version! });

        const row = await prisma.rMWorkOrder.findFirstOrThrow({ where: { item_id: ITEM_ID, month: 1, year: 2027 } });
        expect(row.quantity.toNumber()).toBe(20);
        expect(row.status).toBe("DRAFT");
        expect(updated.approved_by).toBeNull();
    });

    test("an old RM id, an unknown id, and an FG item without the flag answer 404 and write nothing (AB2)", async () => {
        const fg = await fixture.createFg({ sku: `${PREFIX}FG1` });
        const body = { month: 1, year: 2027, work_order_quantity: 10, expected_work_order_id: null, expected_version: 0 };

        await expect(save(body, "00000000-0000-4000-8000-000000000000")).rejects.toMatchObject({ statusCode: 404 });
        await expect(save(body, fg.id)).rejects.toMatchObject({ statusCode: 404 });
        expect(await prisma.rMWorkOrder.count({ where: { item_id: { in: [ITEM_ID, fg.id] } } })).toBe(0);
    });

    test("resetWorkOrder deletes the item row and writes a RESET change row with the item_id", async () => {
        const draft = await save({ month: 1, year: 2027, work_order_quantity: 10, expected_work_order_id: null, expected_version: 0 });

        await resetWorkOrder(ITEM_ID, 1, 2027, draft.id!, draft.version!, ACTOR);

        expect(await prisma.rMWorkOrder.count({ where: { item_id: ITEM_ID } })).toBe(0);
        const reset = await prisma.rMWorkOrderChange.findFirstOrThrow({ where: { item_id: ITEM_ID, type: "RESET" } });
        expect(reset.item_type).toBe("RM");
        await expect(resetWorkOrder(ITEM_ID, 1, 2027, draft.id!, draft.version!, ACTOR)).rejects.toMatchObject({ statusCode: 404 });
    });
});

describe("Work Order on a finalized period", () => {
    const finalize = (month: number, year: number) => prisma.rMForecast.create({
        data: {
            item_id: ITEM_ID, item_type: "RM", month, year, status: "FINALIZED",
            base_forecast: 0, final_forecast: 0,
            forecast_for: new Date(Date.UTC(year, month - 1, 1)),
            generated_in: new Date(Date.UTC(year, month - 1, 1)),
        },
    });

    test("save, approve, and reset are rejected while the item period is finalized", async () => {
        const draft = await save({ month: 2, year: 2027, work_order_quantity: 10, expected_work_order_id: null, expected_version: 0 });
        await finalize(2, 2027);

        await expect(save({ month: 2, year: 2027, work_order_quantity: 20, expected_work_order_id: draft.id!, expected_version: draft.version! })).rejects.toThrow("sudah di-finalize");
        await expect(approve(draft, 2, 2027)).rejects.toThrow("sudah di-finalize");
        await expect(resetWorkOrder(ITEM_ID, 2, 2027, draft.id!, draft.version!, ACTOR)).rejects.toThrow("sudah di-finalize");

        const row = await prisma.rMWorkOrder.findUniqueOrThrow({ where: { id: draft.id! } });
        expect(row.quantity.toNumber()).toBe(10);
        expect(row.status).toBe("DRAFT");
    });

    test("a finalized period rejects a Work Order save although an ACTIVE FG item now adds need", async () => {
        const fg = await fixture.createFg({ sku: `${PREFIX}FG-ACTIVE` });
        await fixture.setRecipe(fg.id, [{ componentId: ITEM_ID, quantity: 2 }]);
        await fixture.setForecast(fg.id, 3, 2027, { base: 25 });
        await finalize(3, 2027);
        const needs = await loadItemBomNeeds(prisma, { start_month: 3, start_year: 2027, horizon: 1 });
        expect(needs.get(ITEM_ID)?.monthly[0]?.value).toBe(50);

        await expect(save({ month: 3, year: 2027, work_order_quantity: 50, expected_work_order_id: null, expected_version: 0 }))
            .rejects.toMatchObject({ statusCode: 409, code: "RM_PERIOD_FINALIZED" });
        expect(await prisma.rMWorkOrder.count({ where: { item_id: ITEM_ID, month: 3, year: 2027 } })).toBe(0);
    });

    test("review F6: a Work Order save waits for an in-flight finalize and then rejects", async () => {
        await prisma.rMForecast.create({
            data: {
                item_id: ITEM_ID, item_type: "RM", month: 4, year: 2027, status: "DRAFT", base_forecast: 0, final_forecast: 0,
                forecast_for: new Date(Date.UTC(2027, 3, 1)), generated_in: new Date(Date.UTC(2027, 3, 1)),
            },
        });
        const finalizer = new Pool({ connectionString: env.DATABASE_URL, max: 2 });
        const connection = await finalizer.connect();
        const observer = await finalizer.connect();
        let outcome: PromiseSettledResult<unknown>;
        try {
            const pid = (await connection.query<{ pid: number }>("SELECT pg_backend_pid() AS pid")).rows[0]!.pid;
            await connection.query("BEGIN");
            await connection.query("SELECT id FROM rm_forecasts WHERE item_id = $1 AND month = 4 AND year = 2027 FOR UPDATE", [ITEM_ID]);
            const pending = Promise.allSettled([save({ month: 4, year: 2027, work_order_quantity: 10, expected_work_order_id: null, expected_version: 0 })]);
            for (let attempt = 0; attempt < 200; attempt += 1) {
                // Only a backend blocked by this finalizer counts, not any other waiter.
                const { rows } = await observer.query("SELECT 1 FROM pg_stat_activity WHERE $1 = ANY(pg_blocking_pids(pid))", [pid]);
                if (rows.length > 0) break;
                if (attempt === 199) throw new Error("the Work Order save never waited on the period lock");
                await new Promise((resolve) => setTimeout(resolve, 25));
            }
            await connection.query("UPDATE rm_forecasts SET status = 'FINALIZED' WHERE item_id = $1 AND month = 4 AND year = 2027", [ITEM_ID]);
            await connection.query("COMMIT");
            [outcome] = await pending;
        } finally {
            connection.release();
            observer.release();
            await finalizer.end();
        }
        expect(outcome.status).toBe("rejected");
        expect((outcome as PromiseRejectedResult).reason).toMatchObject({ statusCode: 409, message: expect.stringContaining("sudah di-finalize") });
        expect(await prisma.rMWorkOrder.count({ where: { item_id: ITEM_ID, month: 4, year: 2027 } })).toBe(0);
    });

    test("a finalized other month does not block the Work Order", async () => {
        await finalize(3, 2027);
        const draft = await save({ month: 2, year: 2027, work_order_quantity: 10, expected_work_order_id: null, expected_version: 0 });
        expect(draft.quantity).toBe(10);
    });

    test("a finalized period of an old RM row does not block the item (BR3)", async () => {
        // Guards the old-row filter (`item_id IS NOT NULL`, kept until S12d).
        const oldRm = await createLegacyRm("wo-old");
        OLD_RM_ID = oldRm.id;
        await prisma.rMForecast.create({
            data: {
                rm_id: oldRm.id, month: 5, year: 2027, status: "FINALIZED", base_forecast: 0, final_forecast: 0,
                forecast_for: new Date(Date.UTC(2027, 4, 1)), generated_in: new Date(Date.UTC(2027, 4, 1)),
            },
        });
        try {
            const draft = await save({ month: 5, year: 2027, work_order_quantity: 10, expected_work_order_id: null, expected_version: 0 });
            expect(draft.quantity).toBe(10);
        } finally {
            await prisma.rMForecast.deleteMany({ where: { rm_id: OLD_RM_ID } });
        }
    });
});

describe("Work Order Purchase coverage and reset guard", () => {
    let workOrderId: number;
    let supplierId: number;

    async function seedPurchaseFixtures() {
        await prisma.purchaseReceiptItem.deleteMany({ where: { receipt: { po: { slug: { startsWith: WO_PREFIX } } } } });
        await prisma.purchaseReceipt.deleteMany({ where: { po: { slug: { startsWith: WO_PREFIX } } } });
        await prisma.purchaseTrackingPoEta.deleteMany({ where: { po: { slug: { startsWith: WO_PREFIX } } } });
        await prisma.purchaseOrderChange.deleteMany({ where: { po: { slug: { startsWith: WO_PREFIX } } } });
        await prisma.pOWorkOrderAllocation.deleteMany({ where: { po_item: { po: { slug: { startsWith: WO_PREFIX } } } } });
        await prisma.purchaseOrderItem.deleteMany({ where: { po: { slug: { startsWith: WO_PREFIX } } } });
        await prisma.purchaseOrder.deleteMany({ where: { slug: { startsWith: WO_PREFIX } } });
        await prisma.purchaseDocumentSequence.deleteMany({ where: { period_key: { startsWith: "202608" } } });
    }

    beforeEach(async () => {
        await seedPurchaseFixtures();
        await prisma.itemSupplier.deleteMany({ where: { supplier: { slug: "po-wo-supplier" } } });
        await prisma.supplier.deleteMany({ where: { slug: "po-wo-supplier" } });
        OLD_RM_ID = (await createLegacyRm("wo-cov")).id;
        const supplier = await prisma.supplier.create({
            data: { code: "PO-WO-SUP", slug: "po-wo-supplier", name: "PO WO Supplier", source: "LOCAL", currency: "IDR", updated_by: WO_ACTOR },
        });
        supplierId = supplier.id;
        await prisma.itemSupplier.create({
            data: { item_id: ITEM_ID, supplier_id: supplier.id, currency: supplier.currency, unit_price: 1000, min_buy: 1, lead_time: 7, is_preferred: true },
        });
        // An item Work Order of 2027-08. Allocation to a PO is blocked until S4 (BR15); the rows here prove the coverage math only.
        const wo = await prisma.rMWorkOrder.create({
            data: { item_id: ITEM_ID, item_type: "RM", month: 8, year: 2027, quantity: 100, status: "APPROVED", approved_by: WO_ACTOR, approved_at: new Date(), created_by: WO_ACTOR },
        });
        workOrderId = wo.id;

        const draft = await prisma.purchaseOrder.create({
            data: {
                slug: `${WO_PREFIX}BLOCK-A`, supplier_id: supplier.id, source: "FORECAST_WORK_ORDER",
                currency: "IDR", exchange_rate: 1, po_date: new Date("2027-08-11T00:00:00.000Z"),
                total_amount: 20000, total_amount_idr: 20000, supplier_payable_amount: 20000, supplier_payable_amount_idr: 20000, created_by: WO_ACTOR, updated_by: WO_ACTOR,
            },
        });
        const draftItem = await prisma.purchaseOrderItem.create({
            data: {
                slug: `${WO_PREFIX}BLOCK-A-ITEM`, po_id: draft.id, rm_id: OLD_RM_ID,
                rm_name_snapshot: "RM WO Coverage", ordered_qty: 20, manual_qty: 0, unit_price: 1000,
            },
        });
        await prisma.pOWorkOrderAllocation.create({
            data: { work_order_id: wo.id, po_item_id: draftItem.id, allocated_qty: 20, created_by: WO_ACTOR },
        });

        const ordered = await prisma.purchaseOrder.create({
            data: {
                slug: `${WO_PREFIX}ORDER-A`, po_number: "PO-202708-0001", supplier_id: supplier.id, source: "FORECAST_WORK_ORDER",
                status: "ORDERED", currency: "IDR", exchange_rate: 1, po_date: new Date("2027-08-11T00:00:00.000Z"),
                total_amount: 50000, total_amount_idr: 50000, supplier_payable_amount: 50000, supplier_payable_amount_idr: 50000, created_by: WO_ACTOR, updated_by: WO_ACTOR,
                ordered_by: WO_ACTOR, ordered_at: new Date(),
            },
        });
        const orderedItem = await prisma.purchaseOrderItem.create({
            data: {
                slug: `${WO_PREFIX}ORDER-A-ITEM`, po_id: ordered.id, rm_id: OLD_RM_ID,
                rm_name_snapshot: "RM WO Coverage", ordered_qty: 50, manual_qty: 0, unit_price: 1000,
            },
        });
        await prisma.pOWorkOrderAllocation.create({
            data: { work_order_id: wo.id, po_item_id: orderedItem.id, allocated_qty: 50, created_by: WO_ACTOR },
        });
    });

    afterEach(async () => {
        await seedPurchaseFixtures();
        await prisma.itemSupplier.deleteMany({ where: { supplier: { slug: "po-wo-supplier" } } });
        await prisma.supplier.deleteMany({ where: { slug: "po-wo-supplier" } });
    });

    test("AC4: lists the item Work Orders only, with draft reservation and ordered coverage", async () => {
        // An old GENERAL Work Order of an old RM in the same month never shows (BR3).
        await prisma.rMWorkOrder.create({
            data: { rm_id: OLD_RM_ID, month: 8, year: 2027, quantity: 7, status: "APPROVED", approved_by: WO_ACTOR, approved_at: new Date(), created_by: WO_ACTOR },
        });
        const result = await listWorkOrders({ status: "APPROVED", month: 8, year: 2027, page: 1, take: 25 });

        expect(result.items.filter((item) => item.item_id === ITEM_ID)).toHaveLength(1);
        expect(result.items.every((item) => item.item_id !== undefined)).toBe(true);
        expect(result.items.find((item) => item.work_order_id === workOrderId)).toMatchObject({
            item_id: ITEM_ID, sku: `${PREFIX}R1`, item_type: "RM",
            approved_qty: 100, draft_reserved_qty: 20, ordered_covered_qty: 50,
            reserved_qty: 70, remaining_qty: 30, coverage: "RESERVED",
        });
        expect(result.items.some((item) => item.approved_qty === 7)).toBe(false);
        await prisma.rMWorkOrder.deleteMany({ where: { rm_id: OLD_RM_ID } });
    });

    // D9 T12 (BR1, BR14, data.md → Readers): the WO list counts `allocated_qty − cancelled_qty`, both in the item unit. The real cancel of 1 ROLL
    // on an allocation of 200 PCS at 100 PCS per ROLL stores 100 PCS, so the line adds 100 PCS; a closed allocation adds 0.
    // The reader never reads `cancelled_line_qty` (the line-unit running total, here 1 and 0.3).
    const system: RequestUser = { id: "system", role: "staff", perms: [], email: WO_ACTOR, is_system: true };

    /**
     * T-R2-F3: the item is counted in PCS and the PO line in ROLL, so the line unit and the item unit are two different units (the
     * ratio converts between them). Returns the ROLL unit id for the PO line.
     */
    async function usePcsItemWithRollLineUnit(): Promise<number> {
        const pcs = await fixture.createRm({ sku: `${PREFIX}PCS`, unit: "PCS" });
        const roll = await fixture.createRm({ sku: `${PREFIX}ROLL`, unit: "ROLL" });
        const pcsUnit = (await prisma.item.findUniqueOrThrow({ where: { id: pcs.id }, select: { unit_id: true } })).unit_id;
        const rollUnit = (await prisma.item.findUniqueOrThrow({ where: { id: roll.id }, select: { unit_id: true } })).unit_id;
        await prisma.item.update({ where: { id: ITEM_ID }, data: { unit_id: pcsUnit } });
        expect(rollUnit).not.toBe(pcsUnit);
        return rollUnit;
    }

    /** An ORDERED PO with one item line (ratio n/d, line unit `lineUnitId`) and one allocation on `forWorkOrderId`; a PO holds one line per item, so each call makes its own PO. */
    async function allocateOnItemLine(
        suffix: string, number: string, forWorkOrderId: number, lineUnitId: number,
        line: { ordered: number; manual: number; ratio: [number, number] },
        allocation: { allocated: number; cancelled?: number; cancelledLine?: number },
    ) {
        const item = await prisma.item.findUniqueOrThrow({ where: { id: ITEM_ID }, select: { sku: true } });
        const po = await prisma.purchaseOrder.create({
            data: {
                slug: `${WO_PREFIX}ORDER-${suffix}`, po_number: number, supplier_id: supplierId, source: "MANUAL",
                status: "ORDERED", currency: "IDR", exchange_rate: 1, version: 1, po_date: new Date("2027-08-11T00:00:00.000Z"),
                total_amount: 50000, total_amount_idr: 50000, supplier_payable_amount: 50000, supplier_payable_amount_idr: 50000, created_by: WO_ACTOR, updated_by: WO_ACTOR,
                ordered_by: WO_ACTOR, ordered_at: new Date(),
            },
        });
        const row = await prisma.purchaseOrderItem.create({
            data: {
                slug: `${WO_PREFIX}ORDER-${suffix}-ITEM`, po_id: po.id, item_id: ITEM_ID, item_type: "RM", unit_id: lineUnitId,
                item_unit_ratio_n: line.ratio[0], item_unit_ratio_d: line.ratio[1], rm_code_snapshot: item.sku, rm_name_snapshot: item.sku,
                ordered_qty: line.ordered, manual_qty: line.manual, unit_price: 1000,
            },
        });
        await prisma.pOWorkOrderAllocation.create({
            data: {
                work_order_id: forWorkOrderId, po_item_id: row.id, allocated_qty: allocation.allocated, cancelled_qty: allocation.cancelled ?? 0,
                cancelled_line_qty: allocation.cancelledLine ?? 0, created_by: WO_ACTOR,
            },
        });
        return { po, itemSlug: row.slug };
    }

    test("D9 BR1, BR14: a real cancel of 1 ROLL (100 PCS) covers 100 PCS and a closed allocation covers 0 in ordered_covered_qty (B2-R1-F1)", async () => {
        await prisma.rMWorkOrder.update({ where: { id: workOrderId }, data: { quantity: 1000 } });
        // ORDER-B: 3 ROLL at 100 PCS per ROLL, an allocation of 200 PCS (2 ROLL), a manual part of 1 ROLL. The cancel runs through the service.
        const rollUnit = await usePcsItemWithRollLineUnit();
        const b = await allocateOnItemLine("B", "PO-202708-0002", workOrderId, rollUnit, { ordered: 3, manual: 1, ratio: [100, 1] }, { allocated: 200 });
        await cancelPurchaseOrder(b.po.slug, {
            expected_version: 1, reason: "Supplier tidak bisa kirim sisa",
            cancellations: [{ item_slug: b.itemSlug, cancel_qty: 1, manual_cancel_qty: 0, allocation_cancellations: [{ work_order_id: workOrderId, cancel_qty: 1 }], cancel_unit: "LINE" }],
        }, system, WO_ACTOR);
        const stored = await prisma.pOWorkOrderAllocation.findFirstOrThrow({ where: { po_item: { po_id: b.po.id } }, select: { cancelled_qty: true, cancelled_line_qty: true } });
        expect([stored.cancelled_line_qty.toNumber(), stored.cancelled_qty.toNumber()]).toEqual([1, 100]);
        // ORDER-C: a closed allocation (stored 30 of 30 PCS, running total 0.3 line unit) on an old line.
        const orderC = await prisma.purchaseOrder.create({
            data: {
                slug: `${WO_PREFIX}ORDER-C`, po_number: "PO-202708-0003", supplier_id: supplierId, source: "FORECAST_WORK_ORDER",
                status: "ORDERED", currency: "IDR", exchange_rate: 1, po_date: new Date("2027-08-11T00:00:00.000Z"),
                total_amount: 50000, total_amount_idr: 50000, supplier_payable_amount: 50000, supplier_payable_amount_idr: 50000, created_by: WO_ACTOR, updated_by: WO_ACTOR,
                ordered_by: WO_ACTOR, ordered_at: new Date(),
            },
        });
        const itemC = await prisma.purchaseOrderItem.create({
            data: { slug: `${WO_PREFIX}ORDER-C-ITEM`, po_id: orderC.id, rm_id: OLD_RM_ID, rm_name_snapshot: "RM WO Coverage", ordered_qty: 1, cancelled_qty: 0.3, manual_qty: 0, unit_price: 1000 },
        });
        await prisma.pOWorkOrderAllocation.create({
            data: { work_order_id: workOrderId, po_item_id: itemC.id, allocated_qty: 30, cancelled_qty: 30, cancelled_line_qty: 0.3, created_by: WO_ACTOR },
        });

        const result = await listWorkOrders({ status: "APPROVED", month: 8, year: 2027, page: 1, take: 25 });

        // ORDER-A holds 50, ORDER-B adds 100 (partial) and 0 (closed); the draft keeps 20.
        expect(result.items.find((item) => item.work_order_id === workOrderId)).toMatchObject({
            approved_qty: 1000, draft_reserved_qty: 20, ordered_covered_qty: 150, reserved_qty: 170, remaining_qty: 830,
        });
    });

    test("D9 AC28 (B2-R1-F1): an allocation closed with the running total 0 (stored 0.01 of 0.01 PCS at ratio 3/2) covers 0 on a separate Work Order", async () => {
        const second = await prisma.rMWorkOrder.create({
            data: { item_id: ITEM_ID, item_type: "RM", month: 9, year: 2027, quantity: 100, status: "APPROVED", approved_by: WO_ACTOR, approved_at: new Date(), created_by: WO_ACTOR },
        });
        // The state after the first close of AC28: cancelled_qty = allocated_qty = 0.01 PCS, cancelled_line_qty = 0. A reader that derives the reservation
        // from the line-unit total (0.01 − 0 × 3/2) would count 0.01 here.
        const rollUnit = await usePcsItemWithRollLineUnit();
        await allocateOnItemLine("D", "PO-202709-0001", second.id, rollUnit, { ordered: 0.04, manual: 0.03, ratio: [3, 2] }, { allocated: 0.01, cancelled: 0.01, cancelledLine: 0 });

        const result = await listWorkOrders({ status: "APPROVED", month: 9, year: 2027, page: 1, take: 25 });

        expect(result.items.find((item) => item.work_order_id === second.id)).toMatchObject({
            approved_qty: 100, draft_reserved_qty: 0, ordered_covered_qty: 0, reserved_qty: 0, remaining_qty: 100,
        });
    });

    test("AC11: preferred_supplier shows the link currency, not the supplier currency", async () => {
        await prisma.itemSupplier.updateMany({ where: { supplier_id: supplierId, item_id: ITEM_ID }, data: { currency: "USD", unit_price: 12.5 } });

        const result = await listWorkOrders({ status: "APPROVED", month: 8, year: 2027, page: 1, take: 25 });

        expect(result.items.find((item) => item.work_order_id === workOrderId)?.preferred_supplier).toMatchObject({ currency: "USD", unit_price: 12.5 });
    });

    test("rejects reset when any Purchase allocation exists", async () => {
        await expect(resetWorkOrder(ITEM_ID, 8, 2027, workOrderId, 1, WO_ACTOR)).rejects.toMatchObject({
            statusCode: 409, code: "WORK_ORDER_HAS_PURCHASE_ALLOCATIONS",
        });
        await expect(resetWorkOrder(ITEM_ID, 8, 2027, workOrderId, 1, WO_ACTOR)).rejects.toThrow("DRAFT:PO-WO-BLOCK-A");
    });
});

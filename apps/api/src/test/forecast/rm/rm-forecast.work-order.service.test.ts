import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { Pool } from "pg";
import prisma from "../../../config/prisma.js";
import { env } from "../../../config/env.js";
import {
    listWorkOrders,
    resetWorkOrder,
    saveWorkOrder,
} from "../../../modules/application/forecast/rm/rm-forecast.service.js";
import { approveWorkOrderWithClient } from "../../../modules/application/forecast/rm/internal/rm-work-order.shared.js";
import { loadRmPlanningSource } from "../../../modules/application/forecast/rm/internal/rm-planning.anchor-source.legacy.shared.js";

const RM_ID = "rm-work-order-race";
const RM_SLUG = "rm-work-order-race";
const ACTOR = "rm-work-order-race@test.local";

const WO_RM_ID = "rm-work-order-coverage";
const WO_RM_SLUG = "rm-work-order-coverage";
const WO_ACTOR = "rm-work-order-coverage@test.local";
const WO_PREFIX = "PO-WO-";

async function cleanup() {
    await prisma.rMForecast.deleteMany({ where: { rm_id: RM_ID } });
    await prisma.rMWorkOrderChange.deleteMany({ where: { rm_id: RM_ID } });
    await prisma.rMRecommendationCorrection.deleteMany({ where: { rm_id: RM_ID } });
    await prisma.rMWorkOrder.deleteMany({ where: { rm_id: RM_ID } });
    await prisma.rawMaterial.deleteMany({ where: { id: RM_ID } });
}

beforeEach(async () => {
    await cleanup();
    await prisma.rawMaterial.create({
        data: { id: RM_ID, slug: RM_SLUG, barcode: "RM-WO-RACE", name: "RM WO Race", is_others: false, updated_by: ACTOR },
    });
});
afterEach(cleanup);

describe("saveWorkOrder concurrency", () => {
    test("handles two concurrent creates without leaking a unique error", async () => {
        const results = await Promise.allSettled([
            saveWorkOrder({ rm_slug: RM_SLUG, month: 1, year: 2026, work_order_quantity: 10, expected_work_order_id: null, expected_version: 0 }, ACTOR),
            saveWorkOrder({ rm_slug: RM_SLUG, month: 1, year: 2026, work_order_quantity: 20, expected_work_order_id: null, expected_version: 0 }, ACTOR),
        ]);

        expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
        expect(results.filter((result) => result.status === "rejected")).toHaveLength(1);
        expect(await prisma.rMWorkOrder.count({ where: { rm_id: RM_ID, month: 1, year: 2026 } })).toBe(1);
    });

    test("editing an approved row returns it to draft and requires reapproval", async () => {
        const draft = await saveWorkOrder({ rm_slug: RM_SLUG, month: 1, year: 2026, work_order_quantity: 10, expected_work_order_id: null, expected_version: 0 }, ACTOR);
        const approved = await prisma.$transaction((tx) => approveWorkOrderWithClient(tx, { id: RM_ID }, { month: 1, year: 2026, work_order_id: draft.id!, expected_version: draft.version! }, ACTOR, null));
        const updated = await saveWorkOrder({ rm_slug: RM_SLUG, month: 1, year: 2026, work_order_quantity: 20, expected_work_order_id: approved.id!, expected_version: approved.version! }, ACTOR);

        const row = await prisma.rMWorkOrder.findUniqueOrThrow({
            where: { rm_id_month_year: { rm_id: RM_ID, month: 1, year: 2026 } },
        });
        expect(row.quantity.toNumber()).toBe(20);
        expect(row.status).toBe("DRAFT");
        expect(updated.approved_by).toBeNull();
    });
});

describe("Work Order on a finalized period", () => {
    const finalize = (month: number, year: number) => prisma.rMForecast.create({
        data: {
            rm_id: RM_ID, month, year, status: "FINALIZED",
            base_forecast: 0, final_forecast: 0,
            forecast_for: new Date(Date.UTC(year, month - 1, 1)),
            generated_in: new Date(Date.UTC(year, month - 1, 1)),
        },
    });

    test("save, approve, and reset are rejected while the RM period is finalized", async () => {
        const draft = await saveWorkOrder({ rm_slug: RM_SLUG, month: 2, year: 2026, work_order_quantity: 10, expected_work_order_id: null, expected_version: 0 }, ACTOR);
        await finalize(2, 2026);

        await expect(saveWorkOrder({ rm_slug: RM_SLUG, month: 2, year: 2026, work_order_quantity: 20, expected_work_order_id: draft.id!, expected_version: draft.version! }, ACTOR)).rejects.toThrow("sudah di-finalize");
        await expect(prisma.$transaction((tx) => approveWorkOrderWithClient(tx, { id: RM_ID }, { month: 2, year: 2026, work_order_id: draft.id!, expected_version: draft.version! }, ACTOR, null))).rejects.toThrow("sudah di-finalize");
        await expect(resetWorkOrder(RM_SLUG, 2, 2026, draft.id!, draft.version!, ACTOR)).rejects.toThrow("sudah di-finalize");

        const row = await prisma.rMWorkOrder.findUniqueOrThrow({ where: { id: draft.id! } });
        expect(row.quantity.toNumber()).toBe(10);
        expect(row.status).toBe("DRAFT");
    });

    test("a finalized period rejects a Work Order save although a FAVOURITE FG now adds RM need", async () => {
        const fg = await prisma.finishGood.create({
            data: { code: "RM-WO-FAV-FG", slug: "rm-wo-fav-fg", name: "RM WO FAVOURITE FG", status: "FAVOURITE", updated_by: ACTOR },
        });
        try {
            await prisma.fGRecipe.create({ data: { fg_id: fg.id, updated_by: ACTOR } });
            await prisma.fGRecipeItem.create({ data: { fg_id: fg.id, rm_id: RM_ID, quantity: 2 } });
            await prisma.forecast.create({
                data: {
                    fg_id: fg.id, month: 3, year: 2026, base_forecast: 25, final_forecast: 25,
                    model_used: "LINEAR_REGRESSION", status: "DRAFT",
                    forecast_for: new Date(Date.UTC(2026, 2, 1)), generated_in: new Date(Date.UTC(2026, 2, 1)),
                },
            });
            await finalize(3, 2026);
            const source = await loadRmPlanningSource(prisma, [RM_ID], { month: 3, year: 2026, horizon: 1 });
            expect(source.get(RM_ID)?.monthly[0]?.toNumber()).toBe(50);

            await expect(saveWorkOrder({ rm_slug: RM_SLUG, month: 3, year: 2026, work_order_quantity: 50, expected_work_order_id: null, expected_version: 0 }, ACTOR))
                .rejects.toMatchObject({ statusCode: 409, code: "RM_PERIOD_FINALIZED" });
            expect(await prisma.rMWorkOrder.count({ where: { rm_id: RM_ID, month: 3, year: 2026 } })).toBe(0);
        } finally {
            await prisma.forecast.deleteMany({ where: { fg_id: fg.id } });
            await prisma.fGRecipeItem.deleteMany({ where: { fg_id: fg.id } });
            await prisma.fGRecipe.deleteMany({ where: { fg_id: fg.id } });
            await prisma.finishGood.delete({ where: { id: fg.id } });
        }
    });

    test("review F6: a Work Order save waits for an in-flight finalize and then rejects", async () => {
        await prisma.rMForecast.create({
            data: {
                rm_id: RM_ID, month: 4, year: 2026, status: "DRAFT", base_forecast: 0, final_forecast: 0,
                forecast_for: new Date(Date.UTC(2026, 3, 1)), generated_in: new Date(Date.UTC(2026, 3, 1)),
            },
        });
        const finalizer = new Pool({ connectionString: env.DATABASE_URL, max: 2 });
        const connection = await finalizer.connect();
        const observer = await finalizer.connect();
        let outcome: PromiseSettledResult<unknown>;
        try {
            const pid = (await connection.query<{ pid: number }>("SELECT pg_backend_pid() AS pid")).rows[0]!.pid;
            await connection.query("BEGIN");
            await connection.query("SELECT id FROM rm_forecasts WHERE rm_id = $1 AND month = 4 AND year = 2026 FOR UPDATE", [RM_ID]);
            const pending = Promise.allSettled([saveWorkOrder({ rm_slug: RM_SLUG, month: 4, year: 2026, work_order_quantity: 10, expected_work_order_id: null, expected_version: 0 }, ACTOR)]);
            for (let attempt = 0; attempt < 200; attempt += 1) {
                // Only a backend blocked by this finalizer counts, not any other waiter.
                const { rows } = await observer.query("SELECT 1 FROM pg_stat_activity WHERE $1 = ANY(pg_blocking_pids(pid))", [pid]);
                if (rows.length > 0) break;
                if (attempt === 199) throw new Error("the Work Order save never waited on the period lock");
                await new Promise((resolve) => setTimeout(resolve, 25));
            }
            await connection.query("UPDATE rm_forecasts SET status = 'FINALIZED' WHERE rm_id = $1 AND month = 4 AND year = 2026", [RM_ID]);
            await connection.query("COMMIT");
            [outcome] = await pending;
        } finally {
            connection.release();
            observer.release();
            await finalizer.end();
        }
        expect(outcome.status).toBe("rejected");
        expect((outcome as PromiseRejectedResult).reason).toMatchObject({ statusCode: 409, message: expect.stringContaining("sudah di-finalize") });
        expect(await prisma.rMWorkOrder.count({ where: { rm_id: RM_ID, month: 4, year: 2026 } })).toBe(0);
    });

    test("a finalized other month does not block the Work Order", async () => {
        await finalize(3, 2026);
        const draft = await saveWorkOrder({ rm_slug: RM_SLUG, month: 2, year: 2026, work_order_quantity: 10, expected_work_order_id: null, expected_version: 0 }, ACTOR);
        expect(draft.quantity).toBe(10);
    });
});

describe("Work Order Purchase coverage and reset guard", () => {
    let workOrderId: number;
    let supplierId: number;

    async function seedPurchaseFixtures() {
        await prisma.purchaseReceiptItem.deleteMany({ where: { receipt: { po: { slug: { startsWith: WO_PREFIX } } } } });
        await prisma.purchaseReceipt.deleteMany({ where: { po: { slug: { startsWith: WO_PREFIX } } } });
        await prisma.purchaseOrderChange.deleteMany({ where: { po: { slug: { startsWith: WO_PREFIX } } } });
        await prisma.pOWorkOrderAllocation.deleteMany({ where: { po_item: { po: { slug: { startsWith: WO_PREFIX } } } } });
        await prisma.purchaseOrderItem.deleteMany({ where: { po: { slug: { startsWith: WO_PREFIX } } } });
        await prisma.purchaseOrder.deleteMany({ where: { slug: { startsWith: WO_PREFIX } } });
        await prisma.purchaseDocumentSequence.deleteMany({ where: { period_key: { startsWith: "202608" } } });
    }

    beforeEach(async () => {
        await seedPurchaseFixtures();
        await prisma.rMWorkOrder.deleteMany({ where: { rm_id: WO_RM_ID } });
        await prisma.supplierMaterial.deleteMany({ where: { raw_material_id: WO_RM_ID } });
        await prisma.rawMaterial.deleteMany({ where: { id: WO_RM_ID } });
        await prisma.supplier.deleteMany({ where: { slug: "po-wo-supplier" } });

        const rm = await prisma.rawMaterial.create({
            data: { id: WO_RM_ID, slug: WO_RM_SLUG, barcode: "RM-WO-COV", name: "RM WO Coverage", is_others: false, updated_by: WO_ACTOR },
        });
        const supplier = await prisma.supplier.create({
            data: { code: "PO-WO-SUP", slug: "po-wo-supplier", name: "PO WO Supplier", source: "LOCAL", currency: "IDR", updated_by: WO_ACTOR },
        });
        supplierId = supplier.id;
        await prisma.supplierMaterial.create({
            data: { supplier_id: supplier.id, currency: supplier.currency, raw_material_id: rm.id, unit_price: 1000, min_buy: 1, lead_time: 7, is_preferred: true },
        });
        const wo = await prisma.rMWorkOrder.create({
            data: { rm_id: WO_RM_ID, month: 8, year: 2026, quantity: 100, status: "APPROVED", approved_by: WO_ACTOR, approved_at: new Date(), created_by: WO_ACTOR },
        });
        workOrderId = wo.id;

        const draft = await prisma.purchaseOrder.create({
            data: {
                slug: `${WO_PREFIX}BLOCK-A`, supplier_id: supplier.id, source: "FORECAST_WORK_ORDER",
                currency: "IDR", exchange_rate: 1, po_date: new Date("2026-08-11T00:00:00.000Z"),
                total_amount: 20000, total_amount_idr: 20000, supplier_payable_amount: 20000, supplier_payable_amount_idr: 20000, created_by: WO_ACTOR, updated_by: WO_ACTOR,
            },
        });
        const draftItem = await prisma.purchaseOrderItem.create({
            data: {
                slug: `${WO_PREFIX}BLOCK-A-ITEM`, po_id: draft.id, rm_id: WO_RM_ID,
                rm_name_snapshot: "RM WO Coverage", ordered_qty: 20, manual_qty: 0, unit_price: 1000,
            },
        });
        await prisma.pOWorkOrderAllocation.create({
            data: { work_order_id: wo.id, po_item_id: draftItem.id, allocated_qty: 20, created_by: WO_ACTOR },
        });

        const ordered = await prisma.purchaseOrder.create({
            data: {
                slug: `${WO_PREFIX}ORDER-A`, po_number: "PO-202608-0001", supplier_id: supplier.id, source: "FORECAST_WORK_ORDER",
                status: "ORDERED", currency: "IDR", exchange_rate: 1, po_date: new Date("2026-08-11T00:00:00.000Z"),
                total_amount: 50000, total_amount_idr: 50000, supplier_payable_amount: 50000, supplier_payable_amount_idr: 50000, created_by: WO_ACTOR, updated_by: WO_ACTOR,
                ordered_by: WO_ACTOR, ordered_at: new Date(),
            },
        });
        const orderedItem = await prisma.purchaseOrderItem.create({
            data: {
                slug: `${WO_PREFIX}ORDER-A-ITEM`, po_id: ordered.id, rm_id: WO_RM_ID,
                rm_name_snapshot: "RM WO Coverage", ordered_qty: 50, manual_qty: 0, unit_price: 1000,
            },
        });
        await prisma.pOWorkOrderAllocation.create({
            data: { work_order_id: wo.id, po_item_id: orderedItem.id, allocated_qty: 50, created_by: WO_ACTOR },
        });
    });

    afterEach(async () => {
        await seedPurchaseFixtures();
        await prisma.rMWorkOrderChange.deleteMany({ where: { rm_id: WO_RM_ID } });
        await prisma.rMRecommendationCorrection.deleteMany({ where: { rm_id: WO_RM_ID } });
        await prisma.rMWorkOrder.deleteMany({ where: { rm_id: WO_RM_ID } });
        await prisma.supplierMaterial.deleteMany({ where: { raw_material_id: WO_RM_ID } });
        await prisma.rawMaterial.deleteMany({ where: { id: WO_RM_ID } });
        await prisma.supplier.deleteMany({ where: { slug: "po-wo-supplier" } });
    });

    test("lists approved Work Orders with draft reservation and ordered coverage", async () => {
        const result = await listWorkOrders({ status: "APPROVED", month: 8, year: 2026, page: 1, take: 25 });
        expect(result.items.find((item) => item.work_order_id === workOrderId)).toMatchObject({
            approved_qty: 100, draft_reserved_qty: 20, ordered_covered_qty: 50,
            reserved_qty: 70, remaining_qty: 30, coverage: "RESERVED",
        });
    });

    test("AC11: preferred_supplier shows the link currency, not the supplier currency", async () => {
        await prisma.supplierMaterial.updateMany({ where: { supplier_id: supplierId, raw_material_id: WO_RM_ID }, data: { currency: "USD", unit_price: 12.5 } });

        const result = await listWorkOrders({ status: "APPROVED", month: 8, year: 2026, page: 1, take: 25 });

        expect(result.items.find((item) => item.work_order_id === workOrderId)?.preferred_supplier).toMatchObject({ currency: "USD", unit_price: 12.5 });
    });

    test("rejects reset when any Purchase allocation exists", async () => {
        await expect(resetWorkOrder(WO_RM_SLUG, 8, 2026, workOrderId, 1, WO_ACTOR)).rejects.toMatchObject({
            statusCode: 409, code: "WORK_ORDER_HAS_PURCHASE_ALLOCATIONS",
        });
        await expect(resetWorkOrder(WO_RM_SLUG, 8, 2026, workOrderId, 1, WO_ACTOR)).rejects.toThrow("DRAFT:PO-WO-BLOCK-A");
    });
});

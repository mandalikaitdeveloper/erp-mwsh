import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { Prisma } from "@prisma/client";
import prisma from "../../config/prisma.js";
import { cleanupTracking, day, seedItemTrackingPo, seedProduction } from "../purchase/tracking/tracking.fixture.js";

// Production batches migration (PB-BR2, PB-BR6, PB-AC8, PB-AC15). Runs on the real migrated tables (L021). The backfill
// statement is read from the migration file and run again on production rows seeded after the migration, so the test proves the
// shipped SQL and its re-run behavior.
const MIGRATION = new URL("../../../prisma/migrations/20261214130000_tracking_production_batches/migration.sql", import.meta.url);
// The text after the marker starts inside the comment line: drop that line and the comment lines that follow.
const BACKFILL = readFileSync(MIGRATION, "utf8").split("-- PB-BR6")[1]!.split("\n").slice(1).filter((line) => !line.startsWith("--")).join("\n");

beforeEach(cleanupTracking);
afterEach(async () => {
    // Batches restrict their PO Items: remove them first, then the fixture cleanup removes the rest.
    await prisma.purchaseTrackingProductionBatch.deleteMany();
    await cleanupTracking();
    // The item PO fixture creates the one QC Warehouse (BR35). The later migration files of this serial run insert their own
    // QC_INCOMING rows, so this file leaves none behind.
    await prisma.warehouse.deleteMany({ where: { stock_role: "QC_INCOMING" } });
});

const batchesOf = (itemId: string) => prisma.purchaseTrackingProductionBatch.findMany({ where: { po_item_id: itemId }, orderBy: { batch_no: "asc" } });
// A Prisma call is lazy: `expect(...).rejects` needs a real promise, so every call goes through an async function.
const run = async <T>(call: PromiseLike<T>): Promise<T> => await call;
const newBatch = async (po: { po_id: string; po_item_ids: string[] }, index: number, over: Partial<Prisma.PurchaseTrackingProductionBatchUncheckedCreateInput> = {}) =>
    await prisma.purchaseTrackingProductionBatch.create({
        data: {
            slug: `pbt-${crypto.randomUUID()}`,
            po_id: po.po_id,
            po_item_id: po.po_item_ids[index]!,
            batch_no: 1,
            quantity: new Prisma.Decimal(100),
            created_by: "seed@test.local",
            updated_by: "seed@test.local",
            ...over,
        },
    });

describe("backfill: batch 1 for every production row (PB-BR6)", () => {
    test("PB-AC8: a production row becomes batch 1 of its item with the net quantity and its copied fields", async () => {
        const po = await seedItemTrackingPo({ quantities: [1000], cancelled: [100] });
        const row = await seedProduction(po, 0, {
            stage: "IN_PRODUCTION",
            blocker_note: "Menunggu bahan",
            planned_start_date: day("2026-12-14"),
            planned_finish_date: day("2026-12-21"),
            actual_start_date: day("2026-12-14"),
            production_days: 7,
            check_required: true,
        });
        const before = await prisma.purchaseTrackingProduction.count({ where: { po_id: po.po_id } });
        await prisma.$executeRawUnsafe(BACKFILL);
        const [batch] = await batchesOf(po.po_item_ids[0]!);
        expect(batch).toMatchObject({
            batch_no: 1,
            stage: "IN_PRODUCTION",
            blocker_note: "Menunggu bahan",
            production_days: 7,
            check_required: true,
            revision: row.revision,
            created_by: "seed@test.local",
        });
        expect(Number(batch!.quantity)).toBe(900);
        expect(batch!.planned_start_date?.toISOString().slice(0, 10)).toBe("2026-12-14");
        expect(batch!.planned_finish_date?.toISOString().slice(0, 10)).toBe("2026-12-21");
        expect(await prisma.purchaseTrackingProduction.count({ where: { po_id: po.po_id } })).toBe(before);
    });

    test("PB-AC15: a fully cancelled item gets no batch, and a second run adds nothing", async () => {
        const po = await seedItemTrackingPo({ quantities: [500, 400], cancelled: [500, 0] });
        await seedProduction(po, 0);
        await seedProduction(po, 1);
        await prisma.$executeRawUnsafe(BACKFILL);
        expect(await batchesOf(po.po_item_ids[0]!)).toHaveLength(0);
        expect(await batchesOf(po.po_item_ids[1]!)).toHaveLength(1);
        await prisma.$executeRawUnsafe(BACKFILL);
        expect(await batchesOf(po.po_item_ids[1]!)).toHaveLength(1);
        expect(await prisma.purchaseTrackingProduction.count({ where: { po_id: po.po_id } })).toBe(2);
    });

    test("an item without a production row gets no batch", async () => {
        const po = await seedItemTrackingPo({ quantities: [300] });
        await prisma.$executeRawUnsafe(BACKFILL);
        expect(await batchesOf(po.po_item_ids[0]!)).toHaveLength(0);
    });
});

describe("constraints", () => {
    test("quantity must be above 0 and the batch number at least 1", async () => {
        const po = await seedItemTrackingPo({ quantities: [1000] });
        await expect(newBatch(po, 0, { quantity: new Prisma.Decimal(0) })).rejects.toThrow();
        await expect(newBatch(po, 0, { batch_no: 0 })).rejects.toThrow();
    });

    test("days must be 1 to 999 and the finish must equal the start plus the days", async () => {
        const po = await seedItemTrackingPo({ quantities: [1000] });
        await expect(newBatch(po, 0, { production_days: 1000, planned_start_date: day("2026-12-14"), planned_finish_date: day("2029-09-10") })).rejects.toThrow();
        await expect(newBatch(po, 0, { production_days: 7, planned_start_date: day("2026-12-14"), planned_finish_date: day("2026-12-22") })).rejects.toThrow();
        await expect(newBatch(po, 0, { production_days: 7, planned_start_date: day("2026-12-14"), planned_finish_date: day("2026-12-21") })).resolves.toMatchObject({ production_days: 7 });
    });

    test("one batch number per item", async () => {
        const po = await seedItemTrackingPo({ quantities: [1000] });
        await newBatch(po, 0, { batch_no: 1 });
        await expect(newBatch(po, 0, { batch_no: 1, quantity: new Prisma.Decimal(1) })).rejects.toThrow();
        await expect(newBatch(po, 0, { batch_no: 2, quantity: new Prisma.Decimal(1) })).resolves.toMatchObject({ batch_no: 2 });
    });
});

describe("quantity sum trigger (PB-BR2, D13)", () => {
    test("the batches of an item add up to at most the net quantity, on insert and on update", async () => {
        const po = await seedItemTrackingPo({ quantities: [1000], cancelled: [0] });
        await newBatch(po, 0, { batch_no: 1, quantity: new Prisma.Decimal(600) });
        await expect(newBatch(po, 0, { batch_no: 2, quantity: new Prisma.Decimal(401) })).rejects.toThrow(/purchase_tracking_batch_quantity_exceeds_net/);
        const second = await newBatch(po, 0, { batch_no: 2, quantity: new Prisma.Decimal(400) });
        await expect(run(prisma.purchaseTrackingProductionBatch.update({ where: { id: second.id }, data: { quantity: new Prisma.Decimal(401) } }))).rejects.toThrow(/exceeds_net/);
    });

    test("the net quantity is ordered minus cancelled", async () => {
        const po = await seedItemTrackingPo({ quantities: [1000], cancelled: [300] });
        await expect(newBatch(po, 0, { quantity: new Prisma.Decimal(701) })).rejects.toThrow(/exceeds_net/);
        await expect(newBatch(po, 0, { quantity: new Prisma.Decimal(700) })).resolves.toBeTruthy();
    });

    test("PB-AC13: a PO amendment that lowers the net quantity does not fire the trigger; the next batch write is refused", async () => {
        const po = await seedItemTrackingPo({ quantities: [1000] });
        const batch = await newBatch(po, 0, { quantity: new Prisma.Decimal(1000) });
        await prisma.purchaseOrderItem.update({ where: { id: po.po_item_ids[0]! }, data: { cancelled_qty: new Prisma.Decimal(300) } });
        expect(await batchesOf(po.po_item_ids[0]!)).toHaveLength(1);
        await expect(run(prisma.purchaseTrackingProductionBatch.update({ where: { id: batch.id }, data: { quantity: new Prisma.Decimal(900) } }))).rejects.toThrow(/exceeds_net/);
        await expect(run(prisma.purchaseTrackingProductionBatch.update({ where: { id: batch.id }, data: { quantity: new Prisma.Decimal(700) } }))).resolves.toBeTruthy();
    });
});

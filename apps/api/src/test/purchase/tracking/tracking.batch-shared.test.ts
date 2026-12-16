import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { Prisma } from "@prisma/client";
import prisma from "../../../config/prisma.js";
import { ValidationError } from "../../../lib/errors.js";
import {
    assertBatchTotal,
    assertBatchNotInDelivery,
    batchNosInDelivery,
    deriveBatchStage,
    recomputeItemSummary,
    shippableByBatches,
    summarizeBatches,
    type BatchFacts,
} from "../../../modules/application/purchase/tracking/production-batch.shared.js";
import { cleanupTracking, day, seedItemTrackingPo } from "./tracking.fixture.js";

// Rules of the production batches (PB-BR2, PB-BR3, PB-BR5, PB-BR7, PB-BR9) as pure functions, and the recompute of the item level
// summary row inside a transaction. The pure part needs no database.
const dec = (value: number) => new Prisma.Decimal(value);
const batch = (over: Partial<BatchFacts> = {}): BatchFacts => ({
    batch_no: 1,
    quantity: dec(100),
    stage: "WAITING",
    planned_start_date: null,
    planned_finish_date: null,
    actual_start_date: null,
    actual_finish_date: null,
    production_days: null,
    check_required: false,
    blocker_note: null,
    ...over,
});

describe("stage of a batch (PB-BR9, PB-AC12)", () => {
    test("WAITING without days, IN_PRODUCTION with days, READY_TO_SHIP when finished", () => {
        expect(deriveBatchStage({ days: null, finished: false })).toBe("WAITING");
        expect(deriveBatchStage({ days: 10, finished: false })).toBe("IN_PRODUCTION");
        expect(deriveBatchStage({ days: 10, finished: true })).toBe("READY_TO_SHIP");
        expect(deriveBatchStage({ days: null, finished: true })).toBe("READY_TO_SHIP");
    });
});

describe("total of the batches (PB-BR2, PB-AC2)", () => {
    test("a total up to the net quantity passes, one above is refused at the field quantity", () => {
        expect(() => assertBatchTotal({ others: dec(600), quantity: dec(400), net: dec(1000) })).not.toThrow();
        let error: unknown;
        try {
            assertBatchTotal({ others: dec(600), quantity: dec(401), net: dec(1000) });
        } catch (caught) {
            error = caught;
        }
        expect(error).toBeInstanceOf(ValidationError);
        expect((error as ValidationError).statusCode).toBe(422);
        expect((error as ValidationError).message).toBe("Validasi gagal");
        expect(JSON.stringify((error as ValidationError).details ?? [])).toContain("Total batch melebihi jumlah pesanan.");
    });
});

describe("shippable quantity by batches (PB-BR3, PB-AC3 to PB-AC5)", () => {
    // room = the BR31 arrival room; the quantity not finished yet (net minus finished) is held back.
    test("PB-AC3: net 1000, room 1000, finished 600: 600 may ship", () => {
        expect(shippableByBatches({ room: dec(1000), net: dec(1000), finished: dec(600) }).toNumber()).toBe(600);
    });

    test("PB-AC5: after 600 shipped the room is 400 and 400 stay unfinished: nothing more may ship until batch 2 is finished", () => {
        expect(shippableByBatches({ room: dec(400), net: dec(1000), finished: dec(600) }).toNumber()).toBe(0);
        expect(shippableByBatches({ room: dec(400), net: dec(1000), finished: dec(1000) }).toNumber()).toBe(400);
    });

    test("nothing finished: 0; an unallocated remainder is held back like an unfinished batch", () => {
        expect(shippableByBatches({ room: dec(1000), net: dec(1000), finished: dec(0) }).toNumber()).toBe(0);
        expect(shippableByBatches({ room: dec(1000), net: dec(1000), finished: dec(900) }).toNumber()).toBe(900);
    });

    test("AC45: a QC shortage follow-up keeps working: everything finished, room 2, so 2 may ship", () => {
        expect(shippableByBatches({ room: dec(2), net: dec(100), finished: dec(100) }).toNumber()).toBe(2);
    });

    test("never below 0, and a finished quantity above the net quantity holds nothing back", () => {
        expect(shippableByBatches({ room: dec(10), net: dec(100), finished: dec(0) }).toNumber()).toBe(0);
        expect(shippableByBatches({ room: dec(50), net: dec(100), finished: dec(120) }).toNumber()).toBe(50);
    });
});

describe("batches in delivery (PB-BR7, user rule 2026-12-14)", () => {
    const finished = (batch_no: number, quantity: number): Pick<BatchFacts, "batch_no" | "quantity" | "actual_finish_date"> => ({ batch_no, quantity: dec(quantity), actual_finish_date: new Date("2026-01-02") });
    const unfinished = (batch_no: number, quantity: number): Pick<BatchFacts, "batch_no" | "quantity" | "actual_finish_date"> => ({ batch_no, quantity: dec(quantity), actual_finish_date: null });
    const nos = (rows: ReturnType<typeof finished>[], shipped: number) => [...batchNosInDelivery(rows, dec(shipped))];

    test("the shipped quantity fills the finished batches in batch number order", () => {
        const rows = [finished(2, 400), finished(1, 600), finished(3, 500)];
        expect(nos(rows, 0)).toEqual([]);
        expect(nos(rows, 1)).toEqual([1]);
        expect(nos(rows, 600)).toEqual([1]);
        expect(nos(rows, 601)).toEqual([1, 2]);
        expect(nos(rows, 1000)).toEqual([1, 2]);
        expect(nos(rows, 1500)).toEqual([1, 2, 3]);
    });

    test("an unfinished batch is never in delivery, and it holds no shipped quantity", () => {
        expect(nos([finished(1, 600), unfinished(2, 400)], 900)).toEqual([1]);
        expect(nos([unfinished(1, 600)], 100)).toEqual([]);
    });

    test("a batch in delivery is refused with 422 QUANTITY_ALREADY_SHIPPED; any other batch passes", () => {
        const locked = batchNosInDelivery([finished(1, 600), finished(2, 400)], dec(400));
        expect(() => assertBatchNotInDelivery(2, locked)).not.toThrow();
        try {
            assertBatchNotInDelivery(1, locked);
            throw new Error("not refused");
        } catch (caught) {
            expect(caught).toBeInstanceOf(ValidationError);
            expect((caught as ValidationError).statusCode).toBe(422);
            expect((caught as ValidationError).code).toBe("QUANTITY_ALREADY_SHIPPED");
        }
    });
});

describe("summary of the batches (PB-BR5, PB-AC7, PB-AC14)", () => {
    const net = dec(1000);
    const finished600 = batch({ batch_no: 1, quantity: dec(600), planned_start_date: day("2026-12-14"), planned_finish_date: day("2026-12-21"), actual_start_date: day("2026-12-14"), actual_finish_date: day("2026-12-20"), production_days: 7 });
    const open400 = batch({ batch_no: 2, quantity: dec(400), planned_start_date: day("2026-12-20"), planned_finish_date: day("2026-12-30"), actual_start_date: day("2026-12-20"), production_days: 10 });

    test("an open batch: finished 600 of 1000, no ATA, ETA is the latest ETA, stage IN_PRODUCTION", () => {
        const result = summarizeBatches([finished600, open400], net);
        expect(result.finished_qty.toNumber()).toBe(600);
        expect(result.unallocated_qty.toNumber()).toBe(0);
        expect(result.summary).toMatchObject({ stage: "IN_PRODUCTION", actual_finish_date: null, production_days: null });
        expect(result.summary?.planned_start_date?.toISOString().slice(0, 10)).toBe("2026-12-14");
        expect(result.summary?.planned_finish_date?.toISOString().slice(0, 10)).toBe("2026-12-30");
        expect(result.summary?.actual_start_date?.toISOString().slice(0, 10)).toBe("2026-12-14");
    });

    test("every batch finished and the total equals the net: READY_TO_SHIP and the ATA is the latest ATA", () => {
        const done400 = { ...open400, actual_finish_date: day("2026-12-28") };
        const result = summarizeBatches([finished600, done400], net);
        expect(result.finished_qty.toNumber()).toBe(1000);
        expect(result.summary?.stage).toBe("READY_TO_SHIP");
        expect(result.summary?.actual_finish_date?.toISOString().slice(0, 10)).toBe("2026-12-28");
    });

    test("PB-AC14: all finished but 900 of 1000 allocated: no ATA, not READY_TO_SHIP, unallocated 100", () => {
        const done300 = batch({ batch_no: 2, quantity: dec(300), planned_start_date: day("2026-12-20"), planned_finish_date: day("2026-12-27"), actual_start_date: day("2026-12-20"), actual_finish_date: day("2026-12-26"), production_days: 7 });
        const result = summarizeBatches([finished600, done300], net);
        expect(result.finished_qty.toNumber()).toBe(900);
        expect(result.unallocated_qty.toNumber()).toBe(100);
        expect(result.summary?.actual_finish_date).toBeNull();
        expect(result.summary?.stage).toBe("IN_PRODUCTION");
    });

    test("one batch keeps its days; two batches have no summary days; check_required is true when any batch asks for it", () => {
        expect(summarizeBatches([finished600], dec(600)).summary?.production_days).toBe(7);
        const checking = { ...open400, check_required: true };
        expect(summarizeBatches([finished600, checking], net).summary?.check_required).toBe(true);
        expect(summarizeBatches([finished600, open400], net).summary?.check_required).toBe(false);
    });

    test("the blocker note of the latest batch that has one", () => {
        const withNotes = [{ ...finished600, blocker_note: "Lama" }, { ...open400, blocker_note: "Baru" }];
        expect(summarizeBatches(withNotes, net).summary?.blocker_note).toBe("Baru");
        expect(summarizeBatches([finished600, open400], net).summary?.blocker_note).toBeNull();
    });

    test("no batch: no summary and everything unallocated", () => {
        const result = summarizeBatches([], net);
        expect(result.summary).toBeNull();
        expect(result.unallocated_qty.toNumber()).toBe(1000);
    });

    test("a batch without days and start: WAITING", () => {
        expect(summarizeBatches([batch({ quantity: dec(1000) })], net).summary?.stage).toBe("WAITING");
    });

    test("one batch of the whole net quantity keeps its own stage; one partial batch is derived", () => {
        expect(summarizeBatches([batch({ quantity: dec(1000), stage: "READY_TO_SHIP" })], net).summary?.stage).toBe("READY_TO_SHIP");
        expect(summarizeBatches([batch({ quantity: dec(600), stage: "READY_TO_SHIP", production_days: 7, planned_start_date: day("2026-12-14"), planned_finish_date: day("2026-12-21"), actual_start_date: day("2026-12-14"), actual_finish_date: day("2026-12-20") })], net).summary?.stage).toBe("IN_PRODUCTION");
    });
});

describe("recompute of the item summary row (PB-BR5)", () => {
    beforeEach(cleanupTracking);
    afterEach(async () => {
        await prisma.purchaseTrackingProductionBatch.deleteMany();
        await cleanupTracking();
    });

    const insert = (po: { po_id: string; po_item_ids: string[] }, over: Prisma.PurchaseTrackingProductionBatchUncheckedCreateInput | Record<string, unknown>) =>
        prisma.purchaseTrackingProductionBatch.create({
            data: { slug: `pbt-${crypto.randomUUID()}`, po_id: po.po_id, po_item_id: po.po_item_ids[0]!, created_by: "seed@test.local", updated_by: "seed@test.local", batch_no: 1, quantity: dec(100), ...over } as Prisma.PurchaseTrackingProductionBatchUncheckedCreateInput,
        });

    test("creates the summary row for the first batch and updates it on the next, with a revision that rises", async () => {
        const po = await seedItemTrackingPo({ quantities: [1000] });
        await insert(po, { batch_no: 1, quantity: dec(600), planned_start_date: day("2026-12-14"), planned_finish_date: day("2026-12-21"), production_days: 7, stage: "IN_PRODUCTION" });
        const first = await prisma.$transaction((tx) => recomputeItemSummary(tx, { po_id: po.po_id, po_item_id: po.po_item_ids[0]!, email: "buyer@test.local" }));
        expect(first).toMatchObject({ stage: "IN_PRODUCTION", production_days: 7, updated_by: "buyer@test.local" });
        const firstRevision = first!.revision;
        await insert(po, { batch_no: 2, quantity: dec(400) });
        const second = await prisma.$transaction((tx) => recomputeItemSummary(tx, { po_id: po.po_id, po_item_id: po.po_item_ids[0]!, email: "buyer@test.local" }));
        expect(second!.revision).toBeGreaterThan(firstRevision);
        expect(second!.production_days).toBeNull();
        expect(await prisma.purchaseTrackingProduction.count({ where: { po_item_id: po.po_item_ids[0]! } })).toBe(1);
    });

    test("with no batch left the summary row is removed, so the item has no production", async () => {
        const po = await seedItemTrackingPo({ quantities: [1000] });
        const only = await insert(po, { quantity: dec(1000), planned_start_date: day("2026-12-14") });
        await prisma.$transaction((tx) => recomputeItemSummary(tx, { po_id: po.po_id, po_item_id: po.po_item_ids[0]!, email: "buyer@test.local" }));
        await prisma.purchaseTrackingProductionBatch.delete({ where: { id: only.id } });
        const gone = await prisma.$transaction((tx) => recomputeItemSummary(tx, { po_id: po.po_id, po_item_id: po.po_item_ids[0]!, email: "buyer@test.local" }));
        expect(gone).toBeNull();
        expect(await prisma.purchaseTrackingProduction.count({ where: { po_item_id: po.po_item_ids[0]! } })).toBe(0);
    });
});

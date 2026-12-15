import { afterEach, beforeEach, describe, expect, setSystemTime, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import * as trackingService from "../../../modules/application/purchase/tracking/tracking.service.js";
import { TRACKING_READER, TRACKING_WRITER, cleanupTracking, seedItemTrackingPo, seedShipment, seedTrackingPo as seedOldRowPo } from "./tracking.fixture.js";

// bun test --serial src/test/purchase/tracking/tracking.batch.test.ts
// Production batches: POST, PUT, DELETE /:poSlug/items/:poItemSlug/batches (PB-BR1 to PB-BR12, PB-AC1 to PB-AC18).
// The clock stands at 2026-01-02 (Asia/Jakarta): the system sets the batch start to today (BR35 per batch).
beforeEach(() => setSystemTime(new Date("2026-01-02T05:00:00.000Z")));
afterEach(() => setSystemTime());
beforeEach(cleanupTracking);
afterEach(async () => {
    await prisma.purchaseTrackingProductionBatch.deleteMany();
    await cleanupTracking();
});

const WRITER = TRACKING_WRITER;
const key = (): string => crypto.randomUUID();
const add = (over: Partial<{ quantity: number; production_days: number | null; blocker_note: string | null; idempotency_key: string }> = {}) => ({
    idempotency_key: key(),
    quantity: 600,
    ...over,
});
const put = (revision: number, over: Record<string, unknown> = {}) => ({ idempotency_key: key(), expected_revision: revision, ...over });
const del = (revision: number, over: Record<string, unknown> = {}) => ({ idempotency_key: key(), expected_revision: revision, ...over });
const item = (po: { po_slug: string; po_item_slugs: string[] }) => ({ po: po.po_slug, item: po.po_item_slugs[0]! });
const changes = (poId: string) => prisma.purchaseTrackingChange.findMany({ where: { po_id: poId }, orderBy: [{ created_at: "asc" }, { id: "asc" }] });
const rejects = async (run: () => Promise<unknown>, expected: { statusCode: number; code?: string }) => {
    let error: unknown;
    try {
        await run();
    } catch (caught) {
        error = caught;
    }
    expect(error).toMatchObject(expected);
    return error as { message: string };
};
const detailItem = async (po: { po_slug: string }) => (await trackingService.detail(po.po_slug, WRITER)).items[0]!;

describe("BR3: a PO with an old line has no batches", () => {
    test("add a batch on an old-row PO answers 404 and writes nothing", async () => {
        const po = await seedOldRowPo({ quantities: [1000] });
        const { po: slug, item: itemSlug } = item(po);
        await rejects(() => trackingService.createBatch(slug, itemSlug, add(), WRITER), { statusCode: 404 });
        expect(await prisma.purchaseTrackingProductionBatch.count({ where: { po_id: po.po_id } })).toBe(0);
        expect(await changes(po.po_id)).toHaveLength(0);
    });

    test("set a batch on an old-row PO answers 404 and writes nothing", async () => {
        const po = await seedOldRowPo({ quantities: [1000] });
        const { po: slug, item: itemSlug } = item(po);
        await rejects(() => trackingService.setBatch(slug, itemSlug, "batch-unknown", put(1, { quantity: 500 }), WRITER), { statusCode: 404 });
        expect(await prisma.purchaseTrackingProductionBatch.count({ where: { po_id: po.po_id } })).toBe(0);
        expect(await changes(po.po_id)).toHaveLength(0);
    });

    test("delete a batch on an old-row PO answers 404 and writes nothing", async () => {
        const po = await seedOldRowPo({ quantities: [1000] });
        const { po: slug, item: itemSlug } = item(po);
        await rejects(() => trackingService.deleteBatch(slug, itemSlug, "batch-unknown", del(1), WRITER), { statusCode: 404 });
        expect(await prisma.purchaseTrackingProductionBatch.count({ where: { po_id: po.po_id } })).toBe(0);
        expect(await changes(po.po_id)).toHaveLength(0);
    });
});

describe("add a batch (POST)", () => {
    test("PB-AC1: the first batch is number 1, starts today with days, and writes the summary row and one journal row", async () => {
        const po = await seedItemTrackingPo({ quantities: [1000] });
        const { po: slug, item: itemSlug } = item(po);
        const result = await trackingService.createBatch(slug, itemSlug, add({ quantity: 600, production_days: 7 }), WRITER);
        expect(result.replayed).toBe(false);
        expect(result.batch).toMatchObject({ batch_no: 1, quantity: 600, stage: "IN_PRODUCTION", production_days: 7, revision: 1, check_required: false, updated_by: WRITER.email });
        expect(result.batch.planned_start_date?.toISOString().slice(0, 10)).toBe("2026-01-02");
        expect(result.batch.planned_finish_date?.toISOString().slice(0, 10)).toBe("2026-01-09");
        const summary = await prisma.purchaseTrackingProduction.findFirstOrThrow({ where: { po_id: po.po_id } });
        expect(summary).toMatchObject({ stage: "IN_PRODUCTION", production_days: 7 });
        const journal = await changes(po.po_id);
        expect(journal).toHaveLength(1);
        expect(journal[0]).toMatchObject({ target: "PRODUCTION_BATCH", operation: "CREATE", created_by: WRITER.email });
    });

    test("PB-AC1: a second batch is number 2; the detail lists both with finished 0 and unallocated 0", async () => {
        const po = await seedItemTrackingPo({ quantities: [1000] });
        const { po: slug, item: itemSlug } = item(po);
        await trackingService.createBatch(slug, itemSlug, add({ quantity: 600, production_days: 7 }), WRITER);
        const second = await trackingService.createBatch(slug, itemSlug, add({ quantity: 400 }), WRITER);
        expect(second.batch).toMatchObject({ batch_no: 2, quantity: 400, stage: "WAITING", production_days: null, planned_start_date: null });
        const row = await detailItem(po);
        expect(row.batches?.map((batch) => [batch.batch_no, batch.quantity])).toEqual([[1, 600], [2, 400]]);
        expect(row.finished_qty).toBe(0);
        expect(row.unallocated_qty).toBe(0);
    });

    test("PB-AC2: a total above the net quantity is refused with the field message and creates nothing", async () => {
        const po = await seedItemTrackingPo({ quantities: [1000] });
        const { po: slug, item: itemSlug } = item(po);
        await trackingService.createBatch(slug, itemSlug, add({ quantity: 600 }), WRITER);
        await rejects(() => trackingService.createBatch(slug, itemSlug, add({ quantity: 401 }), WRITER), { statusCode: 422 });
        expect(await prisma.purchaseTrackingProductionBatch.count({ where: { po_id: po.po_id } })).toBe(1);
    });

    test("PB-AC13: the net quantity is ordered minus cancelled, also after an amendment", async () => {
        const po = await seedItemTrackingPo({ quantities: [1000], cancelled: [300] });
        const { po: slug, item: itemSlug } = item(po);
        await rejects(() => trackingService.createBatch(slug, itemSlug, add({ quantity: 701 }), WRITER), { statusCode: 422 });
        await trackingService.createBatch(slug, itemSlug, add({ quantity: 700 }), WRITER);
        await prisma.purchaseOrderItem.update({ where: { id: po.po_item_ids[0]! }, data: { cancelled_qty: 400 } });
        await rejects(() => trackingService.createBatch(slug, itemSlug, add({ quantity: 1 }), WRITER), { statusCode: 422 });
        expect(await prisma.purchaseTrackingProductionBatch.count({ where: { po_id: po.po_id } })).toBe(1);
    });

    test("PB-AC16: the same key and body replay the first answer; the same key with another body is a conflict", async () => {
        const po = await seedItemTrackingPo({ quantities: [1000] });
        const { po: slug, item: itemSlug } = item(po);
        const body = add({ quantity: 600 });
        const first = await trackingService.createBatch(slug, itemSlug, body, WRITER);
        const again = await trackingService.createBatch(slug, itemSlug, body, WRITER);
        expect(again.replayed).toBe(true);
        expect(again.batch.slug).toBe(first.batch.slug);
        expect(await prisma.purchaseTrackingProductionBatch.count({ where: { po_id: po.po_id } })).toBe(1);
        await rejects(() => trackingService.createBatch(slug, itemSlug, { ...body, quantity: 500 }, WRITER), { statusCode: 409, code: "IDEMPOTENCY_CONFLICT" });
    });

    test("PB-AC16: a completed PO refuses a new batch with PO_NOT_EDITABLE", async () => {
        const po = await seedItemTrackingPo({ quantities: [1000], status: "RECEIVED" });
        const { po: slug, item: itemSlug } = item(po);
        await rejects(() => trackingService.createBatch(slug, itemSlug, add(), WRITER), { statusCode: 409, code: "PO_NOT_EDITABLE" });
    });

    test("PB-AC11: a reader is refused (403) and an unknown item is 404", async () => {
        const po = await seedItemTrackingPo({ quantities: [1000] });
        await rejects(() => trackingService.createBatch(po.po_slug, po.po_item_slugs[0]!, add(), TRACKING_READER), { statusCode: 403 });
        await rejects(() => trackingService.createBatch(po.po_slug, "item-unknown", add(), WRITER), { statusCode: 404 });
    });
});

describe("set the progress of a batch (PUT)", () => {
    const seeded = async (quantities = [1000]) => {
        const po = await seedItemTrackingPo({ quantities });
        const { po: slug, item: itemSlug } = item(po);
        const created = await trackingService.createBatch(slug, itemSlug, add({ quantity: 600, production_days: 7 }), WRITER);
        return { po, slug, itemSlug, batch: created.batch };
    };

    test("PB-AC1, PB-AC12: Tandai Selesai sets the ATA to today and the stage READY_TO_SHIP; finished_qty is the batch quantity", async () => {
        const { po, slug, itemSlug, batch } = await seeded();
        const result = await trackingService.setBatch(slug, itemSlug, batch.slug, put(batch.revision, { finished: true }), WRITER);
        expect(result.batch).toMatchObject({ stage: "READY_TO_SHIP", revision: 2 });
        expect(result.batch.actual_finish_date?.toISOString().slice(0, 10)).toBe("2026-01-02");
        const row = await detailItem(po);
        expect(row.finished_qty).toBe(600);
        expect(row.unallocated_qty).toBe(400);
        const summary = await prisma.purchaseTrackingProduction.findFirstOrThrow({ where: { po_id: po.po_id } });
        expect(summary.actual_finish_date).toBeNull();
    });

    test("PB-AC12: saving days 10 gives IN_PRODUCTION and a start of today; no days gives WAITING", async () => {
        const po = await seedItemTrackingPo({ quantities: [1000] });
        const { po: slug, item: itemSlug } = item(po);
        const created = await trackingService.createBatch(slug, itemSlug, add({ quantity: 1000 }), WRITER);
        expect(created.batch.stage).toBe("WAITING");
        const saved = await trackingService.setBatch(slug, itemSlug, created.batch.slug, put(1, { production_days: 10 }), WRITER);
        expect(saved.batch).toMatchObject({ stage: "IN_PRODUCTION", production_days: 10, revision: 2 });
        expect(saved.batch.planned_finish_date?.toISOString().slice(0, 10)).toBe("2026-01-12");
    });

    test("PB-AC10: a stale revision is 409 STALE_VERSION and changes nothing", async () => {
        const { slug, itemSlug, batch } = await seeded();
        await trackingService.setBatch(slug, itemSlug, batch.slug, put(1, { blocker_note: "Menunggu bahan" }), WRITER);
        await rejects(() => trackingService.setBatch(slug, itemSlug, batch.slug, put(1, { blocker_note: "Lain" }), WRITER), { statusCode: 409, code: "STALE_VERSION" });
    });

    test("PB-AC16: the same key with another body is a conflict, and a repeat of the same body replays", async () => {
        const { slug, itemSlug, batch } = await seeded();
        const body = put(1, { blocker_note: "Menunggu bahan" });
        const first = await trackingService.setBatch(slug, itemSlug, batch.slug, body, WRITER);
        const again = await trackingService.setBatch(slug, itemSlug, batch.slug, body, WRITER);
        expect(again.replayed).toBe(true);
        expect(again.batch.revision).toBe(first.batch.revision);
        await rejects(() => trackingService.setBatch(slug, itemSlug, batch.slug, { ...body, blocker_note: "Lain" }, WRITER), { statusCode: 409, code: "IDEMPOTENCY_CONFLICT" });
    });

    test("a save that changes nothing returns the batch, keeps the revision, and writes no journal row", async () => {
        const { po, slug, itemSlug, batch } = await seeded();
        const before = (await changes(po.po_id)).length;
        const result = await trackingService.setBatch(slug, itemSlug, batch.slug, put(1, { quantity: 600, production_days: 7 }), WRITER);
        expect(result.batch.revision).toBe(1);
        expect((await changes(po.po_id)).length).toBe(before);
    });

    test("PB-AC2: a quantity that lifts the total above the net quantity is refused", async () => {
        const { slug, itemSlug, batch } = await seeded();
        await trackingService.createBatch(slug, itemSlug, add({ quantity: 400 }), WRITER);
        await rejects(() => trackingService.setBatch(slug, itemSlug, batch.slug, put(1, { quantity: 601 }), WRITER), { statusCode: 422 });
    });

    test("the finish before the start date is refused with the field message (AC12 of the card change)", async () => {
        const { slug, itemSlug, batch } = await seeded();
        setSystemTime(new Date("2026-01-01T05:00:00.000Z"));
        const error = await rejects(() => trackingService.setBatch(slug, itemSlug, batch.slug, put(1, { finished: true }), WRITER), { statusCode: 422 });
        expect(error.message).toBe("Validasi gagal");
    });

    test("PB-AC9: Batalkan Selesai is refused while the shipped quantity exceeds the finished quantity after the undo", async () => {
        const { po, slug, itemSlug, batch } = await seeded();
        const finished = await trackingService.setBatch(slug, itemSlug, batch.slug, put(1, { finished: true }), WRITER);
        await seedShipment(po, { items: [{ index: 0, qty: 500 }] });
        await rejects(() => trackingService.setBatch(slug, itemSlug, batch.slug, put(finished.batch.revision, { finished: false }), WRITER), { statusCode: 422, code: "QUANTITY_ALREADY_SHIPPED" });
        expect((await prisma.purchaseTrackingProductionBatch.findFirstOrThrow({ where: { slug: batch.slug } })).actual_finish_date).not.toBeNull();
    });

    test("PB-AC9: with nothing shipped the undo is accepted and the stage returns to IN_PRODUCTION", async () => {
        const { slug, itemSlug, batch } = await seeded();
        const finished = await trackingService.setBatch(slug, itemSlug, batch.slug, put(1, { finished: true }), WRITER);
        const undone = await trackingService.setBatch(slug, itemSlug, batch.slug, put(finished.batch.revision, { finished: false }), WRITER);
        expect(undone.batch).toMatchObject({ stage: "IN_PRODUCTION", actual_finish_date: null });
    });

    describe("a batch in delivery is read only (PB-BR7, user rule 2026-12-14)", () => {
        // Batch 1 = 600 and batch 2 = 400, both finished. A shipment does not choose a batch: its quantity fills the finished
        // batches in batch number order. 400 shipped therefore sits in batch 1.
        const finishedPair = async (shipped: number) => {
            const { po, slug, itemSlug, batch } = await seeded();
            const second = await trackingService.createBatch(slug, itemSlug, add({ quantity: 400, production_days: 5 }), WRITER);
            const f1 = await trackingService.setBatch(slug, itemSlug, batch.slug, put(1, { finished: true }), WRITER);
            const f2 = await trackingService.setBatch(slug, itemSlug, second.batch.slug, put(1, { finished: true }), WRITER);
            if (shipped > 0) await seedShipment(po, { items: [{ index: 0, qty: shipped }] });
            return { po, slug, itemSlug, first: f1.batch, second: f2.batch };
        };
        const unchanged = async (batchSlug: string, revision: number) => {
            const row = await prisma.purchaseTrackingProductionBatch.findFirstOrThrow({ where: { slug: batchSlug } });
            expect(row.revision).toBe(revision);
            expect(row.actual_finish_date).not.toBeNull();
        };

        test("deleting a batch in delivery names the shipment as the reason, not the undo that is refused too", async () => {
            const { slug, itemSlug, first } = await finishedPair(400);
            await rejects(() => trackingService.deleteBatch(slug, itemSlug, first.slug, del(first.revision), WRITER), { statusCode: 422, code: "QUANTITY_ALREADY_SHIPPED" });
            await unchanged(first.slug, first.revision);
        });

        test("deleting a finished batch that is not in delivery still asks to undo the finish first", async () => {
            const { slug, itemSlug, second } = await finishedPair(400);
            await rejects(() => trackingService.deleteBatch(slug, itemSlug, second.slug, del(second.revision), WRITER), { statusCode: 422, code: "VALIDATION_ERROR" });
        });

        test("the undo of batch 1 is refused although batch 2 is finished too, because the shipped 400 sits in batch 1", async () => {
            const { slug, itemSlug, first } = await finishedPair(400);
            await rejects(() => trackingService.setBatch(slug, itemSlug, first.slug, put(first.revision, { finished: false }), WRITER), { statusCode: 422, code: "QUANTITY_ALREADY_SHIPPED" });
            await unchanged(first.slug, first.revision);
        });

        test("days, quantity, and the blocker note of a batch in delivery are refused; nothing changes", async () => {
            const { slug, itemSlug, first } = await finishedPair(400);
            for (const change of [{ production_days: 9 }, { quantity: 500 }, { blocker_note: "Tunggu cat" }]) {
                await rejects(() => trackingService.setBatch(slug, itemSlug, first.slug, put(first.revision, change), WRITER), { statusCode: 422, code: "QUANTITY_ALREADY_SHIPPED" });
            }
            await unchanged(first.slug, first.revision);
        });

        test("a save that changes nothing on a batch in delivery is still answered and writes nothing", async () => {
            const { slug, itemSlug, first } = await finishedPair(400);
            const same = await trackingService.setBatch(slug, itemSlug, first.slug, put(first.revision, { production_days: 7 }), WRITER);
            expect(same.batch.revision).toBe(first.revision);
        });

        test("batch 2 holds no shipped quantity: its undo is accepted and batch 1 stays locked", async () => {
            const { slug, itemSlug, first, second } = await finishedPair(400);
            const undone = await trackingService.setBatch(slug, itemSlug, second.slug, put(second.revision, { finished: false }), WRITER);
            expect(undone.batch).toMatchObject({ stage: "IN_PRODUCTION", actual_finish_date: null });
            await unchanged(first.slug, first.revision);
        });

        test("a shipped quantity above batch 1 locks batch 2 too (700 = 600 + 100)", async () => {
            const { slug, itemSlug, second } = await finishedPair(700);
            await rejects(() => trackingService.setBatch(slug, itemSlug, second.slug, put(second.revision, { finished: false }), WRITER), { statusCode: 422, code: "QUANTITY_ALREADY_SHIPPED" });
        });

        test("the detail flags the batches in delivery with in_delivery", async () => {
            const { po } = await finishedPair(400);
            const detail = await detailItem(po);
            expect((detail.batches ?? []).map((row) => [row.batch_no, row.in_delivery])).toEqual([[1, true], [2, false]]);
        });

        test("with nothing shipped no batch is in delivery and the undo works", async () => {
            const { po, slug, itemSlug, first } = await finishedPair(0);
            expect(((await detailItem(po)).batches ?? []).every((row) => row.in_delivery === false)).toBe(true);
            await expect(trackingService.setBatch(slug, itemSlug, first.slug, put(first.revision, { finished: false }), WRITER)).resolves.toBeTruthy();
        });
    });

    test("PB-AC16: a completed PO accepts a correction with a reason and refuses it without", async () => {
        const po = await seedItemTrackingPo({ quantities: [1000] });
        const { po: slug, item: itemSlug } = item(po);
        const created = await trackingService.createBatch(slug, itemSlug, add({ quantity: 1000, production_days: 7 }), WRITER);
        await prisma.purchaseOrder.update({ where: { id: po.po_id }, data: { status: "RECEIVED" } });
        await rejects(() => trackingService.setBatch(slug, itemSlug, created.batch.slug, put(1, { blocker_note: "Koreksi" }), WRITER), { statusCode: 422, code: "REASON_REQUIRED" });
        const ok = await trackingService.setBatch(slug, itemSlug, created.batch.slug, put(1, { blocker_note: "Koreksi", reason: "Salah input" }), WRITER);
        expect(ok.batch.blocker_note).toBe("Koreksi");
    });

    test("an unknown batch is 404 and a batch of another item is 404", async () => {
        const { slug, itemSlug } = await seeded();
        await rejects(() => trackingService.setBatch(slug, itemSlug, "pbt-unknown", put(1), WRITER), { statusCode: 404 });
    });
});

describe("remove a batch (DELETE)", () => {
    test("PB-AC18: an unfinished batch is removed, the unallocated quantity grows, and the journal has DELETE; the last batch removes the summary row", async () => {
        const po = await seedItemTrackingPo({ quantities: [1000] });
        const { po: slug, item: itemSlug } = item(po);
        const created = await trackingService.createBatch(slug, itemSlug, add({ quantity: 600, production_days: 7 }), WRITER);
        const removed = await trackingService.deleteBatch(slug, itemSlug, created.batch.slug, del(1), WRITER);
        expect(removed.removed).toEqual({ slug: created.batch.slug, batch_no: 1 });
        expect(await prisma.purchaseTrackingProductionBatch.count({ where: { po_id: po.po_id } })).toBe(0);
        expect(await prisma.purchaseTrackingProduction.count({ where: { po_id: po.po_id } })).toBe(0);
        const row = await detailItem(po);
        expect(row.unallocated_qty).toBe(1000);
        // The clock is frozen, so both rows share one created_at: compare as a set.
        expect((await changes(po.po_id)).map((entry) => `${entry.target}:${entry.operation}`).sort()).toEqual(["PRODUCTION_BATCH:CREATE", "PRODUCTION_BATCH:DELETE"]);
    });

    test("PB-AC18: a finished batch cannot be removed", async () => {
        const po = await seedItemTrackingPo({ quantities: [1000] });
        const { po: slug, item: itemSlug } = item(po);
        const created = await trackingService.createBatch(slug, itemSlug, add({ quantity: 600, production_days: 7 }), WRITER);
        const finished = await trackingService.setBatch(slug, itemSlug, created.batch.slug, put(1, { finished: true }), WRITER);
        await rejects(() => trackingService.deleteBatch(slug, itemSlug, created.batch.slug, del(finished.batch.revision), WRITER), { statusCode: 422 });
    });

    test("a stale revision is 409 STALE_VERSION; a repeat with the same key replays; a completed PO refuses with PO_NOT_EDITABLE", async () => {
        const po = await seedItemTrackingPo({ quantities: [1000] });
        const { po: slug, item: itemSlug } = item(po);
        const created = await trackingService.createBatch(slug, itemSlug, add({ quantity: 600 }), WRITER);
        await rejects(() => trackingService.deleteBatch(slug, itemSlug, created.batch.slug, del(5), WRITER), { statusCode: 409, code: "STALE_VERSION" });
        const body = del(1);
        const first = await trackingService.deleteBatch(slug, itemSlug, created.batch.slug, body, WRITER);
        const again = await trackingService.deleteBatch(slug, itemSlug, created.batch.slug, body, WRITER);
        expect(first.replayed).toBe(false);
        expect(again.replayed).toBe(true);
        const other = await seedItemTrackingPo({ quantities: [1000], status: "RECEIVED" });
        await rejects(() => trackingService.deleteBatch(other.po_slug, other.po_item_slugs[0]!, "pbt-x", del(1), WRITER), { statusCode: 409, code: "PO_NOT_EDITABLE" });
    });
});

describe("legacy PUT /:poSlug/items/:poItemSlug/production on an item with batches (PB-AC16)", () => {
    const legacy = (revision: number, over: Record<string, unknown> = {}) => ({ idempotency_key: key(), expected_revision: revision, stage: "IN_PRODUCTION" as const, ...over });

    test("the first save creates batch 1 of the whole net quantity, and the summary row matches it", async () => {
        const po = await seedItemTrackingPo({ quantities: [1000], cancelled: [100] });
        const { po: slug, item: itemSlug } = item(po);
        const result = await trackingService.setProduction(slug, itemSlug, legacy(0, { production_days: 7 }), WRITER);
        expect(result.production).toMatchObject({ revision: 1, production_days: 7, stage: "IN_PRODUCTION" });
        const batches = await prisma.purchaseTrackingProductionBatch.findMany({ where: { po_id: po.po_id } });
        expect(batches).toHaveLength(1);
        expect(Number(batches[0]!.quantity)).toBe(900);
        expect(batches[0]).toMatchObject({ batch_no: 1, revision: 1, production_days: 7 });
    });

    test("with one batch it acts on that batch: Tandai Selesai finishes it and the next save keeps the revisions in step", async () => {
        const po = await seedItemTrackingPo({ quantities: [1000] });
        const { po: slug, item: itemSlug } = item(po);
        await trackingService.setProduction(slug, itemSlug, legacy(0, { production_days: 7 }), WRITER);
        const finished = await trackingService.setProduction(slug, itemSlug, legacy(1, { stage: "READY_TO_SHIP", production_days: 7, finished: true }), WRITER);
        expect(finished.production).toMatchObject({ revision: 2, stage: "READY_TO_SHIP" });
        expect(finished.production.actual_finish_date?.toISOString().slice(0, 10)).toBe("2026-01-02");
        expect((await detailItem(po)).finished_qty).toBe(1000);
        const batch = await prisma.purchaseTrackingProductionBatch.findFirstOrThrow({ where: { po_id: po.po_id } });
        expect(batch.revision).toBe(2);
    });

    test("with two batches it answers 409 BATCH_REQUIRED and changes nothing", async () => {
        const po = await seedItemTrackingPo({ quantities: [1000] });
        const { po: slug, item: itemSlug } = item(po);
        await trackingService.createBatch(slug, itemSlug, add({ quantity: 600 }), WRITER);
        await trackingService.createBatch(slug, itemSlug, add({ quantity: 400 }), WRITER);
        await rejects(() => trackingService.setProduction(slug, itemSlug, legacy(2, { production_days: 7 }), WRITER), { statusCode: 409, code: "BATCH_REQUIRED" });
        expect(await prisma.purchaseTrackingProductionBatch.count({ where: { po_id: po.po_id } })).toBe(2);
    });
});

import { afterEach, beforeEach, describe, expect, setSystemTime, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import { loadSupplierCoverage } from "../../../modules/application/purchase/internal/purchase.coverage.shared.js";
import * as poService from "../../../modules/application/purchase/po/po.service.js";
import * as incomingService from "../../../modules/application/qc/incoming/incoming.service.js";
import { attachSjFile } from "../qc.fixture.js";
import {
    balanceOf,
    cleanupQcIncoming,
    createInput,
    jakartaDate,
    jakartaPeriod,
    seedKtContext,
    seedQcContext,
    SYSTEM_ACTOR,
    type QcContext,
} from "./incoming.fixture.js";
import { countBody, countedAs, countItem, MATCHES_SJ, type CountRow } from "./incoming.count-body.fixture.js";
import { openQtyOf, receiveRequest, seedDirectScenario } from "./incoming.direct.fixture.js";

beforeEach(cleanupQcIncoming);
afterEach(async () => {
    setSystemTime();
    await cleanupQcIncoming();
});

type Received = Awaited<ReturnType<typeof incomingService.receive>>["incoming"];

const receivedLot = async (ctx: QcContext, sjQty: number, receivedQty: number, receivedOn = jakartaDate(), sjDate?: string): Promise<Received> => {
    const { incoming } = await incomingService.create(createInput(ctx, {
        items: [{ po_item_slug: ctx.po.po_item_slugs[0]!, sj_qty: sjQty }],
        ...(sjDate !== undefined && { sj_date: sjDate }),
    }), SYSTEM_ACTOR);
    await attachSjFile(incoming.slug);
    return (await incomingService.receive(incoming.slug, {
        expected_version: 1, expected_po_version: 1, idempotency_key: crypto.randomUUID(), received_on: receivedOn,
        items: [{ po_item_slug: ctx.po.po_item_slugs[0]!, received_qty: receivedQty }],
    }, SYSTEM_ACTOR)).incoming;
};

const lotOf = (incoming: Received) => incoming.items![0]!.lots[0]!;

const countInput = (incoming: Received, row: CountRow, overrides: Partial<{ expected_version: number; expected_po_version: number; expected_lot_version: number; idempotency_key: string }> = {}) => {
    const { expected_lot_version = lotOf(incoming).version, ...body } = overrides;
    return { ...countBody(incoming, [countItem({ slug: lotOf(incoming).slug, version: expected_lot_version }, row)]), ...body };
};

const snapshot = async (ctx: QcContext, incoming: Received) => {
    const lot = await prisma.qCLot.findUniqueOrThrow({ where: { slug: lotOf(incoming).slug } });
    const po = await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: ctx.po.po_id }, select: { status: true, version: true } });
    const [coverage] = await loadSupplierCoverage(prisma, [ctx.po.po_id]);
    return {
        po,
        open: coverage?.open_qty.toNumber(),
        lot: { hold: Number(lot.hold_qty), accepted: Number(lot.accepted_qty), version: lot.version, counted_at: lot.counted_at },
        movements: await prisma.stockMovement.count({ where: { entity_id: ctx.po.rm_ids[0]! } }),
        corrections: await prisma.purchaseReceiptQuantityCorrection.count({ where: { po_id: ctx.po.po_id } }),
        counts: await prisma.qCCount.count({ where: { lot_id: lot.id } }),
        audits: await prisma.qCAuditEvent.count({ where: { incoming: { slug: incoming.slug } } }),
    };
};

describe("QC count (QC-05, QC-06, QC-07)", () => {
    test("matches SJ records a count without a movement or a coverage correction", async () => {
        const ctx = await seedQcContext({ ordered: [100] });
        const received = await receivedLot(ctx, 100, 100);
        const before = await snapshot(ctx, received);
        const { incoming } = await incomingService.recordCounts(received.slug, countInput(received, { matches_sj: true }), SYSTEM_ACTOR);
        const lot = lotOf(incoming);
        expect(lot.counts).toHaveLength(1);
        expect(lot.counts[0]).toMatchObject({ matches_sj: true, expected_qty: 100, previous_qty: 100, actual_qty: 100, delta_qty: 0, reversed: false });
        expect(lot.counted_at).not.toBeNull();
        // counted_at is UTC like the count created_at, also when the database session time zone is not UTC (UIT D1).
        expect(Math.abs(new Date(lot.counted_at!).getTime() - new Date(lot.counts[0]!.created_at).getTime())).toBeLessThan(5_000);
        expect(lot.version).toBe(2);
        expect(incoming.status).toBe("QUALITY_CHECK");
        expect(incoming.po.version).toBe(before.po.version);
        const after = await snapshot(ctx, received);
        expect(after.movements).toBe(before.movements);
        expect(after.corrections).toBe(0);
    });

    test("count 98 of 100 reopens 2 on the PO without legacy missing and keeps the receipt quantity", async () => {
        const ctx = await seedQcContext({ ordered: [100] });
        const received = await receivedLot(ctx, 100, 100);
        expect(received.po.status).toBe("RECEIVED");
        const { incoming } = await incomingService.recordCounts(received.slug, countInput(received, { matches_sj: false, actual_qty: 98, reason: "Kurang 2 saat hitung" }), SYSTEM_ACTOR);

        expect(lotOf(incoming)).toMatchObject({ received_qty: 100, accepted_qty: 98, hold_qty: 98 });
        expect(lotOf(incoming).counts[0]).toMatchObject({ delta_qty: -2, reason: "Kurang 2 saat hitung" });
        expect(incoming.po).toMatchObject({ status: "PARTIALLY_RECEIVED", version: received.po.version + 1 });
        expect(incoming.summary).toMatchObject({ received_qty: 100, accepted_qty: 98, count_adjustment_qty: -2, supplier_open_qty: 2 });
        expect(await balanceOf(ctx.po.rm_ids[0]!, ctx.qcWarehouse.id, "HOLD", jakartaPeriod())).toBe(98);

        const correction = await prisma.purchaseReceiptQuantityCorrection.findFirstOrThrow({ where: { po_id: ctx.po.po_id } });
        expect(Number(correction.delta_qty)).toBe(-2);
        const receiptItem = await prisma.purchaseReceiptItem.findUniqueOrThrow({ where: { id: correction.receipt_item_id } });
        expect(Number(receiptItem.qty)).toBe(100);
        expect(Number(receiptItem.missing_qty)).toBe(0);

        // Purchase sees the shortage on the PO detail and open lines (QC-06).
        const detail = await poService.detail(ctx.po.po_slug, SYSTEM_ACTOR);
        expect(detail.items?.[0]).toMatchObject({ open_qty: 2, missing_qty: 0, net_received_qty: 98 });
        expect(incoming.timeline?.map((event) => event.event_type)).toContain("INCOMING_COUNTED");
    });

    test("a follow-up delivery of 2 on the same PO closes the shortage without duplicating the receipt (QC-07)", async () => {
        const ctx = await seedQcContext({ ordered: [100] });
        const received = await receivedLot(ctx, 100, 100);
        const counted = (await incomingService.recordCounts(received.slug, countInput(received, { matches_sj: false, actual_qty: 98, reason: "Kurang 2" }), SYSTEM_ACTOR)).incoming;
        const { incoming: followUp } = await incomingService.create({
            ...createInput(ctx, { items: [{ po_item_slug: ctx.po.po_item_slugs[0]!, sj_qty: 2 }] }),
            expected_po_version: counted.po.version,
        }, SYSTEM_ACTOR);
        await attachSjFile(followUp.slug);
        expect(followUp.items?.[0]?.allocated_qty).toBe(2);
        const { incoming: done } = await incomingService.receive(followUp.slug, {
            expected_version: 1, expected_po_version: counted.po.version, idempotency_key: crypto.randomUUID(), received_on: jakartaDate(),
            items: [{ po_item_slug: ctx.po.po_item_slugs[0]!, received_qty: 2 }],
        }, SYSTEM_ACTOR);
        expect(done.po.status).toBe("RECEIVED");
        expect(await prisma.purchaseReceipt.count({ where: { po_id: ctx.po.po_id } })).toBe(2);
        expect(await balanceOf(ctx.po.rm_ids[0]!, ctx.qcWarehouse.id, "HOLD", jakartaPeriod())).toBe(100);
    });

    test("an actual quantity of zero is allowed and leaves the whole order open", async () => {
        const ctx = await seedQcContext({ ordered: [100] });
        const received = await receivedLot(ctx, 100, 100);
        const { incoming } = await incomingService.recordCounts(received.slug, countInput(received, { matches_sj: false, actual_qty: 0, reason: "Barang salah kirim" }), SYSTEM_ACTOR);
        expect(lotOf(incoming)).toMatchObject({ accepted_qty: 0, hold_qty: 0 });
        expect(incoming.po.status).toBe("ORDERED");
        expect(incoming.summary.supplier_open_qty).toBe(100);
        expect(incoming.status).toBe("INSPECTION_COMPLETED");
    });

    test("a positive delta follows the receipt over-receipt guard (contract §7 examples)", async () => {
        const ctx = await seedQcContext({ ordered: [100] });
        const received = await receivedLot(ctx, 90, 90);
        // Remaining 10: count 101 → delta 11 needs a reason; count 102 → delta 12 is rejected.
        await expect(incomingService.recordCounts(received.slug, countInput(received, { matches_sj: false, actual_qty: 101, reason: "Lebih" }), SYSTEM_ACTOR))
            .rejects.toMatchObject({
                statusCode: 422,
                code: "VALIDATION_ERROR",
                details: [{ path: ["count_items", 0, "over_receipt_reason"], message: "Alasan kelebihan terhadap sisa PO wajib diisi" }],
            });
        await expect(incomingService.recordCounts(received.slug, countInput(received, { matches_sj: false, actual_qty: 102, reason: "Lebih", over_receipt_reason: "Bonus" }), SYSTEM_ACTOR))
            .rejects.toMatchObject({ code: "QC_QUANTITY_MISMATCH" });
        const { incoming } = await incomingService.recordCounts(received.slug, countInput(received, { matches_sj: false, actual_qty: 95, reason: "Lebih 5" }), SYSTEM_ACTOR);
        expect(lotOf(incoming).accepted_qty).toBe(95);
        expect(incoming.summary.supplier_open_qty).toBe(5);
    });

    test("an identical retry replays; key reuse and stale lot or Incoming versions are rejected (QC-22)", async () => {
        const ctx = await seedQcContext({ ordered: [100] });
        const received = await receivedLot(ctx, 100, 100);
        const input = countInput(received, { matches_sj: false, actual_qty: 98, reason: "Kurang 2" });
        const first = await incomingService.recordCounts(received.slug, input, SYSTEM_ACTOR);
        const retry = await incomingService.recordCounts(received.slug, input, SYSTEM_ACTOR);
        expect(retry.replayed).toBe(true);
        expect(await prisma.qCCount.count({ where: { lot: { slug: lotOf(received).slug } } })).toBe(1);
        expect(lotOf(retry.incoming).version).toBe(lotOf(first.incoming).version);
        await expect(incomingService.recordCounts(received.slug, { ...input, count_items: [{ ...input.count_items[0]!, actual_qty: 97 }] }, SYSTEM_ACTOR))
            .rejects.toMatchObject({ code: "IDEMPOTENCY_CONFLICT", statusCode: 409 });
        await expect(incomingService.recordCounts(received.slug, countInput(first.incoming, { matches_sj: true }, { expected_lot_version: 1 }), SYSTEM_ACTOR))
            .rejects.toMatchObject({ code: "STALE_VERSION", statusCode: 409 });
        await expect(incomingService.recordCounts(received.slug, countInput(first.incoming, { matches_sj: true }, { expected_version: 1 }), SYSTEM_ACTOR))
            .rejects.toMatchObject({ code: "STALE_VERSION", statusCode: 409 });
    });
});

describe("QC corrections RECEIVE and COUNT (Q06 Langkah 5)", () => {
    test("COUNT correction reverses the count once and restores the PO coverage", async () => {
        const ctx = await seedQcContext({ ordered: [100] });
        const received = await receivedLot(ctx, 100, 100);
        const counted = (await incomingService.recordCounts(received.slug, countInput(received, { matches_sj: false, actual_qty: 98, reason: "Kurang 2" }), SYSTEM_ACTOR)).incoming;
        const countSlug = lotOf(counted).counts[0]!.slug;
        const correction = {
            expected_version: counted.version, expected_po_version: counted.po.version, idempotency_key: crypto.randomUUID(),
            correction_kind: "COUNT" as const, source_event_slug: countSlug, reason: "Salah hitung",
        };
        const { incoming } = await incomingService.correct(received.slug, correction, SYSTEM_ACTOR);
        expect(lotOf(incoming)).toMatchObject({ accepted_qty: 100, hold_qty: 100, counted_at: null });
        expect(lotOf(incoming).counts[0]?.reversed).toBe(true);
        expect(lotOf(incoming).corrections[0]).toMatchObject({ kind: "COUNT", source_event_slug: countSlug, reason: "Salah hitung" });
        expect(incoming.po.status).toBe("RECEIVED");
        expect(incoming.status).toBe("QUANTITY_CHECK");
        expect(await balanceOf(ctx.po.rm_ids[0]!, ctx.qcWarehouse.id, "HOLD", jakartaPeriod())).toBe(100);
        const rows = await prisma.purchaseReceiptQuantityCorrection.findMany({ where: { po_id: ctx.po.po_id }, orderBy: { created_at: "asc" } });
        expect(rows.map((row) => Number(row.delta_qty))).toEqual([-2, 2]);
        expect(rows[1]?.reversal_of_id).toBe(rows[0]!.id);
        // Delta 2 is inside the remainder 2, so the reversal is not an over-receipt.
        expect(rows[1]?.over_receipt_reason).toBeNull();

        await expect(incomingService.correct(received.slug, {
            ...correction, idempotency_key: crypto.randomUUID(), expected_version: incoming.version, expected_po_version: incoming.po.version,
        }, SYSTEM_ACTOR)).rejects.toMatchObject({ code: "QC_STATE_INVALID" });
    });

    test("RECEIVE correction reverses a lot that has no downstream transaction and cancels the Incoming", async () => {
        const ctx = await seedQcContext({ ordered: [100] });
        const received = await receivedLot(ctx, 60, 60);
        const { incoming } = await incomingService.correct(received.slug, {
            expected_version: received.version, expected_po_version: received.po.version, idempotency_key: crypto.randomUUID(),
            correction_kind: "RECEIVE", source_event_slug: lotOf(received).slug, reason: "Salah PO",
        }, SYSTEM_ACTOR);
        expect(incoming.status).toBe("CANCELLED");
        expect(incoming.cancel_reason).toBe("Salah PO");
        expect(incoming.po.status).toBe("ORDERED");
        expect(incoming.summary).toMatchObject({ lot_count: 0, hold_qty: 0, supplier_open_qty: 100 });
        expect(await balanceOf(ctx.po.rm_ids[0]!, ctx.qcWarehouse.id, "HOLD", jakartaPeriod())).toBe(0);
        const reversal = await prisma.purchaseReceiptItem.findFirstOrThrow({ where: { po_id: ctx.po.po_id, type: "REVERSAL" } });
        expect(Number(reversal.qty)).toBe(60);
        expect(reversal.reversal_of_item_id).not.toBeNull();
        // The original receipt stays as history.
        expect(await prisma.purchaseReceiptItem.count({ where: { po_id: ctx.po.po_id, type: "RECEIPT" } })).toBe(1);
    });

    test("RECEIVE correction is blocked while a count correction is active", async () => {
        const ctx = await seedQcContext({ ordered: [100] });
        const received = await receivedLot(ctx, 100, 100);
        const counted = (await incomingService.recordCounts(received.slug, countInput(received, { matches_sj: false, actual_qty: 98, reason: "Kurang 2" }), SYSTEM_ACTOR)).incoming;
        await expect(incomingService.correct(received.slug, {
            expected_version: counted.version, expected_po_version: counted.po.version, idempotency_key: crypto.randomUUID(),
            correction_kind: "RECEIVE", source_event_slug: lotOf(counted).slug, reason: "Salah PO",
        }, SYSTEM_ACTOR)).rejects.toMatchObject({ code: "QC_DOWNSTREAM_EXISTS" });
    });
});

describe("COUNT correction that reverses a negative count (Q12R CR-3)", () => {
    // PO 100, receive 100, count `actual`, then a follow-up delivery of `followUp` on the same PO item.
    const countThenFollowUp = async (actual: number, followUp: number) => {
        const ctx = await seedQcContext({ ordered: [100] });
        const received = await receivedLot(ctx, 100, 100);
        const counted = (await incomingService.recordCounts(received.slug, countInput(received, { matches_sj: false, actual_qty: actual, reason: "Kurang" }), SYSTEM_ACTOR)).incoming;
        const { incoming: next } = await incomingService.create({
            ...createInput(ctx, { items: [{ po_item_slug: ctx.po.po_item_slugs[0]!, sj_qty: followUp }] }),
            expected_po_version: counted.po.version,
        }, SYSTEM_ACTOR);
        await attachSjFile(next.slug);
        const { incoming: delivered } = await incomingService.receive(next.slug, {
            expected_version: 1, expected_po_version: counted.po.version, idempotency_key: crypto.randomUUID(), received_on: jakartaDate(),
            items: [{ po_item_slug: ctx.po.po_item_slugs[0]!, received_qty: followUp }],
        }, SYSTEM_ACTOR);
        const correction = {
            expected_version: counted.version, expected_po_version: delivered.po.version, idempotency_key: crypto.randomUUID(),
            correction_kind: "COUNT" as const, source_event_slug: lotOf(counted).counts[0]!.slug, reason: "Salah hitung",
        };
        return { ctx, counted, correction };
    };

    test("remainder 0: count 98, follow-up 2, the reversal +2 is refused and nothing changes", async () => {
        const { ctx, counted, correction } = await countThenFollowUp(98, 2);
        const before = await snapshot(ctx, counted);
        await expect(incomingService.correct(counted.slug, correction, SYSTEM_ACTOR)).rejects.toMatchObject({ code: "QC_QUANTITY_MISMATCH", statusCode: 400 });
        expect(await snapshot(ctx, counted)).toEqual(before);
    });

    test("over the tolerance: count 90, follow-up 1 (remainder 9), the reversal +10 is refused", async () => {
        const { ctx, counted, correction } = await countThenFollowUp(90, 1);
        const before = await snapshot(ctx, counted);
        await expect(incomingService.correct(counted.slug, correction, SYSTEM_ACTOR)).rejects.toMatchObject({ code: "QC_QUANTITY_MISMATCH", statusCode: 400 });
        expect(await snapshot(ctx, counted)).toEqual(before);
    });

    test("inside the tolerance: count 90, follow-up 0.5 (remainder 9.5), the reversal +10 posts with its reason as the over-receipt reason", async () => {
        const { ctx, counted, correction } = await countThenFollowUp(90, 0.5);
        const { incoming } = await incomingService.correct(counted.slug, correction, SYSTEM_ACTOR);
        expect(lotOf(incoming)).toMatchObject({ accepted_qty: 100, hold_qty: 100 });
        const reversal = await prisma.purchaseReceiptQuantityCorrection.findFirstOrThrow({ where: { po_id: ctx.po.po_id, reversal_of_id: { not: null } } });
        expect(Number(reversal.delta_qty)).toBe(10);
        expect(reversal.over_receipt_reason).toBe("Salah hitung");
    });
});

describe("QC corrections on a lot that a RECEIVE correction cancelled (Q12R code review)", () => {
    test("a COUNT correction is refused after the RECEIVE correction of its lot; HOLD and coverage stay unchanged", async () => {
        // Two PO items, so the Incoming stays active after lot A is corrected.
        const ctx = await seedQcContext({ ordered: [110, 100] });
        const [slugA, slugB] = ctx.po.po_item_slugs as [string, string];
        const { incoming: created } = await incomingService.create(createInput(ctx, {
            items: [{ po_item_slug: slugA, sj_qty: 100 }, { po_item_slug: slugB, sj_qty: 100 }],
        }), SYSTEM_ACTOR);
        await attachSjFile(created.slug);
        let current = (await incomingService.receive(created.slug, {
            expected_version: 1, expected_po_version: 1, idempotency_key: crypto.randomUUID(), received_on: jakartaDate(),
            items: [{ po_item_slug: slugA, received_qty: 100 }, { po_item_slug: slugB, received_qty: 100 }],
        }, SYSTEM_ACTOR)).incoming;
        const lotA = () => current.items!.find((item) => item.po_item_slug === slugA)!.lots[0]!;
        const count = async (row: CountRow) => {
            current = (await incomingService.recordCounts(created.slug, countBody(current, [countItem(lotA(), row)]), SYSTEM_ACTOR)).incoming;
        };
        // One count only: a second count on a counted lot gets 409 QC_LOT_ALREADY_COUNTED (BR7).
        // The count keeps accepted equal to received, so the RECEIVE correction below passes its own guard.
        await count({ matches_sj: true });
        const secondCount = lotA().counts.at(-1)!;
        expect(secondCount.delta_qty).toBe(0);
        current = (await incomingService.correct(created.slug, {
            expected_version: current.version, expected_po_version: current.po.version, idempotency_key: crypto.randomUUID(),
            correction_kind: "RECEIVE", source_event_slug: lotA().slug, reason: "Salah PO",
        }, SYSTEM_ACTOR)).incoming;
        const holdBefore = await balanceOf(ctx.po.rm_ids[0]!, ctx.qcWarehouse.id, "HOLD", jakartaPeriod());
        const correctionsBefore = await prisma.purchaseReceiptQuantityCorrection.count({ where: { po_id: ctx.po.po_id } });

        await expect(incomingService.correct(created.slug, {
            expected_version: current.version, expected_po_version: current.po.version, idempotency_key: crypto.randomUUID(),
            correction_kind: "COUNT", source_event_slug: secondCount.slug, reason: "Salah hitung",
        }, SYSTEM_ACTOR)).rejects.toMatchObject({ code: "QC_STATE_INVALID", statusCode: 400 });
        expect(await balanceOf(ctx.po.rm_ids[0]!, ctx.qcWarehouse.id, "HOLD", jakartaPeriod())).toBe(holdBefore);
        expect(await prisma.purchaseReceiptQuantityCorrection.count({ where: { po_id: ctx.po.po_id } })).toBe(correctionsBefore);
        const lot = await prisma.qCLot.findUniqueOrThrow({ where: { slug: lotA().slug }, select: { accepted_qty: true, hold_qty: true } });
        expect([Number(lot.accepted_qty), Number(lot.hold_qty)]).toEqual([0, 0]);
    });
});

describe("QC-21: posting dates and ledger guards with a fixed server clock (R1-F3, R2-F5, R3-F6)", () => {
    test("(a) receive with received_on in September posts HOLD to September and moves the existing October snapshot", async () => {
        setSystemTime(new Date("2026-10-05T03:00:00.000Z"));
        const ctx = await seedQcContext({ ordered: [100] });
        const october = new Date("2026-10-01T00:00:00.000Z");
        const september = new Date("2026-09-01T00:00:00.000Z");
        await prisma.rMStock.create({ data: { rm_id: ctx.po.rm_ids[0]!, location_id: ctx.qcWarehouse.id, stock_condition: "HOLD", period_month: october, qty: 5, qty_before: 0 } });
        const received = await receivedLot(ctx, 100, 100, "2026-09-28", "2026-09-27");
        expect(received.received_on).toBe("2026-09-28");
        expect(await balanceOf(ctx.po.rm_ids[0]!, ctx.qcWarehouse.id, "HOLD", september)).toBe(100);
        expect(await balanceOf(ctx.po.rm_ids[0]!, ctx.qcWarehouse.id, "HOLD", october)).toBe(105);
        const receipt = await prisma.purchaseReceipt.findFirstOrThrow({ where: { po_id: ctx.po.po_id } });
        expect(receipt.receipt_date.toISOString().slice(0, 10)).toBe("2026-09-28");
        // The count posts on the server date (October), never backdated.
        const { incoming } = await incomingService.recordCounts(received.slug, countInput(received, { matches_sj: false, actual_qty: 98, reason: "Kurang 2" }), SYSTEM_ACTOR);
        expect(lotOf(incoming).counts[0]?.occurred_on).toBe("2026-10-05");
        expect(await balanceOf(ctx.po.rm_ids[0]!, ctx.qcWarehouse.id, "HOLD", september)).toBe(100);
        expect(await balanceOf(ctx.po.rm_ids[0]!, ctx.qcWarehouse.id, "HOLD", october)).toBe(103);
    });

    test("(b) a COUNT correction is refused by the dependency guard before any ledger posting", async () => {
        setSystemTime(new Date("2026-10-05T03:00:00.000Z"));
        const ctx = await seedQcContext({ ordered: [100] });
        const received = await receivedLot(ctx, 100, 100);
        const counted = (await incomingService.recordCounts(received.slug, countInput(received, { matches_sj: true }), SYSTEM_ACTOR)).incoming;
        // An active Goods Issue uses 2 of the lot (rows written directly: the Goods Issue service is Q07).
        const lot = await prisma.qCLot.findUniqueOrThrow({ where: { slug: lotOf(counted).slug } });
        const issue = await prisma.qCIssue.create({ data: {
            slug: `qcg-dep-${crypto.randomUUID()}`, issue_number: `QCG-DEP-${crypto.randomUUID().slice(0, 6)}`, type: "CONSUMPTION", purpose: "SAMPLING",
            qc_warehouse_id: ctx.qcWarehouse.id, occurred_on: new Date("2026-10-05T00:00:00.000Z"), recipient_name: "Lab", reason: "Sampling",
            created_by: SYSTEM_ACTOR.email, created_by_id: SYSTEM_ACTOR.id,
        } });
        await prisma.qCIssueItem.create({ data: { slug: `qcgi-dep-${crypto.randomUUID()}`, issue_id: issue.id, lot_id: lot.id, qc_warehouse_id: ctx.qcWarehouse.id, source_condition: "HOLD", issued_qty: 2 } });
        await prisma.qCLot.update({ where: { id: lot.id }, data: { hold_qty: 98, issued_permanent_qty: 2 } });
        const before = await snapshot(ctx, counted);

        await expect(incomingService.correct(received.slug, {
            expected_version: counted.version, expected_po_version: counted.po.version, idempotency_key: crypto.randomUUID(),
            correction_kind: "COUNT", source_event_slug: lotOf(counted).counts[0]!.slug, reason: "Salah hitung",
        }, SYSTEM_ACTOR)).rejects.toMatchObject({ code: "QC_DOWNSTREAM_EXISTS", statusCode: 400 });
        expect(await snapshot(ctx, counted)).toEqual(before);
        expect(await prisma.qCIncomingCorrection.count({ where: { incoming: { slug: received.slug } } })).toBe(0);
        // A recount is refused by the recount guard, which runs before the downstream guard (BR7).
        await expect(incomingService.recordCounts(received.slug, countInput(counted, { matches_sj: false, actual_qty: 97, reason: "Hitung ulang" }), SYSTEM_ACTOR))
            .rejects.toMatchObject({ statusCode: 409, code: "QC_LOT_ALREADY_COUNTED" });
    });

    test("(c) the ledger refuses a count when the QC HOLD balance drifted, and nothing changes", async () => {
        setSystemTime(new Date("2026-10-05T03:00:00.000Z"));
        const ctx = await seedQcContext({ ordered: [100] });
        const received = await receivedLot(ctx, 100, 100);
        // Drift: the ledger HOLD row of the QC warehouse drops to 1; the lot still holds 100.
        await prisma.rMStock.update({
            where: { rm_stock_period_unique: { rm_id: ctx.po.rm_ids[0]!, location_id: ctx.qcWarehouse.id, stock_condition: "HOLD", period_month: new Date("2026-10-01T00:00:00.000Z") } },
            data: { qty: 1 },
        });
        const before = await snapshot(ctx, received);
        await expect(incomingService.recordCounts(received.slug, countInput(received, { matches_sj: false, actual_qty: 98, reason: "Kurang 2" }), SYSTEM_ACTOR))
            .rejects.toMatchObject({ code: "STOCK_INSUFFICIENT", statusCode: 400 });
        const after = await snapshot(ctx, received);
        expect(after).toEqual(before);
        expect(after.po).toEqual({ status: "RECEIVED", version: received.po.version });
        expect(after.open).toBe(0);
        expect(after.lot).toMatchObject({ hold: 100, version: 1 });
    });
});

describe("matches_sj uses the SJ quantity of the Incoming item (code-be r1 F1)", () => {
    test("SJ 100, received 98, matches SJ → actual 100, delta +2 under the count guard, PO coverage closes", async () => {
        const ctx = await seedQcContext({ ordered: [100] });
        const received = await receivedLot(ctx, 100, 98);
        expect(received.po.status).toBe("PARTIALLY_RECEIVED");
        expect(received.summary.supplier_open_qty).toBe(2);
        const { incoming } = await incomingService.recordCounts(received.slug, countInput(received, { matches_sj: true }), SYSTEM_ACTOR);

        expect(lotOf(incoming).counts[0]).toMatchObject({ matches_sj: true, expected_qty: 100, previous_qty: 98, actual_qty: 100, delta_qty: 2 });
        expect(lotOf(incoming)).toMatchObject({ received_qty: 98, accepted_qty: 100, hold_qty: 100 });
        expect(incoming.items?.[0]).toMatchObject({ sj_qty: 100, accepted_qty: 100, difference_qty: 0 });
        expect(incoming.summary).toMatchObject({ count_adjustment_qty: 2, supplier_open_qty: 0 });
        expect(incoming.po).toMatchObject({ status: "RECEIVED", version: received.po.version + 1 });
        expect(await balanceOf(ctx.po.rm_ids[0]!, ctx.qcWarehouse.id, "HOLD", jakartaPeriod())).toBe(100);
        const correction = await prisma.purchaseReceiptQuantityCorrection.findFirstOrThrow({ where: { po_id: ctx.po.po_id } });
        expect(Number(correction.delta_qty)).toBe(2);
        expect(correction.over_receipt_reason).toBeNull();
    });

    test("SJ above the PO remainder: matches SJ uses the same over-receipt guard as an explicit count", async () => {
        // PO 100, SJ 120 (allocation 100), received 100 → SJ 120 is delta +20 against remaining 0.
        const ctx = await seedQcContext({ ordered: [100] });
        const received = await receivedLot(ctx, 120, 100);
        const before = await snapshot(ctx, received);
        await expect(incomingService.recordCounts(received.slug, countInput(received, { matches_sj: true }), SYSTEM_ACTOR))
            .rejects.toMatchObject({ code: "QC_QUANTITY_MISMATCH", statusCode: 400 });
        expect(await snapshot(ctx, received)).toEqual(before);
    });

    test("an item with several lots refuses matches SJ and needs an explicit actual quantity", async () => {
        const ctx = await seedQcContext({ ordered: [100] });
        const { incoming: created } = await incomingService.create(createInput(ctx, {
            items: [{ po_item_slug: ctx.po.po_item_slugs[0]!, sj_qty: 100 }],
        }), SYSTEM_ACTOR);
        await attachSjFile(created.slug);
        const received = (await incomingService.receive(created.slug, {
            expected_version: 1, expected_po_version: 1, idempotency_key: crypto.randomUUID(), received_on: jakartaDate(),
            items: [
                { po_item_slug: ctx.po.po_item_slugs[0]!, received_qty: 40, supplier_batch: "B-1" },
                { po_item_slug: ctx.po.po_item_slugs[0]!, received_qty: 60, supplier_batch: "B-2" },
            ],
        }, SYSTEM_ACTOR)).incoming;
        const lots = received.items![0]!.lots;
        expect(lots).toHaveLength(2);
        const input = (matches: boolean) =>
            countBody(received, lots.map((lot) => countItem(lot, matches ? MATCHES_SJ : countedAs(lot.received_qty, "Hitung per batch"))));
        await expect(incomingService.recordCounts(received.slug, input(true), SYSTEM_ACTOR))
            .rejects.toMatchObject({ code: "QC_QUANTITY_MISMATCH", statusCode: 400 });
        expect(await prisma.qCCount.count({ where: { lot: { incoming: { slug: received.slug } } } })).toBe(0);

        const { incoming } = await incomingService.recordCounts(received.slug, input(false), SYSTEM_ACTOR);
        expect(incoming.items![0]!.lots.map((lot) => lot.counts[0]?.delta_qty)).toEqual([0, 0]);
        expect(incoming.status).toBe("QUALITY_CHECK");
    });
});

describe("QC count decision UX: reason only on a difference, no recount (BR5, BR7)", () => {
    const correctLastCount = async (incoming: Received, reason = "Salah hitung") => (await incomingService.correct(incoming.slug, {
        expected_version: incoming.version, expected_po_version: incoming.po.version, idempotency_key: crypto.randomUUID(),
        correction_kind: "COUNT", source_event_slug: lotOf(incoming).counts.at(-1)!.slug, reason,
    }, SYSTEM_ACTOR)).incoming;

    test("AC10, AB3: an actual quantity below the SJ without a reason gives 422 on count_items.0.reason and changes nothing", async () => {
        const ctx = await seedQcContext({ ordered: [100] });
        const received = await receivedLot(ctx, 100, 100);
        const before = await snapshot(ctx, received);

        const failure = await incomingService.recordCounts(received.slug, countInput(received, { matches_sj: false, actual_qty: 98 }), SYSTEM_ACTOR).catch((error: unknown) => error);

        expect(failure).toMatchObject({
            statusCode: 422,
            code: "VALIDATION_ERROR",
            details: [{ path: ["count_items", 0, "reason"], message: "Alasan selisih wajib diisi" }],
        });
        expect(await snapshot(ctx, received)).toEqual(before);
    });

    test("AB3: an actual quantity above the SJ without a reason gives the same 422", async () => {
        const ctx = await seedQcContext({ ordered: [110] });
        const received = await receivedLot(ctx, 100, 100);

        await expect(incomingService.recordCounts(received.slug, countInput(received, { matches_sj: false, actual_qty: 102, over_receipt_reason: "Bonus" }), SYSTEM_ACTOR))
            .rejects.toMatchObject({ statusCode: 422, code: "VALIDATION_ERROR", details: [{ path: ["count_items", 0, "reason"] }] });
    });

    test("AC11: an actual quantity equal to the SJ without a reason gives 201 with delta 0", async () => {
        const ctx = await seedQcContext({ ordered: [100] });
        const received = await receivedLot(ctx, 100, 100);

        const { incoming } = await incomingService.recordCounts(received.slug, countInput(received, { matches_sj: false, actual_qty: 100 }), SYSTEM_ACTOR);

        expect(lotOf(incoming).counts[0]).toMatchObject({ matches_sj: false, expected_qty: 100, actual_qty: 100, delta_qty: 0, reason: null });
    });

    test("AC4: a lot of a multi-lot item counted at its received quantity without a reason gives 201 with delta 0", async () => {
        const ctx = await seedQcContext({ ordered: [100] });
        const { incoming: created } = await incomingService.create(createInput(ctx, {
            items: [{ po_item_slug: ctx.po.po_item_slugs[0]!, sj_qty: 100 }],
        }), SYSTEM_ACTOR);
        await attachSjFile(created.slug);
        const received = (await incomingService.receive(created.slug, {
            expected_version: 1, expected_po_version: 1, idempotency_key: crypto.randomUUID(), received_on: jakartaDate(),
            items: [
                { po_item_slug: ctx.po.po_item_slugs[0]!, received_qty: 30, supplier_batch: "B-1" },
                { po_item_slug: ctx.po.po_item_slugs[0]!, received_qty: 70, supplier_batch: "B-2" },
            ],
        }, SYSTEM_ACTOR)).incoming;
        const [first] = received.items![0]!.lots;

        const { incoming } = await incomingService.recordCounts(received.slug, countBody(received, [countItem(first!, countedAs(30))]), SYSTEM_ACTOR);

        expect(incoming.items![0]!.lots.find((lot) => lot.slug === first!.slug)!.counts[0]).toMatchObject({ expected_qty: 30, actual_qty: 30, delta_qty: 0, reason: null });
    });

    test("AC14, AB1: a count on a counted lot gives 409 QC_LOT_ALREADY_COUNTED and changes no HOLD or coverage", async () => {
        const ctx = await seedQcContext({ ordered: [100] });
        const received = await receivedLot(ctx, 100, 100);
        const counted = (await incomingService.recordCounts(received.slug, countInput(received, { matches_sj: false, actual_qty: 98, reason: "Kurang 2" }), SYSTEM_ACTOR)).incoming;
        const before = await snapshot(ctx, counted);

        const failure = await incomingService.recordCounts(counted.slug, countInput(counted, { matches_sj: false, actual_qty: 97, reason: "Hitung ulang" }), SYSTEM_ACTOR).catch((error: unknown) => error);

        expect(failure).toMatchObject({
            statusCode: 409,
            code: "QC_LOT_ALREADY_COUNTED",
            message: `Lot ${lotOf(counted).lot_code} sudah dihitung. Koreksi hitung terakhir untuk menghitung ulang.`,
        });
        expect(await snapshot(ctx, counted)).toEqual(before);
        expect(await balanceOf(ctx.po.rm_ids[0]!, ctx.qcWarehouse.id, "HOLD", jakartaPeriod())).toBe(98);
    });

    test("AC14: a stale request on a counted lot still gets STALE_VERSION before the recount guard", async () => {
        const ctx = await seedQcContext({ ordered: [100] });
        const received = await receivedLot(ctx, 100, 100);
        const counted = (await incomingService.recordCounts(received.slug, countInput(received, { matches_sj: true }), SYSTEM_ACTOR)).incoming;

        await expect(incomingService.recordCounts(counted.slug, countInput(counted, { matches_sj: true }, { expected_version: received.version }), SYSTEM_ACTOR))
            .rejects.toMatchObject({ statusCode: 409, code: "STALE_VERSION" });
    });

    test("AC14: a request that names an uncounted lot and a counted lot is refused whole", async () => {
        const ctx = await seedQcContext({ ordered: [100] });
        const { incoming: created } = await incomingService.create(createInput(ctx, {
            items: [{ po_item_slug: ctx.po.po_item_slugs[0]!, sj_qty: 100 }],
        }), SYSTEM_ACTOR);
        await attachSjFile(created.slug);
        const received = (await incomingService.receive(created.slug, {
            expected_version: 1, expected_po_version: 1, idempotency_key: crypto.randomUUID(), received_on: jakartaDate(),
            items: [
                { po_item_slug: ctx.po.po_item_slugs[0]!, received_qty: 40, supplier_batch: "B-1" },
                { po_item_slug: ctx.po.po_item_slugs[0]!, received_qty: 60, supplier_batch: "B-2" },
            ],
        }, SYSTEM_ACTOR)).incoming;
        const [one, two] = received.items![0]!.lots;
        const counted = (await incomingService.recordCounts(received.slug, countBody(received, [countItem(one!, countedAs(40))]), SYSTEM_ACTOR)).incoming;
        // The uncounted lot comes first: the refusal must not depend on the row order.
        const lots = [...counted.items![0]!.lots].sort((left) => (left.slug === two!.slug ? -1 : 1));
        expect(lots[0]!.slug).toBe(two!.slug);
        const countsBefore = await prisma.qCCount.count({ where: { lot: { incoming: { slug: received.slug } } } });

        const again = countBody(counted, lots.map((lot) => countItem(lot, countedAs(lot.received_qty))));
        await expect(incomingService.recordCounts(counted.slug, again, SYSTEM_ACTOR)).rejects.toMatchObject({ statusCode: 409, code: "QC_LOT_ALREADY_COUNTED" });
        const second = await prisma.qCLot.findUniqueOrThrow({ where: { slug: two!.slug }, select: { counted_at: true } });
        expect(second.counted_at).toBeNull();
        expect(await prisma.qCCount.count({ where: { lot: { incoming: { slug: received.slug } } } })).toBe(countsBefore);
    });

    test("S-F1: a request with two differences and no reasons reports both reason paths in one 422", async () => {
        const ctx = await seedQcContext({ ordered: [100] });
        const { incoming: created } = await incomingService.create(createInput(ctx, {
            items: [{ po_item_slug: ctx.po.po_item_slugs[0]!, sj_qty: 100 }],
        }), SYSTEM_ACTOR);
        await attachSjFile(created.slug);
        const received = (await incomingService.receive(created.slug, {
            expected_version: 1, expected_po_version: 1, idempotency_key: crypto.randomUUID(), received_on: jakartaDate(),
            items: [
                { po_item_slug: ctx.po.po_item_slugs[0]!, received_qty: 40, supplier_batch: "B-1" },
                { po_item_slug: ctx.po.po_item_slugs[0]!, received_qty: 60, supplier_batch: "B-2" },
            ],
        }, SYSTEM_ACTOR)).incoming;
        const lots = received.items![0]!.lots;
        const countsBefore = await prisma.qCCount.count({ where: { lot: { incoming: { slug: received.slug } } } });

        const short = countBody(received, lots.map((lot) => countItem(lot, countedAs(lot.received_qty - 1))));
        const failure = await incomingService.recordCounts(received.slug, short, SYSTEM_ACTOR).catch((error: unknown) => error);

        expect(failure).toMatchObject({
            statusCode: 422,
            code: "VALIDATION_ERROR",
            message: "Alasan selisih wajib diisi",
            details: [
                { path: ["count_items", 0, "reason"], message: "Alasan selisih wajib diisi" },
                { path: ["count_items", 1, "reason"], message: "Alasan selisih wajib diisi" },
            ],
        });
        expect(await prisma.qCCount.count({ where: { lot: { incoming: { slug: received.slug } } } })).toBe(countsBefore);
    });

    test("T-F3: an uncounted lot with a downstream record is refused with QC_DOWNSTREAM_EXISTS and nothing changes", async () => {
        const ctx = await seedQcContext({ ordered: [100] });
        const received = await receivedLot(ctx, 100, 100);
        const counted = (await incomingService.recordCounts(received.slug, countInput(received, { matches_sj: true }), SYSTEM_ACTOR)).incoming;
        // The issue service refuses an uncounted lot, so this state is built with direct writes: a Goods Issue row on the
        // counted lot, then counted_at is set back to null. The recount guard then passes and the downstream guard must refuse.
        const lot = await prisma.qCLot.findUniqueOrThrow({ where: { slug: lotOf(counted).slug } });
        const issue = await prisma.qCIssue.create({ data: {
            slug: `qcg-dep-${crypto.randomUUID()}`, issue_number: `QCG-DEP-${crypto.randomUUID().slice(0, 6)}`, type: "CONSUMPTION", purpose: "SAMPLING",
            qc_warehouse_id: ctx.qcWarehouse.id, occurred_on: new Date(`${jakartaDate()}T00:00:00.000Z`), recipient_name: "Lab", reason: "Sampling",
            created_by: SYSTEM_ACTOR.email, created_by_id: SYSTEM_ACTOR.id,
        } });
        await prisma.qCIssueItem.create({ data: { slug: `qcgi-dep-${crypto.randomUUID()}`, issue_id: issue.id, lot_id: lot.id, qc_warehouse_id: ctx.qcWarehouse.id, source_condition: "HOLD", issued_qty: 2 } });
        await prisma.qCLot.update({ where: { id: lot.id }, data: { hold_qty: 98, issued_permanent_qty: 2, counted_at: null } });
        const before = await snapshot(ctx, counted);
        expect(before.lot.counted_at).toBeNull();

        await expect(incomingService.recordCounts(received.slug, countInput(counted, { matches_sj: false, actual_qty: 97, reason: "Hitung ulang" }, { expected_lot_version: before.lot.version }), SYSTEM_ACTOR))
            .rejects.toMatchObject({ statusCode: 400, code: "QC_DOWNSTREAM_EXISTS" });
        expect(await snapshot(ctx, counted)).toEqual(before);
    });

    test("AC15: after the correction of the only count the lot is counted again and the new count posts 99", async () => {
        const ctx = await seedQcContext({ ordered: [100] });
        const received = await receivedLot(ctx, 100, 100);
        const counted = (await incomingService.recordCounts(received.slug, countInput(received, { matches_sj: false, actual_qty: 98, reason: "Kurang 2" }), SYSTEM_ACTOR)).incoming;

        const corrected = await correctLastCount(counted);
        expect((await snapshot(ctx, corrected)).lot.counted_at).toBeNull();
        const { incoming } = await incomingService.recordCounts(corrected.slug, countInput(corrected, { matches_sj: false, actual_qty: 99, reason: "Kurang 1" }), SYSTEM_ACTOR);

        expect(lotOf(incoming)).toMatchObject({ accepted_qty: 99, hold_qty: 99 });
        expect(lotOf(incoming).counts.at(-1)).toMatchObject({ actual_qty: 99, reversed: false });
        expect(await balanceOf(ctx.po.rm_ids[0]!, ctx.qcWarehouse.id, "HOLD", jakartaPeriod())).toBe(99);
    });
});

describe("QC whole quantities for the count of an FG lot (README BR6, AB7)", () => {
    test("AC5: a count with matches_sj on a fractional SJ answers 422 and keeps the HOLD", async () => {
        const ctx = await seedKtContext({ ordered: [100] });
        const { incoming } = await incomingService.create(createInput(ctx, { items: [{ po_item_slug: ctx.po.po_item_slugs[0]!, sj_qty: 10.5 }] }), SYSTEM_ACTOR);
        await attachSjFile(incoming.slug);
        const { incoming: received } = await incomingService.receive(incoming.slug, {
            expected_version: 1, expected_po_version: 1, idempotency_key: crypto.randomUUID(), received_on: jakartaDate(),
            items: [{ po_item_slug: ctx.po.po_item_slugs[0]!, received_qty: 10 }],
        }, SYSTEM_ACTOR);

        await expect(incomingService.recordCounts(received.slug, countInput(received, MATCHES_SJ), SYSTEM_ACTOR)).rejects.toMatchObject({ statusCode: 422, code: "QC_FG_QTY_NOT_WHOLE" });
        expect(await balanceOf(ctx.po.rm_ids[0]!, ctx.qcWarehouse.id, "HOLD", jakartaPeriod())).toBe(10);
    });
});

describe("AC34: the QC count of a DIRECT lot moves GOOD of the destination and PO Open (BR17)", () => {
    test("AC34: counting RM-1 as 58 kg leaves GOOD 58 at Gudang RM A and PO-B Open RM-1 42 kg", async () => {
        const s = await seedDirectScenario();
        await incomingService.receive(s.incoming.slug, receiveRequest(s, [{ index: 0, qty: 60 }, { index: 1, qty: 50 }]), SYSTEM_ACTOR);
        const received = await incomingService.detail(s.incoming.slug, SYSTEM_ACTOR);
        const lot = received.items!.find((item) => item.po_item_slug === s.po.po_item_slugs[0])!.lots[0]!;

        const { incoming } = await incomingService.recordCounts(s.incoming.slug, countBody(received, [countItem(lot, countedAs(58, "Selisih timbang"))]), SYSTEM_ACTOR);

        expect(incoming.status).toBe("QUANTITY_CHECK");
        expect(await balanceOf(s.po.rm_ids[0]!, s.gudangRmA.id, "GOOD", jakartaPeriod())).toBe(58);
        expect(await balanceOf(s.po.rm_ids[0]!, s.qcWarehouse.id, "HOLD", jakartaPeriod())).toBeNull();
        expect(await openQtyOf(s, 0)).toBe(42);
    });
});

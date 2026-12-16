import { afterEach, beforeEach, describe, expect, setSystemTime, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import { loadSupplierCoverage } from "../../../modules/application/purchase/internal/purchase.coverage.shared.js";
import * as incomingService from "../../../modules/application/qc/incoming/incoming.service.js";
import {
    balanceOf,
    cleanupQcIncoming,
    createInput,
    jakartaDate,
    jakartaPeriod,
    seedQcContext,
    SYSTEM_ACTOR,
    type QcContext,
} from "./incoming.fixture.js";
import { attachSjFile } from "../qc.fixture.js";
import { countBody, countedAs, countItem, type CountRow } from "./incoming.count-body.fixture.js";
import { decisionBody, decisionItem } from "./incoming.decision-body.fixture.js";
import { openQtyOf, receiveRequest, seedDirectScenario } from "./incoming.direct.fixture.js";

// Change 2 (BR12-BR14): a COUNT correction carries one replacement count and runs as one transaction.
beforeEach(cleanupQcIncoming);
afterEach(async () => {
    setSystemTime();
    await cleanupQcIncoming();
});

type Incoming = Awaited<ReturnType<typeof incomingService.receive>>["incoming"];

const receivedLot = async (ctx: QcContext, sjQty: number, receivedQty: number): Promise<Incoming> => {
    const { incoming } = await incomingService.create(createInput(ctx, {
        items: [{ po_item_slug: ctx.po.po_item_slugs[0]!, sj_qty: sjQty }],
    }), SYSTEM_ACTOR);
    await attachSjFile(incoming.slug);
    return (await incomingService.receive(incoming.slug, {
        expected_version: 1, expected_po_version: 1, idempotency_key: crypto.randomUUID(), received_on: jakartaDate(),
        items: [{ po_item_slug: ctx.po.po_item_slugs[0]!, received_qty: receivedQty }],
    }, SYSTEM_ACTOR)).incoming;
};

const lotOf = (incoming: Incoming) => incoming.items![0]!.lots[0]!;

const countOf = (incoming: Incoming, row: CountRow) =>
    incomingService.recordCounts(incoming.slug, countBody(incoming, [countItem(lotOf(incoming), row)]), SYSTEM_ACTOR).then((result) => result.incoming);

/** A Koreksi Hitung of the last count of the first lot, with one replacement count. */
const correctionOf = (counted: Incoming, replacement: CountRow | null, overrides: { lot_slug?: string; expected_lot_version?: number; idempotency_key?: string } = {}) => ({
    expected_version: counted.version,
    expected_po_version: counted.po.version,
    idempotency_key: overrides.idempotency_key ?? crypto.randomUUID(),
    correction_kind: "COUNT" as const,
    source_event_slug: lotOf(counted).counts.at(-1)!.slug,
    reason: "Salah hitung",
    ...(replacement && {
        count_items: [countItem({ slug: overrides.lot_slug ?? lotOf(counted).slug, version: overrides.expected_lot_version ?? lotOf(counted).version }, replacement)],
    }),
});

const snapshot = async (ctx: QcContext, incoming: Incoming) => {
    const lot = await prisma.qCLot.findUniqueOrThrow({ where: { slug: lotOf(incoming).slug } });
    const po = await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: ctx.po.po_id }, select: { status: true, version: true } });
    const [coverage] = await loadSupplierCoverage(prisma, [ctx.po.po_id]);
    return {
        po,
        open: coverage?.open_qty.toNumber(),
        lot: { hold: Number(lot.hold_qty), accepted: Number(lot.accepted_qty), version: lot.version, counted_at: lot.counted_at },
        movements: await prisma.stockMovement.count({ where: { entity_id: ctx.po.rm_ids[0]! } }),
        coverageRows: await prisma.purchaseReceiptQuantityCorrection.count({ where: { po_id: ctx.po.po_id } }),
        counts: await prisma.qCCount.count({ where: { lot_id: lot.id } }),
        corrections: await prisma.qCIncomingCorrection.count({ where: { incoming: { slug: incoming.slug } } }),
        audits: await prisma.qCAuditEvent.count({ where: { incoming: { slug: incoming.slug } } }),
    };
};

describe("Koreksi Hitung with a replacement count (BR12)", () => {
    test("AC24: one request reverses the 27 and records 28; HOLD becomes 28 and the lot stays counted", async () => {
        const ctx = await seedQcContext({ ordered: [100] });
        const received = await receivedLot(ctx, 30, 30);
        const counted = await countOf(received, { matches_sj: false, actual_qty: 27, reason: "Kurang 3" });

        const { incoming } = await incomingService.correct(counted.slug, correctionOf(counted, { matches_sj: false, actual_qty: 28, reason: "Salah hitung" }), SYSTEM_ACTOR);

        expect(lotOf(incoming)).toMatchObject({ accepted_qty: 28, hold_qty: 28 });
        expect(lotOf(incoming).counted_at).not.toBeNull();
        expect(lotOf(incoming).counts).toHaveLength(2);
        expect(lotOf(incoming).counts[0]?.reversed).toBe(true);
        expect(lotOf(incoming).counts[1]).toMatchObject({ actual_qty: 28, previous_qty: 30, delta_qty: -2, reversed: false });
        expect(await balanceOf(ctx.po.rm_ids[0]!, ctx.qcWarehouse.id, "HOLD", jakartaPeriod())).toBe(28);
        const [coverage] = await loadSupplierCoverage(prisma, [ctx.po.po_id]);
        expect(coverage?.open_qty.toNumber()).toBe(72);
        const po = await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: ctx.po.po_id }, select: { version: true } });
        expect(po.version).toBeGreaterThan(counted.po.version);
        expect(incoming.po.version).toBe(po.version);
    });

    test("AC25: Sesuai Diterima records 30 with delta 0 against the SJ reference 32", async () => {
        const ctx = await seedQcContext({ ordered: [100] });
        const received = await receivedLot(ctx, 32, 30);
        const counted = await countOf(received, { matches_sj: false, actual_qty: 27, reason: "Kurang 5" });

        const { incoming } = await incomingService.correct(counted.slug, correctionOf(counted, { matches_sj: false, actual_qty: 30, reason: "Diterima 30" }), SYSTEM_ACTOR);

        expect(lotOf(incoming).counts[1]).toMatchObject({ expected_qty: 32, previous_qty: 30, actual_qty: 30, delta_qty: 0, reversed: false });
        expect(lotOf(incoming)).toMatchObject({ accepted_qty: 30, hold_qty: 30 });
        expect(await balanceOf(ctx.po.rm_ids[0]!, ctx.qcWarehouse.id, "HOLD", jakartaPeriod())).toBe(30);
    });

    test("AC26, AB8: an over-receipt refusal of the replacement rolls back the reversal; HOLD and coverage stay", async () => {
        const ctx = await seedQcContext({ ordered: [100] });
        const received = await receivedLot(ctx, 90, 90);
        const counted = await countOf(received, { matches_sj: false, actual_qty: 88, reason: "Kurang 2" });
        const before = await snapshot(ctx, counted);

        const failure = await incomingService.correct(counted.slug, correctionOf(counted, { matches_sj: false, actual_qty: 101, reason: "Lebih" }), SYSTEM_ACTOR).catch((error: unknown) => error);

        expect(failure).toMatchObject({ statusCode: 422, code: "VALIDATION_ERROR" });
        expect(await snapshot(ctx, counted)).toEqual(before);
        expect(before.lot.hold).toBe(88);
    });

    test("AC27, AB7: a replacement for another lot gives 422 and nothing changes", async () => {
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
        const [first, second] = received.items![0]!.lots;
        const counted = (await incomingService.recordCounts(received.slug, countBody(received, [countItem(first!, countedAs(40))]), SYSTEM_ACTOR)).incoming;
        const before = await snapshot(ctx, counted);

        const failure = await incomingService.correct(counted.slug, correctionOf(counted, { matches_sj: false, actual_qty: 60 }, { lot_slug: second!.slug, expected_lot_version: second!.version }), SYSTEM_ACTOR).catch((error: unknown) => error);

        expect(failure).toMatchObject({ statusCode: 422, code: "VALIDATION_ERROR", details: [{ path: ["count_items", 0, "lot_slug"] }] });
        expect(await snapshot(ctx, counted)).toEqual(before);
    });

    test("a stale replacement lot version gives 409 STALE_VERSION and nothing changes", async () => {
        const ctx = await seedQcContext({ ordered: [100] });
        const received = await receivedLot(ctx, 30, 30);
        const counted = await countOf(received, { matches_sj: false, actual_qty: 27, reason: "Kurang 3" });
        const before = await snapshot(ctx, counted);

        await expect(incomingService.correct(counted.slug, correctionOf(counted, { matches_sj: false, actual_qty: 28, reason: "Salah hitung" }, { expected_lot_version: lotOf(counted).version - 1 }), SYSTEM_ACTOR))
            .rejects.toMatchObject({ statusCode: 409, code: "STALE_VERSION" });
        expect(await snapshot(ctx, counted)).toEqual(before);
    });

    test("AC28: a lot with a decision keeps the downstream refusal and nothing changes", async () => {
        const ctx = await seedQcContext({ ordered: [100] });
        const received = await receivedLot(ctx, 30, 30);
        const counted = await countOf(received, { matches_sj: false, actual_qty: 27, reason: "Kurang 3" });
        const { incoming: decided } = await incomingService.recordDecisions(counted.slug, decisionBody(counted, [decisionItem(lotOf(counted), { good: 27, reject: 0 })]), SYSTEM_ACTOR);
        const before = await snapshot(ctx, decided);

        await expect(incomingService.correct(decided.slug, correctionOf(decided, { matches_sj: false, actual_qty: 28, reason: "Salah hitung" }), SYSTEM_ACTOR))
            .rejects.toMatchObject({ statusCode: 400, code: "QC_DOWNSTREAM_EXISTS" });
        expect(await snapshot(ctx, decided)).toEqual(before);
    });

    test("a replacement below the reference without a reason gives 422 on count_items.0.reason and changes nothing", async () => {
        const ctx = await seedQcContext({ ordered: [100] });
        const received = await receivedLot(ctx, 30, 30);
        const counted = await countOf(received, { matches_sj: false, actual_qty: 27, reason: "Kurang 3" });
        const before = await snapshot(ctx, counted);

        await expect(incomingService.correct(counted.slug, correctionOf(counted, { matches_sj: false, actual_qty: 28 }), SYSTEM_ACTOR))
            .rejects.toMatchObject({ statusCode: 422, code: "VALIDATION_ERROR", details: [{ path: ["count_items", 0, "reason"], message: "Alasan selisih wajib diisi" }] });
        expect(await snapshot(ctx, counted)).toEqual(before);
    });

    test("AB9: an identical replay returns the stored result; the same key with another replacement gets 409", async () => {
        const ctx = await seedQcContext({ ordered: [100] });
        const received = await receivedLot(ctx, 30, 30);
        const counted = await countOf(received, { matches_sj: false, actual_qty: 27, reason: "Kurang 3" });
        const input = correctionOf(counted, { matches_sj: false, actual_qty: 28, reason: "Salah hitung" });

        const first = await incomingService.correct(counted.slug, input, SYSTEM_ACTOR);
        const retry = await incomingService.correct(counted.slug, input, SYSTEM_ACTOR);

        expect(first.replayed).toBe(false);
        expect(retry.replayed).toBe(true);
        expect(await prisma.qCCount.count({ where: { lot: { slug: lotOf(counted).slug } } })).toBe(2);
        await expect(incomingService.correct(counted.slug, { ...input, count_items: [{ ...input.count_items![0]!, actual_qty: 29 }] }, SYSTEM_ACTOR))
            .rejects.toMatchObject({ statusCode: 409, code: "IDEMPOTENCY_CONFLICT" });
        await expect(incomingService.correct(counted.slug, { ...input, count_items: undefined } as never, SYSTEM_ACTOR))
            .rejects.toMatchObject({ statusCode: 409, code: "IDEMPOTENCY_CONFLICT" });
    });

    test("a correction without a replacement still reverses only (existing behavior)", async () => {
        const ctx = await seedQcContext({ ordered: [100] });
        const received = await receivedLot(ctx, 30, 30);
        const counted = await countOf(received, { matches_sj: false, actual_qty: 27, reason: "Kurang 3" });

        const { incoming } = await incomingService.correct(counted.slug, correctionOf(counted, null), SYSTEM_ACTOR);

        expect(lotOf(incoming)).toMatchObject({ accepted_qty: 30, hold_qty: 30, counted_at: null });
        expect(lotOf(incoming).counts).toHaveLength(1);
    });
});

describe("Over-receipt reason at the field (BR14)", () => {
    // AC30 on a COUNT incoming (the receipt flow of production): incoming.count-correction.coverage.test.ts.
    test("the replacement of a Koreksi Hitung gives the same 422 detail path", async () => {
        const ctx = await seedQcContext({ ordered: [100] });
        const received = await receivedLot(ctx, 90, 90);
        const counted = await countOf(received, { matches_sj: true });

        await expect(incomingService.correct(counted.slug, correctionOf(counted, { matches_sj: false, actual_qty: 101, reason: "Lebih" }), SYSTEM_ACTOR))
            .rejects.toMatchObject({
                statusCode: 422,
                code: "VALIDATION_ERROR",
                details: [{ path: ["count_items", 0, "over_receipt_reason"], message: "Alasan kelebihan terhadap sisa PO wajib diisi" }],
            });
    });
});

describe("BR17: a COUNT correction of a DIRECT lot moves the destination GOOD back (D12–D14)", () => {
    test("BR17: a COUNT correction reverses the 2 kg count move, GOOD returns to 60 and PO Open to 40", async () => {
        const s = await seedDirectScenario();
        await incomingService.receive(s.incoming.slug, receiveRequest(s, [{ index: 0, qty: 60 }, { index: 1, qty: 50 }]), SYSTEM_ACTOR);
        const received = await incomingService.detail(s.incoming.slug, SYSTEM_ACTOR);
        const lot = received.items!.find((item) => item.po_item_slug === s.po.po_item_slugs[0])!.lots[0]!;
        const { incoming } = await incomingService.recordCounts(s.incoming.slug, countBody(received, [countItem(lot, countedAs(58, "Selisih timbang"))]), SYSTEM_ACTOR);
        const count = await prisma.qCCount.findFirstOrThrow({ where: { lot: { slug: lot.slug } }, select: { slug: true } });

        await incomingService.correct(s.incoming.slug, {
            expected_version: incoming.version,
            expected_po_version: incoming.po.version,
            idempotency_key: crypto.randomUUID(),
            correction_kind: "COUNT",
            source_event_slug: count.slug,
            reason: "Salah hitung",
        }, SYSTEM_ACTOR);

        expect(await balanceOf(s.po.rm_ids[0]!, s.gudangRmA.id, "GOOD", jakartaPeriod())).toBe(60);
        expect(await openQtyOf(s, 0)).toBe(40);
    });
});

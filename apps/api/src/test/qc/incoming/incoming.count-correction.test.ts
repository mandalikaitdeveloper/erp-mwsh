import { afterEach, beforeEach, describe, expect, setSystemTime, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import { loadSupplierCoverage } from "../../../lib/purchase-coverage/coverage.js";
import * as incomingService from "../../../modules/application/qc/incoming/incoming.service.js";
import { SYSTEM_ACTOR } from "./incoming.fixture.js";
import { cleanupDirectScenario } from "./incoming.direct.fixture.js";
import { itemMovements, qcQty, receiveAtQc, seedItemQcContext, shipToQc, type ItemQcContext } from "../qc-item.fixture.js";

// Change 2 (BR12-BR14): a COUNT correction carries one replacement count and runs as one transaction. S4-2b T13: the item incoming at
// Q (BR14): the counted quantity is GOOD at Q in the item ledger, and the supplier coverage follows the count.
beforeEach(cleanupDirectScenario);
afterEach(async () => {
    setSystemTime();
    await cleanupDirectScenario();
});

type Incoming = Awaited<ReturnType<typeof incomingService.receive>>["incoming"];
type CountRow = { matches_sj: boolean; actual_qty?: number; reason?: string; over_receipt_reason?: string };
type QcContext = ItemQcContext;

const receivedLot = async (ctx: QcContext, sjQty: number, receivedQty: number): Promise<Incoming> => {
    const created = await shipToQc(ctx, sjQty);
    return receiveAtQc(ctx, created.slug, [{ qty: receivedQty }]);
};

const lotOf = (incoming: Incoming) => incoming.items![0]!.lots[0]!;

const countOf = (incoming: Incoming, row: CountRow) => incomingService.recordCounts(incoming.slug, {
    expected_version: incoming.version, expected_po_version: incoming.po.version, idempotency_key: crypto.randomUUID(),
    count_items: [{ lot_slug: lotOf(incoming).slug, expected_lot_version: lotOf(incoming).version, ...row }],
}, SYSTEM_ACTOR).then((result) => result.incoming);

/** A Koreksi Hitung of the last count of the first lot, with one replacement count. */
const correctionOf = (counted: Incoming, replacement: CountRow | null, overrides: { lot_slug?: string; expected_lot_version?: number; idempotency_key?: string } = {}) => ({
    expected_version: counted.version,
    expected_po_version: counted.po.version,
    idempotency_key: overrides.idempotency_key ?? crypto.randomUUID(),
    correction_kind: "COUNT" as const,
    source_event_slug: lotOf(counted).counts.at(-1)!.slug,
    reason: "Salah hitung",
    ...(replacement && {
        count_items: [{
            lot_slug: overrides.lot_slug ?? lotOf(counted).slug,
            expected_lot_version: overrides.expected_lot_version ?? lotOf(counted).version,
            ...replacement,
        }],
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
        movements: await itemMovements(ctx),
        coverageRows: await prisma.purchaseReceiptQuantityCorrection.count({ where: { po_id: ctx.po.po_id } }),
        counts: await prisma.qCCount.count({ where: { lot_id: lot.id } }),
        corrections: await prisma.qCIncomingCorrection.count({ where: { incoming: { slug: incoming.slug } } }),
        audits: await prisma.qCAuditEvent.count({ where: { incoming: { slug: incoming.slug } } }),
    };
};

describe("Koreksi Hitung with a replacement count (BR12)", () => {
    test("AC24: one request reverses the 27 and records 28; HOLD becomes 28 and the lot stays counted", async () => {
        const ctx = await seedItemQcContext({ ordered: [100] });
        const received = await receivedLot(ctx, 30, 30);
        const counted = await countOf(received, { matches_sj: false, actual_qty: 27, reason: "Kurang 3" });

        const { incoming } = await incomingService.correct(counted.slug, correctionOf(counted, { matches_sj: false, actual_qty: 28, reason: "Salah hitung" }), SYSTEM_ACTOR);

        expect(lotOf(incoming)).toMatchObject({ accepted_qty: 28, hold_qty: 28 });
        expect(lotOf(incoming).counted_at).not.toBeNull();
        expect(lotOf(incoming).counts).toHaveLength(2);
        expect(lotOf(incoming).counts[0]?.reversed).toBe(true);
        expect(lotOf(incoming).counts[1]).toMatchObject({ actual_qty: 28, previous_qty: 30, delta_qty: -2, reversed: false });
        expect(await qcQty(ctx, 0)).toBe(28);
        const [coverage] = await loadSupplierCoverage(prisma, [ctx.po.po_id]);
        expect(coverage?.open_qty.toNumber()).toBe(72);
        const po = await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: ctx.po.po_id }, select: { version: true } });
        expect(po.version).toBeGreaterThan(counted.po.version);
        expect(incoming.po.version).toBe(po.version);
    });

    test("AC25: Sesuai Diterima records 30 with delta 0 against the SJ reference 32", async () => {
        const ctx = await seedItemQcContext({ ordered: [100] });
        const received = await receivedLot(ctx, 32, 30);
        const counted = await countOf(received, { matches_sj: false, actual_qty: 27, reason: "Kurang 5" });

        const { incoming } = await incomingService.correct(counted.slug, correctionOf(counted, { matches_sj: false, actual_qty: 30, reason: "Diterima 30" }), SYSTEM_ACTOR);

        expect(lotOf(incoming).counts[1]).toMatchObject({ expected_qty: 32, previous_qty: 30, actual_qty: 30, delta_qty: 0, reversed: false });
        expect(lotOf(incoming)).toMatchObject({ accepted_qty: 30, hold_qty: 30 });
        expect(await qcQty(ctx, 0)).toBe(30);
    });

    test("AC26, AB8: an over-receipt refusal of the replacement rolls back the reversal; HOLD and coverage stay", async () => {
        const ctx = await seedItemQcContext({ ordered: [100] });
        const received = await receivedLot(ctx, 90, 90);
        const counted = await countOf(received, { matches_sj: false, actual_qty: 88, reason: "Kurang 2" });
        const before = await snapshot(ctx, counted);

        const failure = await incomingService.correct(counted.slug, correctionOf(counted, { matches_sj: false, actual_qty: 101, reason: "Lebih" }), SYSTEM_ACTOR).catch((error: unknown) => error);

        expect(failure).toMatchObject({ statusCode: 422, code: "VALIDATION_ERROR" });
        expect(await snapshot(ctx, counted)).toEqual(before);
        expect(before.lot.hold).toBe(88);
    });

    test("AC27, AB7: a replacement for another lot gives 422 and nothing changes", async () => {
        const ctx = await seedItemQcContext({ ordered: [100] });
        const created = await shipToQc(ctx, 100);
        const received = await receiveAtQc(ctx, created.slug, [{ qty: 40, batch: "B-1" }, { qty: 60, batch: "B-2" }]);
        const [first, second] = received.items![0]!.lots;
        const counted = (await incomingService.recordCounts(received.slug, {
            expected_version: received.version, expected_po_version: received.po.version, idempotency_key: crypto.randomUUID(),
            count_items: [{ lot_slug: first!.slug, expected_lot_version: first!.version, matches_sj: false, actual_qty: 40 }],
        }, SYSTEM_ACTOR)).incoming;
        const before = await snapshot(ctx, counted);

        const failure = await incomingService.correct(counted.slug, correctionOf(counted, { matches_sj: false, actual_qty: 60 }, { lot_slug: second!.slug, expected_lot_version: second!.version }), SYSTEM_ACTOR).catch((error: unknown) => error);

        expect(failure).toMatchObject({ statusCode: 422, code: "VALIDATION_ERROR", details: [{ path: ["count_items", 0, "lot_slug"] }] });
        expect(await snapshot(ctx, counted)).toEqual(before);
    });

    test("a stale replacement lot version gives 409 STALE_VERSION and nothing changes", async () => {
        const ctx = await seedItemQcContext({ ordered: [100] });
        const received = await receivedLot(ctx, 30, 30);
        const counted = await countOf(received, { matches_sj: false, actual_qty: 27, reason: "Kurang 3" });
        const before = await snapshot(ctx, counted);

        await expect(incomingService.correct(counted.slug, correctionOf(counted, { matches_sj: false, actual_qty: 28, reason: "Salah hitung" }, { expected_lot_version: lotOf(counted).version - 1 }), SYSTEM_ACTOR))
            .rejects.toMatchObject({ statusCode: 409, code: "STALE_VERSION" });
        expect(await snapshot(ctx, counted)).toEqual(before);
    });

    test("AC28: a lot with a decision keeps the downstream refusal and nothing changes", async () => {
        const ctx = await seedItemQcContext({ ordered: [100] });
        const received = await receivedLot(ctx, 30, 30);
        const counted = await countOf(received, { matches_sj: false, actual_qty: 27, reason: "Kurang 3" });
        const { incoming: decided } = await incomingService.recordDecisions(counted.slug, {
            expected_version: counted.version, idempotency_key: crypto.randomUUID(),
            decision_items: [{ lot_slug: lotOf(counted).slug, expected_lot_version: lotOf(counted).version, good_qty: 27, reject_qty: 0 }],
        }, SYSTEM_ACTOR);
        const before = await snapshot(ctx, decided);

        await expect(incomingService.correct(decided.slug, correctionOf(decided, { matches_sj: false, actual_qty: 28, reason: "Salah hitung" }), SYSTEM_ACTOR))
            .rejects.toMatchObject({ statusCode: 400, code: "QC_DOWNSTREAM_EXISTS" });
        expect(await snapshot(ctx, decided)).toEqual(before);
    });

    test("a replacement below the reference without a reason gives 422 on count_items.0.reason and changes nothing", async () => {
        const ctx = await seedItemQcContext({ ordered: [100] });
        const received = await receivedLot(ctx, 30, 30);
        const counted = await countOf(received, { matches_sj: false, actual_qty: 27, reason: "Kurang 3" });
        const before = await snapshot(ctx, counted);

        await expect(incomingService.correct(counted.slug, correctionOf(counted, { matches_sj: false, actual_qty: 28 }), SYSTEM_ACTOR))
            .rejects.toMatchObject({ statusCode: 422, code: "VALIDATION_ERROR", details: [{ path: ["count_items", 0, "reason"], message: "Alasan selisih wajib diisi" }] });
        expect(await snapshot(ctx, counted)).toEqual(before);
    });

    test("AB9: an identical replay returns the stored result; the same key with another replacement gets 409", async () => {
        const ctx = await seedItemQcContext({ ordered: [100] });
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
        const ctx = await seedItemQcContext({ ordered: [100] });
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
        const ctx = await seedItemQcContext({ ordered: [100] });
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

import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import { loadOperationalRmStock } from "../../../modules/application/forecast/internal/forecast.stock.shared.js";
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

beforeEach(cleanupQcIncoming);
afterEach(cleanupQcIncoming);

type Incoming = Awaited<ReturnType<typeof incomingService.receive>>["incoming"];

/** Receives the given batches of item 0 and counts the listed lots without a difference (several batches give an explicit actual_qty). */
const countedIncoming = async (ctx: QcContext, batches: number[], countBatches = batches.map((_qty, index) => index)): Promise<Incoming> => {
    const total = batches.reduce((sum, qty) => sum + qty, 0);
    const { incoming } = await incomingService.create(createInput(ctx, { items: [{ po_item_slug: ctx.po.po_item_slugs[0]!, sj_qty: total }] }), SYSTEM_ACTOR);
    await attachSjFile(incoming.slug);
    let current = (await incomingService.receive(incoming.slug, {
        expected_version: 1, expected_po_version: 1, idempotency_key: crypto.randomUUID(), received_on: jakartaDate(),
        items: batches.map((qty, index) => ({ po_item_slug: ctx.po.po_item_slugs[0]!, received_qty: qty, supplier_batch: `B-${index + 1}` })),
    }, SYSTEM_ACTOR)).incoming;
    const lots = lotsOf(current);
    const toCount = countBatches.map((index) => lots.find((lot) => lot.supplier_batch === `B-${index + 1}`)!);
    if (toCount.length > 0) {
        current = (await incomingService.recordCounts(incoming.slug, {
            expected_version: current.version, expected_po_version: current.po.version, idempotency_key: crypto.randomUUID(),
            count_items: toCount.map((lot) => ({
                lot_slug: lot.slug, expected_lot_version: lot.version,
                ...(batches.length === 1 ? { matches_sj: true } : { matches_sj: false, actual_qty: lot.received_qty, reason: "Hitung per batch" }),
            })),
        }, SYSTEM_ACTOR)).incoming;
    }
    return current;
};

const lotsOf = (incoming: Incoming) => incoming.items![0]!.lots;
const lotByBatch = (incoming: Incoming, batch: string) => lotsOf(incoming).find((lot) => lot.supplier_batch === batch)!;

const decide = (incoming: Incoming, rows: Array<{ batch: string; good: number; reject: number; reason?: string }>, key = crypto.randomUUID()) =>
    incomingService.recordDecisions(incoming.slug, {
        expected_version: incoming.version,
        idempotency_key: key,
        decision_items: rows.map((row) => {
            const lot = lotByBatch(incoming, row.batch);
            return {
                lot_slug: lot.slug, expected_lot_version: lot.version, good_qty: row.good, reject_qty: row.reject,
                ...(row.reason !== undefined && { reason: row.reason }),
            };
        }),
    }, SYSTEM_ACTOR);

describe("QC decisions per lot (QC-08, QC-09, QC-20, QC-25)", () => {
    test("received 100, consumption 5, GOOD 80, REJECT 10 leaves HOLD 5 and reconciles to 100", async () => {
        const ctx = await seedQcContext({ ordered: [100] });
        const counted = await countedIncoming(ctx, [100]);
        // Consumption 5 of the sample, written directly: the Goods Issue service is Q07.
        const lot = await prisma.qCLot.findUniqueOrThrow({ where: { slug: lotByBatch(counted, "B-1").slug } });
        await prisma.qCLot.update({ where: { id: lot.id }, data: { hold_qty: 95, issued_permanent_qty: 5 } });
        await prisma.rMStock.updateMany({ where: { rm_id: ctx.po.rm_ids[0]!, location_id: ctx.qcWarehouse.id, stock_condition: "HOLD" }, data: { qty: 95 } });
        const refreshed = await incomingService.detail(counted.slug, SYSTEM_ACTOR);

        const { incoming } = await decide(refreshed, [{ batch: "B-1", good: 80, reject: 10, reason: "Kemasan rusak" }]);
        const decided = lotByBatch(incoming, "B-1");
        expect(decided).toMatchObject({ good_qty: 80, reject_qty: 10, hold_qty: 5, permanent_issue_qty: 5, accepted_qty: 100, free_good_qty: 80 });
        expect(decided.good_qty + decided.reject_qty + decided.hold_qty + decided.permanent_issue_qty + decided.outstanding_loan_qty + decided.handed_over_qty).toBe(100);
        expect(decided.decisions[0]).toMatchObject({ good_qty: 80, reject_qty: 10, reason: "Kemasan rusak", reversed: false });
        // The rest of the lot stays HOLD; the sample did not release it (QC-08).
        expect(incoming.status).toBe("QUALITY_CHECK");
        const period = jakartaPeriod();
        expect(await balanceOf(ctx.po.rm_ids[0]!, ctx.qcWarehouse.id, "HOLD", period)).toBe(5);
        expect(await balanceOf(ctx.po.rm_ids[0]!, ctx.qcWarehouse.id, "GOOD", period)).toBe(80);
        expect(await balanceOf(ctx.po.rm_ids[0]!, ctx.qcWarehouse.id, "REJECT", period)).toBe(10);
        const movements = await prisma.stockMovement.findMany({ where: { entity_id: ctx.po.rm_ids[0]!, stock_condition: { in: ["GOOD", "REJECT"] } } });
        expect(new Set(movements.map((movement) => movement.posting_group_id)).size).toBe(1);

        // REJECT opens no supplier obligation and no claim (QC-20).
        const [coverage] = await loadSupplierCoverage(prisma, [ctx.po.po_id]);
        expect(coverage?.open_qty.toNumber()).toBe(0);
        expect(incoming.po.status).toBe("RECEIVED");
        expect(await prisma.purchaseReceiptQuantityCorrection.count({ where: { po_id: ctx.po.po_id } })).toBe(0);
        // GOOD in the QC warehouse is not operational stock (QC-25).
        const operational = await loadOperationalRmStock(prisma, [ctx.po.rm_ids[0]!], period.getUTCMonth() + 1, period.getUTCFullYear());
        expect(operational.get(ctx.po.rm_ids[0]!) ?? 0).toBe(0);
    });

    test("a counted lot is decided while another lot is still in QUANTITY_CHECK; an uncounted lot is refused", async () => {
        const ctx = await seedQcContext({ ordered: [100] });
        const counted = await countedIncoming(ctx, [40, 60], [0]);
        expect(counted.status).toBe("QUANTITY_CHECK");
        const { incoming } = await decide(counted, [{ batch: "B-1", good: 40, reject: 0 }]);
        expect(lotByBatch(incoming, "B-1")).toMatchObject({ good_qty: 40, hold_qty: 0 });
        expect(lotByBatch(incoming, "B-2")).toMatchObject({ hold_qty: 60, counted_at: null });
        expect(incoming.status).toBe("QUANTITY_CHECK");
        await expect(decide(incoming, [{ batch: "B-2", good: 10, reject: 0 }])).rejects.toMatchObject({ code: "QC_STATE_INVALID" });
    });

    test("a decision cannot exceed the free HOLD of the lot (QC-09)", async () => {
        const ctx = await seedQcContext({ ordered: [100] });
        const counted = await countedIncoming(ctx, [100]);
        await expect(decide(counted, [{ batch: "B-1", good: 90, reject: 11, reason: "Rusak" }])).rejects.toMatchObject({ code: "STOCK_INSUFFICIENT", statusCode: 400 });
        const { incoming } = await decide(counted, [{ batch: "B-1", good: 100, reject: 0 }]);
        expect(incoming.status).toBe("INSPECTION_COMPLETED");
        await expect(decide(incoming, [{ batch: "B-1", good: 1, reject: 0 }])).rejects.toMatchObject({ code: "STOCK_INSUFFICIENT" });
    });

    test("an identical retry replays; key reuse and stale versions are rejected (QC-22)", async () => {
        const ctx = await seedQcContext({ ordered: [100] });
        const counted = await countedIncoming(ctx, [100]);
        const key = crypto.randomUUID();
        const first = await decide(counted, [{ batch: "B-1", good: 50, reject: 0 }], key);
        const retry = await decide(counted, [{ batch: "B-1", good: 50, reject: 0 }], key);
        expect(retry.replayed).toBe(true);
        expect(await prisma.qCDecision.count({ where: { lot: { slug: lotByBatch(counted, "B-1").slug } } })).toBe(1);
        await expect(decide(counted, [{ batch: "B-1", good: 40, reject: 0 }], key)).rejects.toMatchObject({ code: "IDEMPOTENCY_CONFLICT" });
        await expect(decide(counted, [{ batch: "B-1", good: 10, reject: 0 }])).rejects.toMatchObject({ code: "STALE_VERSION" });
        expect(lotByBatch(first.incoming, "B-1").version).toBe(lotByBatch(counted, "B-1").version + 1);
    });
});

describe("QC decision correction (Q08 Langkah 4)", () => {
    test("a decision reversal moves GOOD and REJECT back to HOLD once", async () => {
        const ctx = await seedQcContext({ ordered: [100] });
        const counted = await countedIncoming(ctx, [100]);
        const decided = (await decide(counted, [{ batch: "B-1", good: 70, reject: 30, reason: "Rusak" }])).incoming;
        expect(decided.status).toBe("INSPECTION_COMPLETED");
        const decisionSlug = lotByBatch(decided, "B-1").decisions[0]!.slug;
        const input = { expected_version: decided.version, idempotency_key: crypto.randomUUID(), correction_kind: "DECISION" as const, source_event_slug: decisionSlug, reason: "Salah input" };
        const { incoming } = await incomingService.correct(decided.slug, input, SYSTEM_ACTOR);
        expect(lotByBatch(incoming, "B-1")).toMatchObject({ good_qty: 0, reject_qty: 0, hold_qty: 100 });
        expect(lotByBatch(incoming, "B-1").decisions[0]?.reversed).toBe(true);
        expect(incoming.status).toBe("QUALITY_CHECK");
        const period = jakartaPeriod();
        expect(await balanceOf(ctx.po.rm_ids[0]!, ctx.qcWarehouse.id, "HOLD", period)).toBe(100);
        expect(await balanceOf(ctx.po.rm_ids[0]!, ctx.qcWarehouse.id, "GOOD", period)).toBe(0);
        await expect(incomingService.correct(decided.slug, { ...input, idempotency_key: crypto.randomUUID(), expected_version: incoming.version }, SYSTEM_ACTOR))
            .rejects.toMatchObject({ code: "QC_STATE_INVALID" });
    });

    test("a handover allocation of the GOOD quantity blocks an unsafe decision reversal", async () => {
        const ctx = await seedQcContext({ ordered: [100] });
        const counted = await countedIncoming(ctx, [100]);
        const decided = (await decide(counted, [{ batch: "B-1", good: 100, reject: 0 }])).incoming;
        // An active handover reserves 30 GOOD (written directly: the handover service is Q09).
        await prisma.qCLot.update({ where: { slug: lotByBatch(decided, "B-1").slug }, data: { allocated_good_qty: 30 } });
        await expect(incomingService.correct(decided.slug, {
            expected_version: decided.version, idempotency_key: crypto.randomUUID(), correction_kind: "DECISION",
            source_event_slug: lotByBatch(decided, "B-1").decisions[0]!.slug, reason: "Salah input",
        }, SYSTEM_ACTOR)).rejects.toMatchObject({ code: "QC_DOWNSTREAM_EXISTS" });
        expect(await balanceOf(ctx.po.rm_ids[0]!, ctx.qcWarehouse.id, "GOOD", jakartaPeriod())).toBe(100);
    });
});

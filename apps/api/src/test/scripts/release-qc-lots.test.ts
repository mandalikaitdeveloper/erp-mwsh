import { afterAll, afterEach, beforeEach, describe, expect, test } from "bun:test";
import type { StockCondition } from "@prisma/client";
import { runRelease } from "../../../scripts/release-qc-lots.js";
import prisma from "../../config/prisma.js";
import { postQcLotStock } from "../../modules/application/qc/internal/qc-item-stock.shared.js";
import { applyRelease, planRelease } from "../../modules/application/qc/internal/release-step.shared.js";
import { holdLock, waitForLockWaiters } from "../fixtures/race.js";
import { cleanupRealQcLots, seedRealQcLot, type RealQcLot } from "../qc/internal/qc-lot.fixture.js";
import { TEST_SUPERADMIN_ID } from "../setup.js";

// The script `release:qc-lots` (main T24, AC23, AC5, AC24) on the item ledger. The per-lot rules of the step (quantity in the item unit,
// stock opname, QC role, short destination) have their own tests in `src/test/qc/internal/release-step.test.ts`; this file tests
// the script around them: the dry run writes nothing and tells what the apply does, the report text, the lots that are no candidate,
// and two runs at the same time. A lot is a real row (`seedRealQcLot`) with its GOOD posted at the destination, as a receive left it (BR5).
const TX = { maxWait: 20_000, timeout: 30_000 };
const SETUP = { actor: "release-qc-lots-test@test.local", reason: "release script test setup" };

const cleanup = async () => {
    await prisma.qCIncomingCorrection.deleteMany({ where: { incoming: { po: { supplier: { code: { startsWith: "PIQC-S-" } } } } } });
    await prisma.qCDecision.deleteMany({ where: { lot: { incoming: { po: { supplier: { code: { startsWith: "PIQC-S-" } } } } } } });
    await prisma.qCAuditEvent.deleteMany({ where: { incoming: { po: { supplier: { code: { startsWith: "PIQC-S-" } } } } } });
    await cleanupRealQcLots();
};
beforeEach(cleanup);
afterEach(cleanup);
afterAll(cleanup);

const seedDirectLot = async (input: { qty: number }): Promise<RealQcLot> => {
    const lot = await seedRealQcLot(input);
    await prisma.$transaction((tx) => postQcLotStock(tx, [{ lot_id: lot.lot_id, warehouse_id: lot.destination_warehouse_id, stock_condition: "GOOD", delta: input.qty }], SETUP), TX);
    await prisma.qCLot.update({ where: { id: lot.lot_id }, data: { stock_place: "DESTINATION" } });
    return lot;
};
const balanceOf = async (lot: RealQcLot, warehouseId: string, condition: StockCondition): Promise<number> =>
    Number((await prisma.itemStockBalance.findFirst({ where: { item_id: lot.item_id, warehouse_id: warehouseId, stock_condition: condition } }))?.qty ?? 0);
const goodAtDestination = (lot: RealQcLot) => balanceOf(lot, lot.destination_warehouse_id, "GOOD");
const holdAtQc = (lot: RealQcLot) => balanceOf(lot, lot.qc_warehouse_id, "HOLD");
const events = () => prisma.qCAuditEvent.findMany({ where: { event_type: "LOT_PLACE_DECIDED" } });
const placeOf = async (lot: RealQcLot) => (await prisma.qCLot.findUniqueOrThrow({ where: { id: lot.lot_id }, select: { stock_place: true } })).stock_place;
const brief = (rows: Awaited<ReturnType<typeof planRelease>>) => rows.map(({ qty, result, reason }) => ({ qty, result, reason }));

/** A decision row as QC left it, inserted directly: the lot has an active decision (BR5), so it is no candidate. */
const decide = (lot: RealQcLot) => prisma.qCDecision.create({ data: {
    slug: `rql-dec-${crypto.randomUUID().slice(0, 8)}`, incoming_id: lot.incoming_id, lot_id: lot.lot_id, good_qty: 50, reject_qty: 10, posting_group_id: crypto.randomUUID(),
    reason: "Release script test", occurred_on: new Date(), created_by: SETUP.actor, created_by_id: "release-qc-lots-test",
} });

/** Runs both modes. The dry run must write nothing and tell exactly what the apply does. */
const release = async () => {
    const snapshot = async () => [
        await prisma.itemStockMovement.count(), await prisma.qCAuditEvent.count(),
        (await prisma.qCLot.findMany({ orderBy: { id: "asc" }, select: { stock_place: true, version: true } })),
        await prisma.itemStockBalance.findMany({ orderBy: { id: "asc" } }),
    ];
    const before = await snapshot();
    const plan = await planRelease(prisma);
    await runRelease({ apply: false });
    expect(await snapshot()).toEqual(before);
    const done = await applyRelease(prisma, plan);
    expect(brief(done)).toEqual(brief(plan));
    return brief(done);
};

describe("a lot without an active decision", () => {
    test("AC23: the lot leaves its destination and becomes HOLD in Gudang QC in one group of two movements; a second run moves nothing", async () => {
        const lot = await seedDirectLot({ qty: 60 });

        expect(await release()).toEqual([{ qty: 60, result: "MOVED", reason: null }]);

        expect([await goodAtDestination(lot), await holdAtQc(lot), await placeOf(lot)]).toEqual([0, 60, "QC_WAREHOUSE"]);
        const [event] = await events();
        expect(event).toMatchObject({ lot_id: lot.lot_id, payload: { result: "MOVED", qty: "60.00" } });
        expect(await prisma.itemStockMovement.count({ where: { posting_group_id: event!.posting_group_id! } })).toBe(2);

        expect(await release()).toEqual([]);
        expect([await goodAtDestination(lot), await holdAtQc(lot), (await events()).length]).toEqual([0, 60, 1]);
    });

    test("a lot whose decision was corrected is a candidate again", async () => {
        const lot = await seedDirectLot({ qty: 60 });
        const decision = await decide(lot);
        await prisma.qCIncomingCorrection.create({ data: {
            slug: `rql-cor-${crypto.randomUUID().slice(0, 8)}`, incoming_id: lot.incoming_id, kind: "DECISION", decision_id: decision.id, reason: "Salah catat",
            occurred_on: new Date(), created_by: SETUP.actor, created_by_id: "release-qc-lots-test",
        } });

        expect(await release()).toEqual([{ qty: 60, result: "MOVED", reason: null }]);

        expect([await goodAtDestination(lot), await holdAtQc(lot)]).toEqual([0, 60]);
    });

    test("AC5: a lot with an active decision stays, without an event", async () => {
        const lot = await seedDirectLot({ qty: 60 });
        await decide(lot);

        expect(await release()).toEqual([]);

        expect([await goodAtDestination(lot), await holdAtQc(lot), await placeOf(lot), (await events()).length]).toEqual([60, 0, "DESTINATION", 0]);
    });

    test("a lot that QC decided between the read and the move keeps the direct flow", async () => {
        const lot = await seedDirectLot({ qty: 60 });
        const plan = await planRelease(prisma);
        await decide(lot);

        expect(await applyRelease(prisma, plan)).toEqual([]);

        expect([await goodAtDestination(lot), await placeOf(lot)]).toEqual([60, "DESTINATION"]);
    });
});

describe("a lot that keeps the direct flow (BR22)", () => {
    test("AC24: its destination holds less; the result is final, also when the stock comes back", async () => {
        const lot = await seedDirectLot({ qty: 60 });
        await prisma.$transaction((tx) => postQcLotStock(tx, [{ lot_id: lot.lot_id, warehouse_id: lot.destination_warehouse_id, stock_condition: "GOOD", delta: -30 }], SETUP), TX);

        const SHORT = { result: "KEPT" as const, reason: "Stok gudang tujuan kurang dari jumlah lot" };
        expect(await release()).toEqual([{ qty: 60, ...SHORT }]);
        expect([await goodAtDestination(lot), await holdAtQc(lot), await placeOf(lot)]).toEqual([30, 0, "DESTINATION"]);
        expect((await events())[0]).toMatchObject({ posting_group_id: null, payload: SHORT });

        await prisma.$transaction((tx) => postQcLotStock(tx, [{ lot_id: lot.lot_id, warehouse_id: lot.destination_warehouse_id, stock_condition: "GOOD", delta: 570 }], SETUP), TX);
        expect(await release()).toEqual([]);
        expect([await goodAtDestination(lot), await placeOf(lot)]).toEqual([600, "DESTINATION"]);
    });
});

describe("a lot that waits for a later run", () => {
    test("its destination is under stock opname: no event, and a run after the opname moves it", async () => {
        const lot = await seedDirectLot({ qty: 60 });
        const hash = "f".repeat(64);
        await prisma.stockOpname.create({ data: {
            slug: `so-${crypto.randomUUID().slice(0, 8)}`, document_number: `SO-9997-${crypto.randomUUID().slice(0, 8)}`, warehouse_id: lot.destination_warehouse_id,
            stock_domain: "LEGACY", status: "COUNTING", scheduled_on: new Date("2026-12-01T00:00:00.000Z"), stock_period: new Date("2026-12-01T00:00:00.000Z"),
            count_month: new Date("2026-12-01T00:00:00.000Z"), tolerance_pct: 0, pic_account_id: TEST_SUPERADMIN_ID, created_by_id: TEST_SUPERADMIN_ID,
            create_idempotency_key: crypto.randomUUID(), create_request_hash: hash,
        } });
        try {
            expect(await release()).toEqual([{ qty: 60, result: "WAITING", reason: expect.stringContaining("sedang stock opname") }]);
            expect([await goodAtDestination(lot), (await events()).length]).toEqual([60, 0]);
        } finally {
            await prisma.stockOpname.deleteMany({ where: { create_request_hash: hash } });
        }

        expect(await release()).toEqual([{ qty: 60, result: "MOVED", reason: null }]);
    });
});

describe("two runs at the same time", () => {
    test("two applies move the lot once", async () => {
        const lot = await seedDirectLot({ qty: 60 });
        const plan = await planRelease(prisma);
        const held = await holdLock(async (tx) => { await tx.$queryRaw`SELECT id FROM qc_incomings WHERE id = ${lot.incoming_id}::uuid FOR UPDATE`; });
        const running = Promise.all([applyRelease(prisma, plan), applyRelease(prisma, plan)]);
        await waitForLockWaiters(2);
        await held.release();

        const runs = await running;

        expect(runs.map((rows) => rows.length).sort()).toEqual([0, 1]);
        expect([await goodAtDestination(lot), await holdAtQc(lot), (await events()).length]).toEqual([0, 60, 1]);
    });
});

describe("the report", () => {
    test("names each lot with its reason, and the GOOD lots in Gudang QC without a destination", async () => {
        const lot = await seedDirectLot({ qty: 60 });
        await prisma.$transaction((tx) => postQcLotStock(tx, [{ lot_id: lot.lot_id, warehouse_id: lot.destination_warehouse_id, stock_condition: "GOOD", delta: -30 }], SETUP), TX);
        const { lot_code } = await prisma.qCLot.findUniqueOrThrow({ where: { id: lot.lot_id }, select: { lot_code: true } });

        const report = await runRelease({ apply: false });

        expect(report[0]).toBe("DRY RUN");
        expect(report.find((text) => text.includes(lot_code))).toContain("Stok gudang tujuan kurang dari jumlah lot");
        expect(report).toContain("GOOD di Gudang QC tanpa gudang tujuan: 0 lot");
        expect(report).toContain("No row written. Re-run with --apply to write.");

        await prisma.qCLot.update({ where: { id: lot.lot_id }, data: { stock_place: "QC_WAREHOUSE", destination_warehouse_id: null, good_qty: 60, hold_qty: 0 } });
        const orphans = await runRelease({ apply: true });
        expect(orphans[0]).toBe("APPLY");
        expect(orphans).toContain(`  ${lot_code}  60`);
        expect(orphans).toContain("GOOD di Gudang QC tanpa gudang tujuan: 1 lot");
    });
});

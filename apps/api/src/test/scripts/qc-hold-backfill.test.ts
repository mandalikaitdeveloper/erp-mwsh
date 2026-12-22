import { afterAll, afterEach, beforeEach, describe, expect, test } from "bun:test";
import type { StockCondition } from "@prisma/client";
import { runHoldBackfill, type HoldBackfillRow } from "../../../scripts/qc-hold-backfill.js";
import prisma from "../../config/prisma.js";
import { stockRequestHash } from "../../lib/stock-lock.js";
import { postQcLotStock } from "../../modules/application/qc/internal/qc-item-stock.shared.js";
import { holdLock, waitForLockWaiters } from "../fixtures/race.js";
import { cleanupRealQcLots, seedRealQcLot, type RealQcLot } from "../qc/internal/qc-lot.fixture.js";
import { TEST_SUPERADMIN_ID } from "../setup.js";

// T10 of docs/plans/2026-12-21-back-merge-qc-final-decision.md: BR14 and AC10, the one-off HOLD move of `scripts/qc-hold-backfill.ts`.
// A staging lot with no quality_status, an accepted quantity, and GOOD left (an "undecided" lot of the staging flow) moves its GOOD to
// HOLD in Gudang QC: lot counters and the item ledger change in one transaction, under the lot lock. A lot with a downstream
// value is listed and not moved. The lots are real rows (`seedRealQcLot`); the GOOD of each lot is posted through the adapter.
const TX = { maxWait: 20_000, timeout: 30_000 };
const OPNAME_HASH = "c".repeat(64);
const SETUP = { actor: "qc-hold-backfill-test@test.local", reason: "qc hold backfill test setup" };
const API_DIR = new URL("../../../", import.meta.url).pathname;

const cleanup = async () => {
    await prisma.stockOpname.deleteMany({ where: { create_request_hash: OPNAME_HASH } });
    await cleanupRealQcLots();
};
beforeEach(cleanup);
afterEach(cleanup);
afterAll(cleanup);

type Downstream = { issued_permanent_qty?: number; loan_outstanding_qty?: number; handed_over_qty?: number; allocated_good_qty?: number; reject_qty?: number };

/**
 * A lot as the staging flow left it: counted, no decision, no quality_status, the whole accepted quantity GOOD in Gudang QC.
 * A downstream value takes its share out of GOOD (the balance CHECK keeps the sum equal to the accepted quantity).
 * `qty` is in the line unit, `ratio` the frozen factor to the item unit.
 */
const seedUndecided = async (input: { qty?: number; ratio?: number; downstream?: Downstream } = {}): Promise<RealQcLot> => {
    const qty = input.qty ?? 10;
    const lot = await seedRealQcLot({ qty, ...(input.ratio !== undefined && { ratio: input.ratio }) });
    const downstream = input.downstream ?? {};
    // allocated_good_qty is a part of GOOD (qc_lots_allocation_check), not a share beside it (qc_lots_balance_check).
    const { allocated_good_qty: _allocated, ...shares } = downstream;
    const taken = Object.values(shares).reduce((sum, value) => sum + value, 0);
    await prisma.qCLot.update({
        where: { id: lot.lot_id },
        data: { hold_qty: 0, good_qty: qty - taken, quality_status: null, stock_place: "QC_WAREHOUSE", ...downstream },
    });
    await prisma.$transaction(
        (tx) => postQcLotStock(tx, [{ lot_id: lot.lot_id, warehouse_id: lot.qc_warehouse_id, stock_condition: "GOOD", delta: qty }], SETUP),
        TX,
    );
    return lot;
};

const ledgerAtQc = async (lot: RealQcLot, condition: StockCondition): Promise<number> =>
    Number((await prisma.itemStockBalance.findFirst({ where: { item_id: lot.item_id, warehouse_id: lot.qc_warehouse_id, stock_condition: condition } }))?.qty ?? 0);
const movementsOf = (lot: RealQcLot) => prisma.itemStockMovement.findMany({ where: { item_id: lot.item_id }, orderBy: { id: "asc" } });
const lotOf = async (lot: RealQcLot) => {
    const row = await prisma.qCLot.findUniqueOrThrow({ where: { id: lot.lot_id } });
    return { good: row.good_qty.toNumber(), hold: row.hold_qty.toNumber(), version: row.version, quality_status: row.quality_status };
};
const brief = (rows: HoldBackfillRow[]) => rows.map(({ result, qty }) => ({ result, qty }));

const freeze = (warehouseId: string) => prisma.stockOpname.create({
    data: {
        slug: `so-${crypto.randomUUID().slice(0, 8)}`, document_number: `SO-9997-${crypto.randomUUID().slice(0, 8)}`, warehouse_id: warehouseId, stock_domain: "LEGACY", status: "COUNTING",
        scheduled_on: new Date("2026-12-01T00:00:00.000Z"), stock_period: new Date("2026-12-01T00:00:00.000Z"), count_month: new Date("2026-12-01T00:00:00.000Z"),
        tolerance_pct: 0, pic_account_id: TEST_SUPERADMIN_ID, created_by_id: TEST_SUPERADMIN_ID, create_idempotency_key: crypto.randomUUID(), create_request_hash: OPNAME_HASH,
    },
});

describe("AC10 / BR14: an undecided lot with no downstream moves its GOOD to HOLD in Gudang QC", () => {
    test("good 10 → good 0, hold 10, GOOD −10 and HOLD +10 once; a second run posts nothing", async () => {
        const lot = await seedUndecided({ qty: 10 });
        const before = await lotOf(lot);
        const setupMovements = (await movementsOf(lot)).length;

        const first = await runHoldBackfill(prisma);

        expect(brief(first.rows)).toEqual([{ result: "MOVED", qty: 10 }]);
        expect(first.listed).toBe(0);
        expect(await lotOf(lot)).toEqual({ good: 0, hold: 10, version: before.version + 1, quality_status: null });
        expect([await ledgerAtQc(lot, "GOOD"), await ledgerAtQc(lot, "HOLD")]).toEqual([0, 10]);
        const posted = (await movementsOf(lot)).slice(setupMovements);
        expect(posted.map((row) => [row.stock_condition, row.qty_after.toNumber() - row.qty_before.toNumber()]).sort()).toEqual([["GOOD", -10], ["HOLD", 10]]);
        expect(new Set(posted.map((row) => row.posting_group_id)).size).toBe(1);

        const second = await runHoldBackfill(prisma);

        expect(second.rows).toEqual([]);
        expect(second.listed).toBe(0);
        expect((await movementsOf(lot)).length).toBe(setupMovements + 2);
        expect(await lotOf(lot)).toEqual({ good: 0, hold: 10, version: before.version + 1, quality_status: null });
    });

    test("the ledger posts under scope qc-hold-backfill: the GOOD movement keys the lot id, both carry the request hash of lot and quantity (S11)", async () => {
        const lot = await seedUndecided({ qty: 10 });
        const setupMovements = (await movementsOf(lot)).length;

        await runHoldBackfill(prisma);

        // The ledger writes the keys in its own order; the test orders them by condition.
        const posted = (await movementsOf(lot)).slice(setupMovements).sort((a, b) => a.stock_condition.localeCompare(b.stock_condition));
        const hash = stockRequestHash({ lot_id: lot.lot_id, quantity: "10.00" });
        expect(posted.map((row) => [row.stock_condition, row.idempotency_scope, row.request_hash])).toEqual([
            ["GOOD", "qc-hold-backfill", hash],
            ["HOLD", "qc-hold-backfill", hash],
        ]);
        expect(posted.find((row) => row.stock_condition === "GOOD")!.idempotency_key).toBe(lot.lot_id);
        const holdKey = posted.find((row) => row.stock_condition === "HOLD")!.idempotency_key;
        expect(holdKey).not.toBeNull();
        expect(holdKey).not.toBe(lot.lot_id);
    });

    test("the ledger moves the quantity in the item unit: a lot of 10 with factor 2 moves 20", async () => {
        const lot = await seedUndecided({ qty: 10, ratio: 2 });

        await runHoldBackfill(prisma);

        expect(await lotOf(lot)).toMatchObject({ good: 0, hold: 10 });
        expect([await ledgerAtQc(lot, "GOOD"), await ledgerAtQc(lot, "HOLD")]).toEqual([0, 20]);
    });

    test("a lot with a quality status, or without an accepted quantity or GOOD, is not a candidate", async () => {
        const decided = await seedUndecided({ qty: 10 });
        await prisma.$executeRaw`UPDATE qc_lots SET quality_status = 'RELEASE' WHERE id = ${decided.lot_id}::uuid`;
        const alreadyHold = await seedUndecided({ qty: 10 });
        await prisma.qCLot.update({ where: { id: alreadyHold.lot_id }, data: { good_qty: 0, hold_qty: 10 } });

        const run = await runHoldBackfill(prisma);

        expect(run.rows).toEqual([]);
        expect(run.listed).toBe(0);
        expect(await lotOf(decided)).toMatchObject({ good: 10, hold: 0 });
        expect(await lotOf(alreadyHold)).toMatchObject({ good: 0, hold: 10 });
    });
});

describe("BR14 / BE-SEC-02: only a lot whose stock sits in Gudang QC is a candidate", () => {
    test("a DESTINATION (DIRECT) undecided lot is not moved, posts no movement, and is not on the report", async () => {
        const lot = await seedUndecided({ qty: 10 });
        await prisma.qCLot.update({ where: { id: lot.lot_id }, data: { stock_place: "DESTINATION" } });
        const before = await lotOf(lot);
        const setupMovements = (await movementsOf(lot)).length;

        const run = await runHoldBackfill(prisma);

        expect(run.rows).toEqual([]);
        expect(run.listed).toBe(0);
        expect(await lotOf(lot)).toEqual(before);
        expect((await movementsOf(lot)).length).toBe(setupMovements);
    });
});

describe("BR14: a lot with a downstream value is listed and not moved", () => {
    // [field, value, GOOD left]: allocation reserves a part of GOOD, the other four take their share out of it.
    const CASES: Array<[string, Downstream, number]> = [
        ["issued_permanent_qty", { issued_permanent_qty: 2 }, 8],
        ["loan_outstanding_qty", { loan_outstanding_qty: 2 }, 8],
        ["handed_over_qty", { handed_over_qty: 2 }, 8],
        ["allocated_good_qty", { allocated_good_qty: 2 }, 10],
        ["reject_qty", { reject_qty: 2 }, 8],
    ];

    test.each(CASES)("AC10: %s above 0 lists the lot, moves nothing for it, and counts it as listed", async (_name, downstream, goodLeft) => {
        const lot = await seedUndecided({ qty: 10, downstream });
        const before = await lotOf(lot);
        const setupMovements = (await movementsOf(lot)).length;

        const run = await runHoldBackfill(prisma);

        expect(brief(run.rows)).toEqual([{ result: "LISTED", qty: goodLeft }]);
        expect(run.rows[0]!.lot_code).toStartWith("LOT-QRL-");
        expect(run.listed).toBe(1);
        expect(await lotOf(lot)).toEqual(before);
        expect((await movementsOf(lot)).length).toBe(setupMovements);
    });

    test("an eligible lot beside a listed lot still moves; the listed lot stays", async () => {
        const eligible = await seedUndecided({ qty: 10 });
        const blocked = await seedUndecided({ qty: 10, downstream: { issued_permanent_qty: 2 } });

        const run = await runHoldBackfill(prisma);

        expect(run.rows.map((row) => row.result).sort()).toEqual(["LISTED", "MOVED"]);
        expect(run.listed).toBe(1);
        expect(await lotOf(eligible)).toMatchObject({ good: 0, hold: 10 });
        expect(await lotOf(blocked)).toMatchObject({ good: 8, hold: 0 });
    });
});

describe("BR14 / F5: a frozen Warehouse lists the lot and rolls the transaction back", () => {
    test("a Gudang QC under stock opname lists the lot with the opname message; after the opname the next run moves it", async () => {
        const lot = await seedUndecided({ qty: 10 });
        const before = await lotOf(lot);
        const setupMovements = (await movementsOf(lot)).length;
        const opname = await freeze(lot.qc_warehouse_id);

        const frozen = await runHoldBackfill(prisma);

        expect(brief(frozen.rows)).toEqual([{ result: "LISTED", qty: 10 }]);
        expect(frozen.rows[0]!.reason).toContain("sedang stock opname");
        expect(frozen.listed).toBe(1);
        expect(await lotOf(lot)).toEqual(before);
        expect((await movementsOf(lot)).length).toBe(setupMovements);

        await prisma.stockOpname.update({ where: { id: opname.id }, data: { status: "CANCELLED" } });
        const later = await runHoldBackfill(prisma);

        expect(brief(later.rows)).toEqual([{ result: "MOVED", qty: 10 }]);
        expect(await lotOf(lot)).toMatchObject({ good: 0, hold: 10 });
    });

    test("GOOD at Gudang QC that is lower than the lot lists it (STOCK_INSUFFICIENT) and changes no counter", async () => {
        const lot = await seedUndecided({ qty: 10 });
        await prisma.itemStockBalance.updateMany({ where: { item_id: lot.item_id, warehouse_id: lot.qc_warehouse_id, stock_condition: "GOOD" }, data: { qty: 4 } });
        const before = await lotOf(lot);

        const run = await runHoldBackfill(prisma);

        expect(brief(run.rows)).toEqual([{ result: "LISTED", qty: 10 }]);
        expect(run.listed).toBe(1);
        expect(await lotOf(lot)).toEqual(before);
    });
});

describe("BR14 / T07: two concurrent runs move each lot once (lot FOR UPDATE, then the predicate is read again)", () => {
    test("a held lot lock: both runs wait; after the release one run moves the lot and the other finds nothing to move", async () => {
        const lot = await seedUndecided({ qty: 10 });
        const setupMovements = (await movementsOf(lot)).length;
        const holder = await holdLock(async (tx) => {
            await tx.$queryRaw`SELECT id FROM qc_lots WHERE id = ${lot.lot_id}::uuid FOR UPDATE`;
        });
        const runs: Array<Awaited<ReturnType<typeof runHoldBackfill>>> = [];
        const started = [runHoldBackfill(prisma), runHoldBackfill(prisma)].map((run) => run.then((result) => { runs.push(result); }));
        // One run waits for the lot, the other for the Incoming that the first run holds.
        await waitForLockWaiters(2);

        await holder.release();
        await Promise.all(started);

        expect(runs.flatMap((run) => run.rows).map((row) => row.result)).toEqual(["MOVED"]);
        expect(runs.map((run) => run.listed)).toEqual([0, 0]);
        expect(await lotOf(lot)).toMatchObject({ good: 0, hold: 10 });
        expect([await ledgerAtQc(lot, "GOOD"), await ledgerAtQc(lot, "HOLD")]).toEqual([0, 10]);
        expect((await movementsOf(lot)).length).toBe(setupMovements + 2);
    });
});

describe("the script process: exit code 1 when a lot is listed", () => {
    const run = async () => {
        const child = Bun.spawn(["bun", "scripts/qc-hold-backfill.ts"], { cwd: API_DIR, env: { ...process.env, NODE_ENV: "test" }, stdout: "pipe", stderr: "pipe" });
        const [stdout, exitCode] = await Promise.all([new Response(child.stdout).text(), child.exited]);
        return { stdout, exitCode };
    };

    test("a listed lot: exit 1 and the lot is on the report", async () => {
        const lot = await seedUndecided({ qty: 10, downstream: { issued_permanent_qty: 2 } });
        const result = await run();
        expect(result.exitCode).toBe(1);
        expect(result.stdout).toContain("Dilewati, putuskan manual: 1 lot");
        const row = await prisma.qCLot.findUniqueOrThrow({ where: { id: lot.lot_id }, select: { lot_code: true } });
        expect(result.stdout).toContain(row.lot_code);
    });

    test("every lot moved: exit 0, and the lot has moved", async () => {
        const lot = await seedUndecided({ qty: 10 });
        const result = await run();
        expect(result.exitCode).toBe(0);
        expect(result.stdout).toContain("Dipindah ke HOLD: 1 lot");
        expect(await lotOf(lot)).toMatchObject({ good: 0, hold: 10 });
    });
});

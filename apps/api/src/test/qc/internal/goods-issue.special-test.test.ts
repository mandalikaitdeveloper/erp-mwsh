import { afterAll, afterEach, beforeEach, describe, expect, spyOn, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import { legacyStockMovement } from "../../fixtures/legacy-rows.js";
import * as s3Lib from "../../../lib/s3.js";
import type { DecideIncomingInput } from "../../../modules/application/qc/incoming/incoming.decision.service.js";
import * as incomingService from "../../../modules/application/qc/incoming/incoming.service.js";
import { postQcLotStock, postQcReceiptRows } from "../../../modules/application/qc/internal/qc-item-stock.shared.js";
import * as samplingStandardService from "../../../modules/application/qc/sampling-standard/sampling-standard.service.js";
import { checkItem, decisionBody, specialTestItem, type SpecialTestItem } from "../incoming/incoming.decision-body.fixture.js";
import { SYSTEM_ACTOR } from "../incoming/incoming.fixture.js";
import { cleanupPlanIncoming, countedLot, pcsItem, publishNamedVersion, seedPlanIncoming, type SeededPlanIncoming } from "../incoming/incoming.sampling-plan.fixture.js";
import { connectTestClient } from "../sampling-standard/sampling-standard.fixture.js";

// T5 of docs/plans/2026-12-22-back-merge-qc-incoming-special-test.md (back-merge BR2, AC2, AC3, AB3; T07, L381): the destroyed units
// of a destructive special test leave HOLD in Gudang QC on the item ledger (item_stock_balances, item_stock_movements), never on
// stock_movements. The lot is a counted PCS lot of 1.000 in Gudang QC. "Uji Khusus AQL 1,0" (Level S2) gives n 13, so one
// destructive test destroys 13 units. AC2 and AC3 of the plan name 3 units; the plan of this lot gives 13, the rule is the same.

const observer = await connectTestClient();
const put = spyOn(s3Lib, "putObject").mockImplementation(async () => {});
const del = spyOn(s3Lib, "deleteObject").mockImplementation(async () => {});
afterAll(async () => {
    put.mockRestore();
    del.mockRestore();
    await observer.end();
});
beforeEach(async () => {
    await cleanupPlanIncoming();
    put.mockReset().mockImplementation(async () => {});
    del.mockReset().mockImplementation(async () => {});
});
afterEach(cleanupPlanIncoming);

const TX = { maxWait: 20_000, timeout: 30_000 };
const STOCK_CONTEXT = { actor: "special-test-ledger@test.local", reason: "special test ledger test" };

/**
 * Lots of 1.000 of one item in Gudang QC with the versions of the special test suites. `hold` is the HOLD that the item ledger holds
 * in Gudang QC; the lots keep their HOLD of 1.000 each.
 */
const seedDestructiveLots = async (input: { lots?: number; hold: number }): Promise<SeededPlanIncoming> => {
    await publishNamedVersion(observer, 1, { name: "Umum AQL 4,0", aql: 4 });
    const special = await publishNamedVersion(observer, 2, { name: "Uji Khusus AQL 1,0", aql: 1, default_level: "S2" });
    const { version } = await samplingStandardService.detail(special.slug);
    await samplingStandardService.setSpecialDefault(special.slug, { expected_version: version, idempotency_key: crypto.randomUUID() }, SYSTEM_ACTOR);
    const seeded = await seedPlanIncoming([pcsItem(...Array.from({ length: input.lots ?? 1 }, () => countedLot("1000")))], { coverage_rule: "COUNT" });
    await prisma.qCIncoming.update({ where: { id: seeded.id }, data: { coverage_rule: "DIRECT" } });
    await prisma.qCLot.updateMany({ where: { incoming_id: seeded.id }, data: { stock_place: "QC_WAREHOUSE" } });
    await prisma.$transaction((tx) => postQcReceiptRows(tx, [{ lot_id: seeded.lot_ids[0]!, warehouse_id: seeded.qc_warehouse_id, stock_condition: "HOLD", delta: input.hold }], STOCK_CONTEXT), TX);
    return seeded;
};

/**
 * Cek ulang of lot `lot` with one destructive "Uji Bocor" (13 units, no issue: a test at Re is refused as a new sample, full-inspection BR15)
 * and a reason (BR15), on a fresh detail read.
 */
const destructiveCheckOf = async (seeded: SeededPlanIncoming, lot = 0): Promise<DecideIncomingInput> => {
    const view = await incomingService.detail(seeded.slug, SYSTEM_ACTOR);
    const row = view.items!.flatMap((item) => item.lots).find((candidate) => candidate.slug === seeded.lot_slugs[lot])!;
    const test: SpecialTestItem = specialTestItem(row.special_plan!.plan_key, { name: "Uji Bocor", destructive: true, defects: [] });
    return decisionBody(view, [checkItem(row, { result: "RECHECK", special_tests: [test], deviation_reason: "Sampel salah ambil" })]);
};

const holdInQc = async (seeded: SeededPlanIncoming): Promise<number> => {
    const row = await prisma.itemStockBalance.findFirst({ where: { item_id: seeded.item_ids[0]!, warehouse_id: seeded.qc_warehouse_id, stock_condition: "HOLD" } });
    return Number(row?.qty ?? 0);
};
const itemMovements = (seeded: SeededPlanIncoming) =>
    prisma.itemStockMovement.findMany({ where: { item_id: seeded.item_ids[0]! }, orderBy: { created_at: "asc" }, select: { stock_condition: true, movement_type: true, qty: true, qty_before: true, qty_after: true, warehouse_id: true } });
/** Everything that a refused check must leave as it was. */
const stateOf = async (seeded: SeededPlanIncoming) => ({
    lots: await prisma.qCLot.findMany({ where: { incoming_id: seeded.id }, orderBy: { id: "asc" }, select: { hold_qty: true, issued_permanent_qty: true, special_sample_qty: true, version: true } }),
    decisions: await prisma.qCDecision.count({ where: { lot_id: { in: seeded.lot_ids } } }),
    issues: await prisma.qCIssue.count({ where: { items: { some: { lot_id: { in: seeded.lot_ids } } } } }),
    hold: await holdInQc(seeded),
    movements: (await itemMovements(seeded)).length,
    legacy_movements: await legacyStockMovement.count(),
});

describe("the destroyed units of a destructive special test post on the item ledger (back-merge BR2)", () => {
    test("AC2: a check that destroys 13 units of a lot with 1.000 HOLD leaves 987 HOLD in item_stock_balances, one item movement of -13, and no legacy stock movement row", async () => {
        const seeded = await seedDestructiveLots({ hold: 1000 });
        const stockMovementsBefore = await legacyStockMovement.count();

        await incomingService.recordDecisions(seeded.slug, await destructiveCheckOf(seeded), SYSTEM_ACTOR);

        expect(await holdInQc(seeded)).toBe(987);
        const movements = await itemMovements(seeded);
        // The receipt row of the fixture (0 to 1.000), then the Goods Issue of the destroyed units (1.000 to 987), both HOLD in Gudang
        // QC. The ledger stores a positive qty; qty_before and qty_after give the direction.
        expect(movements.map((row) => [row.stock_condition, Number(row.qty), Number(row.qty_before), Number(row.qty_after), row.warehouse_id])).toEqual([
            ["HOLD", 1000, 0, 1000, seeded.qc_warehouse_id],
            ["HOLD", 13, 1000, 987, seeded.qc_warehouse_id],
        ]);
        expect(movements[1]!.movement_type).not.toBe(movements[0]!.movement_type);
        expect(await legacyStockMovement.count()).toBe(stockMovementsBefore);
        const lot = await prisma.qCLot.findUniqueOrThrow({ where: { id: seeded.lot_ids[0]! } });
        expect({ hold: Number(lot.hold_qty), special: Number(lot.special_sample_qty) }).toEqual({ hold: 987, special: 13 });
    });

    test("AC3, AB3: with 2 HOLD left in the item ledger, the check that destroys 13 units is refused; no lot, decision, issue, or stock row changes", async () => {
        const seeded = await seedDestructiveLots({ hold: 2 });
        const before = await stateOf(seeded);

        const refused = await incomingService.recordDecisions(seeded.slug, await destructiveCheckOf(seeded), SYSTEM_ACTOR).then(() => null, (error: unknown) => error);

        expect(refused).toMatchObject({ statusCode: 400, code: "STOCK_INSUFFICIENT" });
        expect(await stateOf(seeded)).toEqual(before);
    });
});

describe("a held lock on the item HOLD balance (T07, L381)", () => {
    test("the check waits for another HOLD posting of the item, then sees its HOLD: 20 - 10 leaves 10, so 13 destroyed units are refused", async () => {
        const seeded = await seedDestructiveLots({ lots: 2, hold: 20 });
        const request = await destructiveCheckOf(seeded, 0);
        let release!: () => void;
        const gate = new Promise<void>((resolve) => { release = resolve; });
        let posted!: () => void;
        const holding = new Promise<void>((resolve) => { posted = resolve; });
        // Another writer of the item ledger: a HOLD movement of -10 of lot 2 holds the HOLD balance row until the gate opens.
        const writer = prisma.$transaction(async (tx) => {
            await postQcLotStock(tx, [{ lot_id: seeded.lot_ids[1]!, warehouse_id: seeded.qc_warehouse_id, stock_condition: "HOLD", delta: -10 }], STOCK_CONTEXT);
            posted();
            await gate;
        }, TX);
        await holding;

        const check = incomingService.recordDecisions(seeded.slug, request, SYSTEM_ACTOR).then(() => null, (error: unknown) => error);
        await waitForLockWait();
        release();
        await writer;

        expect(await check).toMatchObject({ statusCode: 400, code: "STOCK_INSUFFICIENT" });
        expect(await holdInQc(seeded)).toBe(10);
        expect(await prisma.qCIssue.count({ where: { items: { some: { lot_id: seeded.lot_ids[0]! } } } })).toBe(0);
    });
});

/** Waits until a session of this database waits on a lock (the check blocked on the HOLD balance row). */
async function waitForLockWait(): Promise<void> {
    for (let attempt = 0; attempt < 200; attempt += 1) {
        const { rows } = await observer.query<{ waiting: string }>(
            "SELECT count(*)::text AS waiting FROM pg_stat_activity WHERE datname = current_database() AND wait_event_type = 'Lock'",
        );
        if (Number(rows[0]!.waiting) > 0) return;
        await Bun.sleep(25);
    }
    throw new Error("The check never waited on the HOLD balance lock");
}

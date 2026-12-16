import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { runRelease } from "../../../scripts/release-qc-lots.js";
import prisma from "../../config/prisma.js";
import * as incomingService from "../../modules/application/qc/incoming/incoming.service.js";
import { applyRelease, planRelease } from "../../modules/application/qc/internal/release-step.shared.js";
import { day, seedShipment } from "../purchase/tracking/tracking.fixture.js";
import { countBody, countItem, MATCHES_SJ } from "../qc/incoming/incoming.count-body.fixture.js";
import { decisionBody, decisionItem } from "../qc/incoming/incoming.decision-body.fixture.js";
import { fgBalance, openQtyOf, receiveInDirectFlow, seedDirectScenario, seedKertasTester, tag, type Scenario } from "../qc/incoming/incoming.direct.fixture.js";
import { balanceOf, cleanupQcIncoming, jakartaDate, jakartaPeriod, saveShipmentDocuments, SYSTEM_ACTOR } from "../qc/incoming/incoming.fixture.js";
import { holdLock, waitForLockWaiters } from "../fixtures/race.js";
import { TEST_SUPERADMIN_ID } from "../setup.js";

// lot-release flow.md -> Release step (AC5, AC23, AC24, AC26). RM-1 is a lot of 60 in an RM warehouse, KT-1 one of 50 in an FG warehouse.
const cleanup = async () => {
    await prisma.stockOpname.deleteMany({ where: { create_request_hash: OPNAME_HASH } });
    await cleanupQcIncoming();
};
const OPNAME_HASH = "e".repeat(64);
beforeEach(cleanup);
afterEach(cleanup);

const RM = 0;
const KT = 1;
const seedLot = async (index: number): Promise<Scenario> => {
    const s = await seedDirectScenario();
    await receiveInDirectFlow(s, [{ index, qty: index === RM ? 60 : 50 }]);
    return s;
};
const rmGood = (s: Scenario) => balanceOf(s.po.rm_ids[RM]!, s.gudangRmA.id, "GOOD", jakartaPeriod());
const qcHold = (s: Scenario, index: number) => balanceOf(s.po.rm_ids[index]!, s.qcWarehouse.id, "HOLD", jakartaPeriod());
const setRmGood = (s: Scenario, qty: number) => prisma.rMStock.updateMany({ where: { rm_id: s.po.rm_ids[RM]!, location_id: s.gudangRmA.id, stock_condition: "GOOD" }, data: { qty } });
const read = async (s: Scenario) => {
    const incoming = await incomingService.detail(s.incoming.slug, SYSTEM_ACTOR);
    return { incoming, lot: incoming.items!.flatMap((item) => item.lots)[0]! };
};
const decide = async (s: Scenario, good: number, reject: number) => {
    const counting = await read(s);
    await incomingService.recordCounts(counting.incoming.slug, countBody(counting.incoming, [countItem(counting.lot, MATCHES_SJ)]), SYSTEM_ACTOR);
    const { incoming, lot } = await read(s);
    return (await incomingService.recordDecisions(incoming.slug, decisionBody(incoming, [decisionItem(lot, { good, reject })]), SYSTEM_ACTOR)).incoming;
};
const events = () => prisma.qCAuditEvent.findMany({ where: { event_type: "LOT_PLACE_DECIDED" } });
const places = async () => (await prisma.qCLot.findMany({ orderBy: [{ created_at: "asc" }, { id: "asc" }], select: { stock_place: true } })).map((lot) => lot.stock_place);
const brief = (rows: Awaited<ReturnType<typeof planRelease>>) => rows.map(({ qty, result, reason }) => ({ qty, result, reason }));

/** Runs both modes. The first one must write nothing and tell exactly what the second one does. */
const release = async () => {
    const snapshot = async () => [await prisma.stockMovement.count(), await prisma.qCAuditEvent.count(), await places(), await prisma.rMStock.findMany({ orderBy: { id: "asc" } }), await prisma.fGStock.findMany({ orderBy: { id: "asc" } })];
    const before = await snapshot();
    const plan = await planRelease(prisma);
    await runRelease({ apply: false });
    expect(await snapshot()).toEqual(before);
    const done = await applyRelease(prisma, plan);
    expect(brief(done)).toEqual(brief(plan));
    return brief(done);
};

describe("a lot without an active decision", () => {
    test("AC23: an RM lot leaves its warehouse and becomes HOLD in Gudang QC; PO Open stays; a second run moves nothing", async () => {
        const s = await seedLot(RM);
        const open = await openQtyOf(s, RM);
        const { lot } = await read(s);

        expect(await release()).toEqual([{ qty: 60, result: "MOVED", reason: null }]);
        expect([await rmGood(s), await qcHold(s, RM), await openQtyOf(s, RM)]).toEqual([0, 60, open]);
        const moved = (await read(s)).lot;
        expect(moved).toMatchObject({ stock_place: "QC_WAREHOUSE", hold_qty: 60, version: lot.version + 1 });
        const [event] = await events();
        expect(event).toMatchObject({ source_id: null, payload: { result: "MOVED", qty: "60.00" } });
        expect(await prisma.stockMovement.count({ where: { posting_group_id: event!.posting_group_id! } })).toBe(2);

        expect(await release()).toEqual([]);
        expect([await rmGood(s), await qcHold(s, RM)]).toEqual([0, 60]);
        // The lot finishes the new flow.
        await decide(s, 57, 3);
        expect([await rmGood(s), await qcHold(s, RM), await balanceOf(s.po.rm_ids[RM]!, s.qcWarehouse.id, "GOOD", jakartaPeriod())]).toEqual([0, 0, 57]);
    });

    test("a Kertas Tester lot leaves the FG of its receipt, and the RM arrives in Gudang QC", async () => {
        const s = await seedLot(KT);
        expect(await release()).toEqual([{ qty: 50, result: "MOVED", reason: null }]);
        expect([await fgBalance(s.ktFgId, s.gudangFgA.id), await qcHold(s, KT)]).toEqual([0, 50]);
    });

    test("a lot whose decision was corrected moves too", async () => {
        const s = await seedLot(RM);
        const decided = await decide(s, 50, 10);
        await incomingService.correct(decided.slug, {
            correction_kind: "DECISION", source_event_slug: decided.items!.flatMap((item) => item.lots)[0]!.decisions![0]!.slug, reason: "Salah catat",
            expected_version: decided.version, expected_po_version: decided.po.version, idempotency_key: crypto.randomUUID(),
        }, SYSTEM_ACTOR);
        expect(await release()).toEqual([{ qty: 60, result: "MOVED", reason: null }]);
        expect([await rmGood(s), await qcHold(s, RM)]).toEqual([0, 60]);
    });

    test("AC5: a decided lot stays, without an event", async () => {
        const s = await seedLot(RM);
        await decide(s, 50, 10);
        expect(await release()).toEqual([]);
        expect([await rmGood(s), await places(), (await events()).length]).toEqual([50, ["DESTINATION"], 0]);
    });

    test("a decision between the read and the move keeps the lot in the direct flow", async () => {
        const s = await seedLot(RM);
        const plan = await planRelease(prisma);
        await decide(s, 60, 0);
        expect(await applyRelease(prisma, plan)).toEqual([]);
        expect([await rmGood(s), await places()]).toEqual([60, ["DESTINATION"]]);
    });
});

describe("a lot that keeps the direct flow (BR22)", () => {
    const SHORT = { result: "KEPT" as const, reason: "Stok gudang tujuan kurang dari jumlah lot" };

    test("AC24: its warehouse holds less; the result is final, also when the stock comes back", async () => {
        const s = await seedLot(RM);
        await setRmGood(s, 30);
        expect(await release()).toEqual([{ qty: 60, ...SHORT }]);
        expect([await rmGood(s), await qcHold(s, RM), await places()]).toEqual([30, null, ["DESTINATION"]]);
        expect((await events())[0]).toMatchObject({ posting_group_id: null, payload: SHORT });

        await setRmGood(s, 600);
        expect(await release()).toEqual([]);
        expect([await rmGood(s), await places()]).toEqual([600, ["DESTINATION"]]);
    });

    test("a later month holds less than the lot", async () => {
        const s = await seedLot(RM);
        const period = jakartaPeriod();
        await prisma.rMStock.create({ data: {
            rm_id: s.po.rm_ids[RM]!, location_id: s.gudangRmA.id, stock_condition: "GOOD", qty: 20,
            period_month: new Date(Date.UTC(period.getUTCFullYear(), period.getUTCMonth() + 1, 1)),
        } });
        expect(await release()).toEqual([{ qty: 60, ...SHORT }]);
    });

    test("two lots of one RM: the second one finds only the rest of the stock", async () => {
        const s = await seedLot(RM);
        const shipment = await seedShipment(s.po, { reference: `SJ-SUP-${tag()}`, shipped_on: day("2026-11-12"), items: [{ index: RM, qty: 40 }] });
        const { arrival } = await saveShipmentDocuments(s.po.po_slug, shipment.slug, { destination_warehouse_slug: s.gudangRmA.slug, sj_number: `SJ-${tag()}`, sj_date: jakartaDate() });
        const incoming = await incomingService.detail(arrival.qc_incoming.slug, SYSTEM_ACTOR);
        await receiveInDirectFlow({ ...s, incoming }, [{ index: RM, qty: 40 }]);
        await setRmGood(s, 70);
        expect(await release()).toEqual([{ qty: 60, result: "MOVED", reason: null }, { qty: 40, ...SHORT }]);
        expect(await rmGood(s)).toBe(10);
    });

    test("AC26: its Kertas Tester has another FG now", async () => {
        const s = await seedLot(KT);
        const fgB = await seedKertasTester(s.po.rm_ids[KT]!);
        expect(await release()).toEqual([{ qty: 50, result: "KEPT", reason: "FG pasangan sekarang berbeda dari FG saat terima" }]);
        expect([await fgBalance(s.ktFgId, s.gudangFgA.id), await fgBalance(fgB, s.gudangFgA.id), await qcHold(s, KT)]).toEqual([50, 0, null]);
    });
});

describe("a lot that waits for a later run", () => {
    test("its warehouse is under stock opname: no event, and a run after the opname moves it", async () => {
        const s = await seedLot(RM);
        await prisma.stockOpname.create({ data: {
            slug: `so-${tag()}`, document_number: `SO-9999-${tag()}`, warehouse_id: s.gudangRmA.id, status: "COUNTING", scheduled_on: day("2026-12-01"),
            stock_period: jakartaPeriod(), count_month: jakartaPeriod(), tolerance_pct: 0, pj_account_id: TEST_SUPERADMIN_ID, created_by_id: TEST_SUPERADMIN_ID,
            create_idempotency_key: crypto.randomUUID(), create_request_hash: OPNAME_HASH,
        } });
        expect(await release()).toEqual([{ qty: 60, result: "WAITING", reason: expect.stringContaining("sedang stock opname") }]);
        expect([await rmGood(s), (await events()).length]).toEqual([60, 0]);

        await prisma.stockOpname.deleteMany({ where: { create_request_hash: OPNAME_HASH } });
        expect(await release()).toEqual([{ qty: 60, result: "MOVED", reason: null }]);
    });

    test("the FG of its receipt is deleted: no event, until the user restores it", async () => {
        const s = await seedLot(KT);
        await prisma.finishGood.update({ where: { id: s.ktFgId }, data: { deleted_at: new Date() } });
        expect(await release()).toMatchObject([{ qty: 50, result: "WAITING", reason: expect.stringContaining("sudah dihapus") }]);
        expect((await events()).length).toBe(0);
    });

    test("the FG is deleted during the move: the lot waits", async () => {
        const s = await seedLot(KT);
        const plan = await planRelease(prisma);
        const deleting = await holdLock(async (tx) => { await tx.finishGood.update({ where: { id: s.ktFgId }, data: { deleted_at: new Date() } }); });
        const running = applyRelease(prisma, plan).then((rows) => brief(rows));
        await waitForLockWaiters(1);
        await deleting.release();
        expect(await running).toMatchObject([{ qty: 50, result: "WAITING", reason: expect.stringContaining("sudah dihapus") }]);
        expect([await fgBalance(s.ktFgId, s.gudangFgA.id), (await events()).length]).toEqual([50, 0]);
    });

    test("its Gudang QC has another role now: the dry run says so too", async () => {
        const s = await seedLot(RM);
        await prisma.warehouse.update({ where: { id: s.qcWarehouse.id }, data: { stock_role: "STANDARD" } });
        expect(await release()).toEqual([{ qty: 60, result: "WAITING", reason: "Gudang QC lot bukan lagi gudang QC" }]);
        expect((await events()).length).toBe(0);
    });
});

describe("two runs at the same time", () => {
    /** Both calls wait for the lock of the Incoming, then run one after the other. */
    const behindIncoming = async <T>(s: Scenario, calls: ReadonlyArray<() => Promise<T>>) => {
        const held = await holdLock(async (tx) => { await tx.$queryRaw`SELECT id FROM qc_incomings WHERE slug = ${s.incoming.slug} FOR UPDATE`; });
        const running = Promise.all(calls.map((call) => call()));
        await waitForLockWaiters(calls.length);
        await held.release();
        return running;
    };

    test("two applies move the lot once", async () => {
        const s = await seedLot(RM);
        const plan = await planRelease(prisma);
        const runs = await behindIncoming(s, [() => applyRelease(prisma, plan), () => applyRelease(prisma, plan)]);
        expect(runs.map((rows) => rows.length).sort()).toEqual([0, 1]);
        expect([await rmGood(s), await qcHold(s, RM), (await events()).length]).toEqual([0, 60, 1]);
    });

    test("an apply and a decision: the lot follows the one that came first", async () => {
        const s = await seedLot(RM);
        const counting = await read(s);
        await incomingService.recordCounts(counting.incoming.slug, countBody(counting.incoming, [countItem(counting.lot, MATCHES_SJ)]), SYSTEM_ACTOR);
        const { incoming, lot } = await read(s);
        const plan = await planRelease(prisma);
        const body = decisionBody(incoming, [decisionItem(lot, { good: 60, reject: 0 })]);
        const [moved, decided] = await behindIncoming<unknown>(s, [
            () => applyRelease(prisma, plan).then((rows) => rows.length),
            () => incomingService.recordDecisions(incoming.slug, body, SYSTEM_ACTOR).then(() => "saved", (error: { code: string }) => error.code),
        ]);
        const state = [await rmGood(s), await qcHold(s, RM), await places()];
        if (moved === 1) expect([decided, ...state]).toEqual(["STALE_VERSION", 0, 60, ["QC_WAREHOUSE"]]);
        else expect([decided, ...state]).toEqual(["saved", 60, null, ["DESTINATION"]]);
    });
});

test("the report names each lot with its reason, and the GOOD lots in Gudang QC without a destination", async () => {
    const s = await seedLot(RM);
    await setRmGood(s, 30);
    const { lot } = await read(s);
    const report = await runRelease({ apply: false });
    expect(report[0]).toBe("DRY RUN");
    expect(report.find((text) => text.includes(lot.lot_code))).toContain("Stok gudang tujuan kurang dari jumlah lot");
    expect(report).toContain("GOOD di Gudang QC tanpa gudang tujuan: 0 lot");

    await setRmGood(s, 60);
    await runRelease({ apply: true });
    await decide(s, 60, 0);
    await prisma.qCLot.update({ where: { slug: lot.slug }, data: { destination_warehouse_id: null } });
    expect(await runRelease({ apply: false })).toContain(`  ${lot.lot_code}  60`);
});

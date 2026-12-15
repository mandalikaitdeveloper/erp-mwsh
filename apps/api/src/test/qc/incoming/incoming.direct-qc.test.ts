import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import * as incomingService from "../../../modules/application/qc/incoming/incoming.service.js";
import { seedItemStock } from "../../fixtures/transfer.js";
import { SYSTEM_ACTOR } from "./incoming.fixture.js";
import { cleanupDirectScenario, openQtyOf, qtyAt, receiveRequest, seedDirectScenario, type Scenario } from "./incoming.direct.fixture.js";

// Part B QC on an item incoming at the QC Warehouse Q (BR14, BR16, BR32, D12–D14), S4-2b T13: the QC count, decision, and their
// corrections post the item ledger at Q. The old DIRECT assertion "GOOD at the destination" is the Q assertion of BR14: the
// lot is GOOD at Q from `Terima Fisik`, a REJECT moves GOOD → REJECT at Q, and the destination is the target of `Penyerahan` (T16).
// Numbers come from the README rows AC33–AC40 and AB9 (the arrival-document README of the QC module docs).
// Retired cases (L234): AC37 "an incoming received before the release keeps the old flow (BR20)" and the Kertas Tester lot
// cases of AC40 (paired FG, BR28: the pair serves old rows only); the goods issue cases (AC40 issue clause, A4) move to the
// item issue suite of T14 (`issue.item.test.ts`, AC42, AC43: GOOD → REJECT at Q).

beforeEach(cleanupDirectScenario);
afterEach(cleanupDirectScenario);

const OPNAME_MESSAGE = "Stok gudang tujuan tidak mencukupi. Jalankan stok opname dulu.";

/** A non-QC stock movement out of Q (a stock removal that is not QC), posted through the item ledger in its own transaction. */
const moveOutGood = (itemId: string, warehouseId: string, qty: number) => seedItemStock({ id: itemId }, "RM", warehouseId, -qty, "GOOD");

/** Holds the item row lock until released. Every posting of the item waits behind it (lockItemStockItems). */
const holdItemLock = async (itemId: string): Promise<{ release: () => Promise<void> }> => {
    let release!: () => void;
    const released = new Promise<void>((resolve) => { release = resolve; });
    let taken!: () => void;
    const lockTaken = new Promise<void>((resolve) => { taken = resolve; });
    const holder = prisma.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT id FROM items WHERE id = ${itemId} FOR UPDATE`;
        taken();
        await released;
    }, { timeout: 20_000 });
    await lockTaken;
    return { release: async () => { release(); await holder; } };
};

/** Number of sessions of this database that wait for a row or table lock. */
const lockWaiters = async (): Promise<number> => {
    const [row] = await prisma.$queryRaw<Array<{ waiting: number }>>`
        SELECT COUNT(*)::int AS waiting FROM pg_stat_activity
        WHERE datname = current_database() AND wait_event_type = 'Lock'`;
    return row?.waiting ?? 0;
};

const waitUntil = async (done: () => Promise<boolean>): Promise<void> => {
    for (let attempt = 0; attempt < 250; attempt += 1) {
        if (await done()) return;
        await Bun.sleep(20);
    }
    throw new Error("race setup timed out");
};

/** The lot of one RM of the incoming (index 0 = RM-1, index 1 = KT-1). */
const lotOf = (s: Scenario, rmIndex: number) => prisma.qCLot.findFirstOrThrow({
    where: { incoming: { slug: s.incoming.slug }, item_id: s.itemIds[rmIndex]! },
    select: { id: true, slug: true, version: true },
});

type CountRow = { rmIndex: number; matches_sj?: boolean; actual_qty?: number; reason?: string };
/** A count request for the current versions of the incoming and its lots. */
const countRequest = async (s: Scenario, rows: CountRow[]) => {
    const incoming = await incomingService.detail(s.incoming.slug, SYSTEM_ACTOR);
    const count_items = await Promise.all(rows.map(async (row) => {
        const lot = await lotOf(s, row.rmIndex);
        return {
            lot_slug: lot.slug,
            expected_lot_version: lot.version,
            matches_sj: row.matches_sj ?? false,
            actual_qty: row.actual_qty,
            reason: row.reason,
        };
    }));
    return { expected_version: incoming.version, expected_po_version: incoming.po.version, idempotency_key: crypto.randomUUID(), count_items };
};

type DecisionRow = { rmIndex: number; good: number; reject: number };
/** A decision request for the current versions of the incoming and its lots. */
const decisionRequest = async (s: Scenario, rows: DecisionRow[]) => {
    const incoming = await incomingService.detail(s.incoming.slug, SYSTEM_ACTOR);
    const decision_items = await Promise.all(rows.map(async (row) => {
        const lot = await lotOf(s, row.rmIndex);
        return { lot_slug: lot.slug, expected_lot_version: lot.version, good_qty: row.good, reject_qty: row.reject, reason: row.reject > 0 ? "Cacat" : undefined };
    }));
    return { expected_version: incoming.version, idempotency_key: crypto.randomUUID(), decision_items };
};

/** Receives both lots of the scenario: the RM item 60 (kg) and the FG item 50 (pcs), both GOOD at Q. */
const receiveBoth = async (s: Scenario) => {
    await incomingService.receive(s.incoming.slug, receiveRequest(s, [{ index: 0, qty: 60 }, { index: 1, qty: 50 }]), SYSTEM_ACTOR);
};

describe("AC34: the QC count moves GOOD at Q and PO Open (BR14, BR17)", () => {
    test("AC34: counting the RM item as 58 kg leaves GOOD 58 at Q, nothing at W1, and PO-B Open 42 kg", async () => {
        const s = await seedDirectScenario();
        await receiveBoth(s);

        const { incoming } = await incomingService.recordCounts(s.incoming.slug, await countRequest(s, [{ rmIndex: 0, actual_qty: 58, reason: "Selisih timbang" }]), SYSTEM_ACTOR);

        expect(incoming.status).toBe("QUANTITY_CHECK");
        expect(await qtyAt(s.itemIds[0]!, s.qc.id)).toBe(58);
        expect(await qtyAt(s.itemIds[0]!, s.w1.id)).toBe(0);
        expect(await openQtyOf(s, 0)).toBe(42);
    });
});

describe("AC35: a QC REJECT moves GOOD to REJECT at Q and waits for Purchasing (BR14, BR18)", () => {
    test("AC35: rejecting 5 kg of the RM item leaves GOOD 53 and REJECT 5 at Q and one PENDING follow-up", async () => {
        const s = await seedDirectScenario();
        await receiveBoth(s);
        await incomingService.recordCounts(s.incoming.slug, await countRequest(s, [{ rmIndex: 0, actual_qty: 58, reason: "Selisih timbang" }]), SYSTEM_ACTOR);

        await incomingService.recordDecisions(s.incoming.slug, await decisionRequest(s, [{ rmIndex: 0, good: 53, reject: 5 }]), SYSTEM_ACTOR);

        expect(await qtyAt(s.itemIds[0]!, s.qc.id)).toBe(53);
        expect(await qtyAt(s.itemIds[0]!, s.qc.id, "REJECT")).toBe(5);
        const lot = await lotOf(s, 0);
        const followups = await prisma.purchaseRejectFollowup.findMany({ where: { qc_lot_id: lot.id }, select: { reject_qty: true, status: true } });
        expect(followups).toHaveLength(1);
        expect(followups[0]).toMatchObject({ status: "PENDING" });
        expect(Number(followups[0]!.reject_qty)).toBe(5);
    });
});

describe("AC36: a non-QC stock movement out of Q makes a REJECT refused (BR19)", () => {
    test("AC36: after 53 kg of the RM item left Q by another movement (GOOD 5 left), rejecting 10 kg is refused with the stock opname message and GOOD stays 5", async () => {
        const s = await seedDirectScenario();
        await receiveBoth(s);
        await incomingService.recordCounts(s.incoming.slug, await countRequest(s, [{ rmIndex: 0, actual_qty: 58, reason: "Selisih timbang" }]), SYSTEM_ACTOR);
        await moveOutGood(s.itemIds[0]!, s.qc.id, 53);
        expect(await qtyAt(s.itemIds[0]!, s.qc.id)).toBe(5);

        await expect(incomingService.recordDecisions(s.incoming.slug, await decisionRequest(s, [{ rmIndex: 0, good: 48, reject: 10 }]), SYSTEM_ACTOR))
            .rejects.toMatchObject({ statusCode: 400, code: "STOCK_INSUFFICIENT", message: OPNAME_MESSAGE });

        expect(await qtyAt(s.itemIds[0]!, s.qc.id)).toBe(5);
        expect(await qtyAt(s.itemIds[0]!, s.qc.id, "REJECT")).toBe(0);
        expect(await prisma.qCDecision.count({ where: { lot: { incoming: { slug: s.incoming.slug } } } })).toBe(0);
    });
});

describe("AC40: an FG item lot counts and decides at Q on its own item (BR14, BR15, BR17, BR18)", () => {
    test("AC40: counting the FG item as 48 pcs and rejecting 3 leaves GOOD 45 and REJECT 3 at Q, nothing at F1, and Open 2", async () => {
        const s = await seedDirectScenario();
        await receiveBoth(s);
        await incomingService.recordCounts(s.incoming.slug, await countRequest(s, [{ rmIndex: 1, actual_qty: 48, reason: "Selisih timbang" }]), SYSTEM_ACTOR);
        await incomingService.recordDecisions(s.incoming.slug, await decisionRequest(s, [{ rmIndex: 1, good: 45, reject: 3 }]), SYSTEM_ACTOR);

        expect(await qtyAt(s.itemIds[1]!, s.qc.id)).toBe(45);
        expect(await qtyAt(s.itemIds[1]!, s.qc.id, "REJECT")).toBe(3);
        expect(await qtyAt(s.itemIds[1]!, s.f1.id)).toBe(0);
        expect(await openQtyOf(s, 1)).toBe(2);
    });
});

describe("AB9: a REJECT and a non-QC movement on the last GOOD never make stock negative (BR19, D12–D14)", () => {
    test("AB9: a QC REJECT of 5 kg and a movement of 5 kg on the last 5 kg of GOOD: one succeeds, the other is refused with STOCK_INSUFFICIENT, GOOD never negative", async () => {
        const s = await seedDirectScenario();
        const itemId = s.itemIds[0]!;
        await receiveBoth(s);
        await incomingService.recordCounts(s.incoming.slug, await countRequest(s, [{ rmIndex: 0, actual_qty: 58, reason: "Selisih timbang" }]), SYSTEM_ACTOR);
        await moveOutGood(itemId, s.qc.id, 53);
        expect(await qtyAt(itemId, s.qc.id)).toBe(5);

        // Both postings wait on the item row lock (lockItemStockItems), so they run one after the other on the same GOOD balance.
        const decision = await decisionRequest(s, [{ rmIndex: 0, good: 53, reject: 5 }]);
        const holder = await holdItemLock(itemId);
        let settled: PromiseSettledResult<unknown>[];
        try {
            const calls = Promise.allSettled([
                incomingService.recordDecisions(s.incoming.slug, decision, SYSTEM_ACTOR),
                moveOutGood(itemId, s.qc.id, 5),
            ]);
            await waitUntil(async () => (await lockWaiters()) >= 2);
            await holder.release();
            settled = await calls;
        } finally {
            await holder.release();
        }

        const fulfilled = settled.filter((row) => row.status === "fulfilled");
        expect(fulfilled).toHaveLength(1);
        for (const row of settled) {
            if (row.status === "rejected") expect(row.reason).toMatchObject({ statusCode: 400, code: "STOCK_INSUFFICIENT" });
        }
        const decisionWon = settled[0]!.status === "fulfilled";
        expect(await qtyAt(itemId, s.qc.id)).toBe(0);
        expect(await qtyAt(itemId, s.qc.id, "REJECT")).toBe(decisionWon ? 5 : 0);
    });
});

describe("BR17, BR18: corrections of an item lot move the GOOD at Q back (D12–D14)", () => {
    test("BR18: a DECISION correction returns the 5 kg REJECT to GOOD at Q and voids the follow-up", async () => {
        const s = await seedDirectScenario();
        await receiveBoth(s);
        await incomingService.recordCounts(s.incoming.slug, await countRequest(s, [{ rmIndex: 0, actual_qty: 58, reason: "Selisih timbang" }]), SYSTEM_ACTOR);
        await incomingService.recordDecisions(s.incoming.slug, await decisionRequest(s, [{ rmIndex: 0, good: 53, reject: 5 }]), SYSTEM_ACTOR);
        const lot = await lotOf(s, 0);
        const decision = await prisma.qCDecision.findFirstOrThrow({ where: { lot_id: lot.id }, select: { slug: true } });
        const incoming = await incomingService.detail(s.incoming.slug, SYSTEM_ACTOR);

        await incomingService.correct(s.incoming.slug, {
            expected_version: incoming.version,
            idempotency_key: crypto.randomUUID(),
            correction_kind: "DECISION",
            source_event_slug: decision.slug,
            reason: "Salah input",
        }, SYSTEM_ACTOR);

        expect(await qtyAt(s.itemIds[0]!, s.qc.id)).toBe(58);
        expect(await qtyAt(s.itemIds[0]!, s.qc.id, "REJECT")).toBe(0);
        const followups = await prisma.purchaseRejectFollowup.findMany({ where: { qc_lot_id: lot.id }, select: { status: true } });
        expect(followups.map((row) => row.status)).toEqual(["VOIDED"]);
    });

    test("BR17: a COUNT correction reverses the 2 kg count move, GOOD at Q returns to 60 and PO Open to 40", async () => {
        const s = await seedDirectScenario();
        await receiveBoth(s);
        await incomingService.recordCounts(s.incoming.slug, await countRequest(s, [{ rmIndex: 0, actual_qty: 58, reason: "Selisih timbang" }]), SYSTEM_ACTOR);
        const lot = await lotOf(s, 0);
        const count = await prisma.qCCount.findFirstOrThrow({ where: { lot_id: lot.id }, select: { slug: true } });
        const incoming = await incomingService.detail(s.incoming.slug, SYSTEM_ACTOR);

        await incomingService.correct(s.incoming.slug, {
            expected_version: incoming.version,
            expected_po_version: incoming.po.version,
            idempotency_key: crypto.randomUUID(),
            correction_kind: "COUNT",
            source_event_slug: count.slug,
            reason: "Salah hitung",
        }, SYSTEM_ACTOR);

        expect(await qtyAt(s.itemIds[0]!, s.qc.id)).toBe(60);
        expect(await openQtyOf(s, 0)).toBe(40);
    });

    test("BR17: a RECEIVE correction removes the 60 kg GOOD at Q and PO Open returns to 100", async () => {
        const s = await seedDirectScenario();
        await receiveBoth(s);
        const lot = await lotOf(s, 0);
        const incoming = await incomingService.detail(s.incoming.slug, SYSTEM_ACTOR);

        await incomingService.correct(s.incoming.slug, {
            expected_version: incoming.version,
            expected_po_version: incoming.po.version,
            idempotency_key: crypto.randomUUID(),
            correction_kind: "RECEIVE",
            source_event_slug: lot.slug,
            reason: "Salah terima",
        }, SYSTEM_ACTOR);

        expect(await qtyAt(s.itemIds[0]!, s.qc.id)).toBe(0);
        expect(await openQtyOf(s, 0)).toBe(100);
    });
});

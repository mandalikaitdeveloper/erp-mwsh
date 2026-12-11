import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import * as handoverService from "../../../modules/application/qc/handover/handover.service.js";
import * as incomingService from "../../../modules/application/qc/incoming/incoming.service.js";
import * as issueService from "../../../modules/application/qc/issue/issue.service.js";
import { postStockEntries } from "../../../lib/stock-ledger.js";
import { balanceOf, cleanupQcIncoming, jakartaDate, jakartaPeriod, SYSTEM_ACTOR } from "./incoming.fixture.js";
import { fgBalance, openQtyOf, receiveRequest, seedDirectScenario, type Scenario } from "./incoming.direct.fixture.js";

// Part B QC on a DIRECT incoming (BR17–BR19, BR20, D12–D14, A4): the QC count, decision, and goods issue move GOOD of
// the lot destination. Numbers come from the README rows AC33–AC40 and AB9 (the arrival-document README of the QC module docs).

beforeEach(cleanupQcIncoming);
afterEach(cleanupQcIncoming);

const OPNAME_MESSAGE = "Stok gudang tujuan tidak mencukupi. Jalankan stok opname dulu.";
const WRITER = "direct-qc@test.local";

/** A non-QC stock movement out of a warehouse (production use), posted through the stock ledger in its own transaction. */
const moveOutGood = (rmId: string, locationId: string, qty: number) => prisma.$transaction((tx) => postStockEntries(tx, [{
    entity_type: "RM", entity_id: rmId, location_id: locationId, stock_condition: "GOOD", period_month: jakartaPeriod(), delta: -qty,
}], { posting_group_id: crypto.randomUUID(), actor: WRITER, reason: "Pemakaian produksi" }));

/** Holds the RM row lock until released. Every posting of the RM waits behind it (lockStockItem). */
const holdRawMaterialLock = async (rmId: string): Promise<{ release: () => Promise<void> }> => {
    let release!: () => void;
    const released = new Promise<void>((resolve) => { release = resolve; });
    let taken!: () => void;
    const lockTaken = new Promise<void>((resolve) => { taken = resolve; });
    const holder = prisma.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT id FROM raw_materials WHERE id = ${rmId} FOR UPDATE`;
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
    where: { incoming: { slug: s.incoming.slug }, rm_id: s.po.rm_ids[rmIndex]! },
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

/** A CONSUMPTION goods issue of one lot; the condition defaults to GOOD. */
const issueRequest = async (s: Scenario, rmIndex: number, qty: number, condition: "GOOD" | "HOLD" = "GOOD") => {
    const lot = await lotOf(s, rmIndex);
    return {
        type: "CONSUMPTION" as const,
        purpose: "SAMPLING" as const,
        occurred_on: jakartaDate(),
        recipient_name: "Lab QC",
        reason: "Sampel uji",
        idempotency_key: crypto.randomUUID(),
        items: [{ lot_slug: lot.slug, expected_lot_version: lot.version, source_condition: condition, qty }],
    };
};

/** Receives both lots of the scenario: RM-1 60 kg to Gudang RM A, KT-1 50 pcs to Gudang FG A. */
const receiveBoth = async (s: Scenario) => {
    await incomingService.receive(s.incoming.slug, receiveRequest(s, [{ index: 0, qty: 60 }, { index: 1, qty: 50 }]), SYSTEM_ACTOR);
};

describe("AC34: the QC count moves GOOD of the destination and PO Open (BR17)", () => {
    test("AC34: counting RM-1 as 58 kg leaves GOOD 58 at Gudang RM A and PO-B Open RM-1 42 kg", async () => {
        const s = await seedDirectScenario();
        await receiveBoth(s);

        const { incoming } = await incomingService.recordCounts(s.incoming.slug, await countRequest(s, [{ rmIndex: 0, actual_qty: 58, reason: "Selisih timbang" }]), SYSTEM_ACTOR);

        expect(incoming.status).toBe("QUANTITY_CHECK");
        expect(await balanceOf(s.po.rm_ids[0]!, s.gudangRmA.id, "GOOD", jakartaPeriod())).toBe(58);
        expect(await balanceOf(s.po.rm_ids[0]!, s.qcWarehouse.id, "HOLD", jakartaPeriod())).toBeNull();
        expect(await openQtyOf(s, 0)).toBe(42);
    });
});

describe("AC35: a QC REJECT moves GOOD to REJECT and waits for Purchasing (BR18)", () => {
    test("AC35: rejecting 5 kg of RM-1 leaves GOOD 53 and REJECT 5 and one PENDING follow-up", async () => {
        const s = await seedDirectScenario();
        await receiveBoth(s);
        await incomingService.recordCounts(s.incoming.slug, await countRequest(s, [{ rmIndex: 0, actual_qty: 58, reason: "Selisih timbang" }]), SYSTEM_ACTOR);

        await incomingService.recordDecisions(s.incoming.slug, await decisionRequest(s, [{ rmIndex: 0, good: 53, reject: 5 }]), SYSTEM_ACTOR);

        expect(await balanceOf(s.po.rm_ids[0]!, s.gudangRmA.id, "GOOD", jakartaPeriod())).toBe(53);
        expect(await balanceOf(s.po.rm_ids[0]!, s.gudangRmA.id, "REJECT", jakartaPeriod())).toBe(5);
        const lot = await lotOf(s, 0);
        const followups = await prisma.purchaseRejectFollowup.findMany({ where: { qc_lot_id: lot.id }, select: { reject_qty: true, status: true } });
        expect(followups).toHaveLength(1);
        expect(followups[0]).toMatchObject({ status: "PENDING" });
        expect(Number(followups[0]!.reject_qty)).toBe(5);
    });
});

describe("AC36: a non-QC stock movement out of the destination makes a REJECT refused (BR19)", () => {
    test("AC36: after 53 kg of RM-1 left Gudang RM A by another movement (GOOD 5 left), rejecting 10 kg is refused with the stock opname message and GOOD stays 5", async () => {
        const s = await seedDirectScenario();
        await receiveBoth(s);
        await incomingService.recordCounts(s.incoming.slug, await countRequest(s, [{ rmIndex: 0, actual_qty: 58, reason: "Selisih timbang" }]), SYSTEM_ACTOR);
        await moveOutGood(s.po.rm_ids[0]!, s.gudangRmA.id, 53);
        expect(await balanceOf(s.po.rm_ids[0]!, s.gudangRmA.id, "GOOD", jakartaPeriod())).toBe(5);

        await expect(incomingService.recordDecisions(s.incoming.slug, await decisionRequest(s, [{ rmIndex: 0, good: 48, reject: 10 }]), SYSTEM_ACTOR))
            .rejects.toMatchObject({ statusCode: 400, code: "STOCK_INSUFFICIENT", message: OPNAME_MESSAGE });

        expect(await balanceOf(s.po.rm_ids[0]!, s.gudangRmA.id, "GOOD", jakartaPeriod())).toBe(5);
        expect(await balanceOf(s.po.rm_ids[0]!, s.gudangRmA.id, "REJECT", jakartaPeriod())).toBeNull();
        expect(await prisma.qCDecision.count({ where: { lot: { incoming: { slug: s.incoming.slug } } } })).toBe(0);
    });
});

describe("AC37: an incoming received before the release keeps the old flow (BR20)", () => {
    test("AC37: a COUNT incoming counts and decides on HOLD of the QC warehouse, and Penyerahan RM still works for it", async () => {
        const s = await seedDirectScenario();
        await prisma.qCIncoming.update({ where: { slug: s.incoming.slug }, data: { coverage_rule: "COUNT" } });
        await receiveBoth(s);
        expect(await balanceOf(s.po.rm_ids[0]!, s.qcWarehouse.id, "HOLD", jakartaPeriod())).toBe(60);

        await incomingService.recordCounts(s.incoming.slug, await countRequest(s, [{ rmIndex: 0, matches_sj: true }]), SYSTEM_ACTOR);
        await incomingService.recordDecisions(s.incoming.slug, await decisionRequest(s, [{ rmIndex: 0, good: 60, reject: 0 }]), SYSTEM_ACTOR);

        expect(await balanceOf(s.po.rm_ids[0]!, s.qcWarehouse.id, "HOLD", jakartaPeriod())).toBe(0);
        expect(await balanceOf(s.po.rm_ids[0]!, s.qcWarehouse.id, "GOOD", jakartaPeriod())).toBe(60);
        expect(await balanceOf(s.po.rm_ids[0]!, s.gudangRmA.id, "GOOD", jakartaPeriod())).toBeNull();

        const lot = await lotOf(s, 0);
        const { handover } = await handoverService.create({
            source_warehouse_slug: s.qcWarehouse.slug,
            destination_warehouse_slug: s.gudangRmB.slug,
            occurred_on: jakartaDate(),
            idempotency_key: crypto.randomUUID(),
            items: [{ lot_slug: lot.slug, expected_lot_version: lot.version, qty: 60 }],
        }, SYSTEM_ACTOR);
        expect(handover).toMatchObject({ status: "DRAFT", summary: { item_count: 1, total_qty: 60 } });
    });
});

describe("AC40: a Kertas Tester lot posts on the paired FG of its destination (BR15, BR17, BR18, BR19)", () => {
    test("AC40: counting KT-1 as 48 pcs and rejecting 3 leaves FG-1 GOOD 45 and REJECT 3 at Gudang FG A, Open KT-1 2, and a goods issue of 50 pcs is refused", async () => {
        const s = await seedDirectScenario();
        await receiveBoth(s);
        await incomingService.recordCounts(s.incoming.slug, await countRequest(s, [{ rmIndex: 1, actual_qty: 48, reason: "Selisih timbang" }]), SYSTEM_ACTOR);
        await incomingService.recordDecisions(s.incoming.slug, await decisionRequest(s, [{ rmIndex: 1, good: 45, reject: 3 }]), SYSTEM_ACTOR);

        expect(await fgBalance(s.ktFgId, s.gudangFgA.id, "GOOD")).toBe(45);
        expect(await fgBalance(s.ktFgId, s.gudangFgA.id, "REJECT")).toBe(3);
        expect(await openQtyOf(s, 1)).toBe(2);

        await expect(issueService.create(await issueRequest(s, 1, 50), SYSTEM_ACTOR))
            .rejects.toMatchObject({ statusCode: 400, code: "STOCK_INSUFFICIENT" });
        expect(await fgBalance(s.ktFgId, s.gudangFgA.id, "GOOD")).toBe(45);
    });

    test("T32 note: the lot of a DIRECT Kertas Tester item shows the paired FG in the incoming detail", async () => {
        const s = await seedDirectScenario();
        await receiveBoth(s);

        const detail = await incomingService.detail(s.incoming.slug, SYSTEM_ACTOR);
        const item = detail.items?.find((row) => row.po_item_slug === s.po.po_item_slugs[1]);

        expect(item?.lots[0]?.fg).toMatchObject({ name: expect.stringContaining("FG Kertas Tester") });
    });
});

describe("A4: a goods issue of a DIRECT lot takes GOOD of its destination, never HOLD", () => {
    test("A4: a goods issue of HOLD from a DIRECT lot is refused with QC_ISSUE_CONDITION_INVALID", async () => {
        const s = await seedDirectScenario();
        await receiveBoth(s);
        await incomingService.recordCounts(s.incoming.slug, await countRequest(s, [{ rmIndex: 0, matches_sj: true }]), SYSTEM_ACTOR);

        await expect(issueService.create(await issueRequest(s, 0, 10, "HOLD"), SYSTEM_ACTOR))
            .rejects.toMatchObject({ statusCode: 400, code: "QC_ISSUE_CONDITION_INVALID" });
        expect(await balanceOf(s.po.rm_ids[0]!, s.gudangRmA.id, "GOOD", jakartaPeriod())).toBe(60);
    });
});

describe("AB9: a REJECT and a non-QC movement on the last GOOD never make stock negative (BR19, D12–D14)", () => {
    test("AB9: a QC REJECT of 5 kg and a movement of 5 kg on the last 5 kg of GOOD: one succeeds, the other is refused with STOCK_INSUFFICIENT, GOOD never negative", async () => {
        const s = await seedDirectScenario();
        const rmId = s.po.rm_ids[0]!;
        await receiveBoth(s);
        await incomingService.recordCounts(s.incoming.slug, await countRequest(s, [{ rmIndex: 0, actual_qty: 58, reason: "Selisih timbang" }]), SYSTEM_ACTOR);
        await moveOutGood(rmId, s.gudangRmA.id, 53);
        expect(await balanceOf(rmId, s.gudangRmA.id, "GOOD", jakartaPeriod())).toBe(5);

        // Both postings wait on the RM row lock (lockStockItem), so they run one after the other on the same GOOD balance.
        const decision = await decisionRequest(s, [{ rmIndex: 0, good: 53, reject: 5 }]);
        const holder = await holdRawMaterialLock(rmId);
        let settled: PromiseSettledResult<unknown>[];
        try {
            const calls = Promise.allSettled([
                incomingService.recordDecisions(s.incoming.slug, decision, SYSTEM_ACTOR),
                moveOutGood(rmId, s.gudangRmA.id, 5),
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
        expect(await balanceOf(rmId, s.gudangRmA.id, "GOOD", jakartaPeriod())).toBe(0);
        expect(await balanceOf(rmId, s.gudangRmA.id, "REJECT", jakartaPeriod())).toBe(decisionWon ? 5 : null);
    });
});

describe("BR17, BR18: corrections of a DIRECT lot move the destination GOOD back (D12–D14)", () => {
    test("BR18: a DECISION correction returns the 5 kg REJECT to GOOD at Gudang RM A and voids the follow-up", async () => {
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

        expect(await balanceOf(s.po.rm_ids[0]!, s.gudangRmA.id, "GOOD", jakartaPeriod())).toBe(58);
        expect(await balanceOf(s.po.rm_ids[0]!, s.gudangRmA.id, "REJECT", jakartaPeriod())).toBe(0);
        const followups = await prisma.purchaseRejectFollowup.findMany({ where: { qc_lot_id: lot.id }, select: { status: true } });
        expect(followups.map((row) => row.status)).toEqual(["VOIDED"]);
    });

    test("BR17: a COUNT correction reverses the 2 kg count move, GOOD returns to 60 and PO Open to 40", async () => {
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

        expect(await balanceOf(s.po.rm_ids[0]!, s.gudangRmA.id, "GOOD", jakartaPeriod())).toBe(60);
        expect(await openQtyOf(s, 0)).toBe(40);
    });

    test("BR17: a RECEIVE correction removes the 60 kg GOOD of Gudang RM A and PO Open returns to 100", async () => {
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

        expect(await balanceOf(s.po.rm_ids[0]!, s.gudangRmA.id, "GOOD", jakartaPeriod())).toBe(0);
        expect(await openQtyOf(s, 0)).toBe(100);
    });
});

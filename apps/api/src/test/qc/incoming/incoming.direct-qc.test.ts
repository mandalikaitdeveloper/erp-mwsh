import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import * as incomingService from "../../../modules/application/qc/incoming/incoming.service.js";
import * as issueService from "../../../modules/application/qc/issue/issue.service.js";
import { holdLock, waitForLockWaiters } from "../../fixtures/race.js";
import { seedItemStock } from "../../fixtures/transfer.js";
import { jakartaDate, SYSTEM_ACTOR } from "./incoming.fixture.js";
import { cleanupDirectScenario, openQtyOf, qtyAt, receiveRequest, seedDirectScenario, type Scenario } from "./incoming.direct.fixture.js";
import { receiveInDirectFlow } from "./incoming.direct-destination.fixture.js";
import { countBody, countedAs, countItem, MATCHES_SJ, NO_WEIGHT, type CountRow } from "./incoming.count-body.fixture.js";
import { recordSplit, splitBody } from "./incoming.split-decision.fixture.js";

// Part B QC on a DIRECT lot (BR17–BR19, BR20, D12–D14, A4) on ITEM rows (back-merge T6e, BR2, BR13): the decision and the goods issue move GOOD of
// the lot destination in the item ledger. The lots are put at their destination by `receiveInDirectFlow` (a receive before lot-release left them
// there; a new receive posts HOLD at Gudang QC, BR5). Numbers come from the README rows AC33–AC40 and AB9 (the arrival-document README).
// Port of main's file: RM-1 is the RM item (index 0, W1), KT-1 the FG item (index 1, F1). There is no FG pair (BR13): the FG item posts its own stock.
// Dropped by BR13: "T32 note: the lot of a DIRECT Kertas Tester item shows the paired FG in the incoming detail" (no `fg` field on items; the item
// fields of a lot are tested in incoming.coverage.test.ts and incoming.item-qc.test.ts).
// The count cases (AC34 and the COUNT correction of BR17) are in incoming.count.test.ts and incoming.count-correction.test.ts.

beforeEach(cleanupDirectScenario);
afterEach(cleanupDirectScenario);

const OPNAME_MESSAGE = "Stok gudang tujuan tidak mencukupi. Jalankan stok opname dulu.";

/** A non-QC stock movement out of a Warehouse (production use), posted through the item ledger in its own transaction. */
const moveOutGood = (itemId: string, warehouseId: string, qty: number) => seedItemStock({ id: itemId }, "RM", warehouseId, -qty, "GOOD");

/** The lot of one item of the incoming (index 0 = the RM item, index 1 = the FG item). */
const lotOf = (s: Scenario, itemIndex: number) => prisma.qCLot.findFirstOrThrow({
    where: { incoming: { slug: s.incoming.slug }, item_id: s.itemIds[itemIndex]! },
    select: { id: true, slug: true, version: true, received_qty: true },
});

/** Counts the lot of one item with the current versions of the incoming and the lot. */
const countLotOf = async (s: Scenario, itemIndex: number, row: CountRow): Promise<void> => {
    const incoming = await incomingService.detail(s.incoming.slug, SYSTEM_ACTOR);
    await incomingService.recordCounts(s.incoming.slug, countBody(incoming, [countItem(await lotOf(s, itemIndex), { ...NO_WEIGHT, ...row })]), SYSTEM_ACTOR);
};

/** A decision request for the current versions of the incoming and its lot. */
const decisionRequest = async (s: Scenario, { itemIndex, good, reject }: { itemIndex: number; good: number; reject: number }) => {
    const incoming = await incomingService.detail(s.incoming.slug, SYSTEM_ACTOR);
    return splitBody(incoming, await lotOf(s, itemIndex), { good, reject, reason: "Cacat" });
};

/** A CONSUMPTION goods issue of one lot; the condition defaults to GOOD. */
const issueRequest = async (s: Scenario, itemIndex: number, qty: number, condition: "GOOD" | "HOLD" = "GOOD") => {
    const lot = await lotOf(s, itemIndex);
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

/** Both lots of the scenario at their destination: the RM item 60 at W1, the FG item 50 at F1. */
const receiveBoth = async (s: Scenario) => {
    await receiveInDirectFlow(s, [{ index: 0, qty: 60 }, { index: 1, qty: 50 }]);
};

describe("AC35: a QC REJECT moves GOOD to REJECT and waits for Purchasing (BR18)", () => {
    test("AC35: rejecting 5 kg of the RM item leaves GOOD 53 and REJECT 5 at W1 and one PENDING follow-up", async () => {
        const s = await seedDirectScenario();
        await receiveBoth(s);
        await countLotOf(s, 0, countedAs(58, "Selisih timbang"));

        await recordSplit(s.incoming.slug, await decisionRequest(s, { itemIndex: 0, good: 53, reject: 5 }), SYSTEM_ACTOR);

        expect(await qtyAt(s.itemIds[0]!, s.w1.id, "GOOD")).toBe(53);
        expect(await qtyAt(s.itemIds[0]!, s.w1.id, "REJECT")).toBe(5);
        expect(await qtyAt(s.itemIds[0]!, s.qc.id, "HOLD")).toBe(0);
        const lot = await lotOf(s, 0);
        const followups = await prisma.purchaseRejectFollowup.findMany({ where: { qc_lot_id: lot.id }, select: { reject_qty: true, status: true } });
        expect(followups).toHaveLength(1);
        expect(followups[0]).toMatchObject({ status: "PENDING" });
        expect(Number(followups[0]!.reject_qty)).toBe(5);
    });
});

describe("AC36: a non-QC stock movement out of the destination makes a REJECT refused (BR19)", () => {
    test("AC36: after 53 kg of the RM item left W1 by another movement (GOOD 5 left), rejecting 10 kg is refused with the stock opname message and GOOD stays 5", async () => {
        const s = await seedDirectScenario();
        await receiveBoth(s);
        await countLotOf(s, 0, countedAs(58, "Selisih timbang"));
        await moveOutGood(s.itemIds[0]!, s.w1.id, 53);
        expect(await qtyAt(s.itemIds[0]!, s.w1.id, "GOOD")).toBe(5);

        await expect(recordSplit(s.incoming.slug, await decisionRequest(s, { itemIndex: 0, good: 48, reject: 10 }), SYSTEM_ACTOR))
            .rejects.toMatchObject({ statusCode: 400, code: "STOCK_INSUFFICIENT", message: OPNAME_MESSAGE });

        expect(await qtyAt(s.itemIds[0]!, s.w1.id, "GOOD")).toBe(5);
        expect(await qtyAt(s.itemIds[0]!, s.w1.id, "REJECT")).toBe(0);
        expect(await prisma.qCDecision.count({ where: { lot: { incoming: { slug: s.incoming.slug } } } })).toBe(0);
    });
});

describe("AC37: a lot received after the release keeps its goods at Gudang QC (BR5, BR20)", () => {
    test("AC37: a lot of the Gudang QC place counts and decides on HOLD at Q and keeps its GOOD there, nothing at W1", async () => {
        const s = await seedDirectScenario();
        await incomingService.receive(s.incoming.slug, receiveRequest(s, [{ index: 0, qty: 60 }, { index: 1, qty: 50 }]), SYSTEM_ACTOR);
        expect(await qtyAt(s.itemIds[0]!, s.qc.id, "HOLD")).toBe(60);

        await countLotOf(s, 0, MATCHES_SJ);
        await recordSplit(s.incoming.slug, await decisionRequest(s, { itemIndex: 0, good: 60, reject: 0 }), SYSTEM_ACTOR);

        expect(await qtyAt(s.itemIds[0]!, s.qc.id, "HOLD")).toBe(0);
        expect(await qtyAt(s.itemIds[0]!, s.qc.id, "GOOD")).toBe(60);
        expect(await qtyAt(s.itemIds[0]!, s.w1.id, "GOOD")).toBe(0);
    });
});

describe("AC40: an FG item lot posts on its own item at its destination (BR13, BR17, BR18, BR19)", () => {
    test("AC40: counting the FG item as 48 pcs and rejecting 3 leaves GOOD 45 and REJECT 3 at F1, Open 2, and a goods issue of 50 pcs is refused", async () => {
        const s = await seedDirectScenario();
        await receiveBoth(s);
        await countLotOf(s, 1, { ...countedAs(48, "Selisih timbang"), ...NO_WEIGHT });
        await recordSplit(s.incoming.slug, await decisionRequest(s, { itemIndex: 1, good: 45, reject: 3 }), SYSTEM_ACTOR);

        expect(await qtyAt(s.itemIds[1]!, s.f1.id, "GOOD")).toBe(45);
        expect(await qtyAt(s.itemIds[1]!, s.f1.id, "REJECT")).toBe(3);
        expect(await openQtyOf(s, 1)).toBe(2);

        await expect(issueService.create(await issueRequest(s, 1, 50), SYSTEM_ACTOR))
            .rejects.toMatchObject({ statusCode: 400, code: "STOCK_INSUFFICIENT" });
        expect(await qtyAt(s.itemIds[1]!, s.f1.id, "GOOD")).toBe(45);
    });
});

describe("A4: a goods issue of a DIRECT lot takes GOOD of its destination, never HOLD", () => {
    test("A4: a goods issue of HOLD from a DIRECT lot is refused with QC_ISSUE_CONDITION_INVALID", async () => {
        const s = await seedDirectScenario();
        await receiveBoth(s);
        await countLotOf(s, 0, MATCHES_SJ);

        await expect(issueService.create(await issueRequest(s, 0, 10, "HOLD"), SYSTEM_ACTOR))
            .rejects.toMatchObject({ statusCode: 400, code: "QC_ISSUE_CONDITION_INVALID" });
        expect(await qtyAt(s.itemIds[0]!, s.w1.id, "GOOD")).toBe(60);
    });
});

describe("AB9: a REJECT and a non-QC movement on the last GOOD never make stock negative (BR19, D12–D14)", () => {
    test("AB9: a QC REJECT of 5 kg and a movement of 5 kg on the last 5 kg of GOOD: one succeeds, the other is refused with STOCK_INSUFFICIENT, GOOD never negative", async () => {
        const s = await seedDirectScenario();
        const itemId = s.itemIds[0]!;
        await receiveBoth(s);
        await countLotOf(s, 0, countedAs(58, "Selisih timbang"));
        await moveOutGood(itemId, s.w1.id, 53);
        expect(await qtyAt(itemId, s.w1.id, "GOOD")).toBe(5);

        // Both postings wait on the item row lock (lockItemStockItems), so they run one after the other on the same GOOD balance.
        const decision = await decisionRequest(s, { itemIndex: 0, good: 53, reject: 5 });
        const holder = await holdLock(async (tx) => { await tx.$queryRaw`SELECT id FROM items WHERE id = ${itemId} FOR UPDATE`; });
        let settled: PromiseSettledResult<unknown>[];
        try {
            const calls = Promise.allSettled([
                recordSplit(s.incoming.slug, decision, SYSTEM_ACTOR),
                moveOutGood(itemId, s.w1.id, 5),
            ]);
            await waitForLockWaiters(2);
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
        expect(await qtyAt(itemId, s.w1.id, "GOOD")).toBe(0);
        expect(await qtyAt(itemId, s.w1.id, "REJECT")).toBe(decisionWon ? 5 : 0);
    });
});

describe("BR17, BR18: corrections of a DIRECT lot move the destination GOOD back (D12–D14)", () => {
    test("BR18: a DECISION correction returns the 5 kg REJECT to GOOD at W1 and voids the follow-up", async () => {
        const s = await seedDirectScenario();
        await receiveBoth(s);
        await countLotOf(s, 0, countedAs(58, "Selisih timbang"));
        await recordSplit(s.incoming.slug, await decisionRequest(s, { itemIndex: 0, good: 53, reject: 5 }), SYSTEM_ACTOR);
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

        expect(await qtyAt(s.itemIds[0]!, s.w1.id, "GOOD")).toBe(58);
        expect(await qtyAt(s.itemIds[0]!, s.w1.id, "REJECT")).toBe(0);
        const followups = await prisma.purchaseRejectFollowup.findMany({ where: { qc_lot_id: lot.id }, select: { status: true } });
        expect(followups.map((row) => row.status)).toEqual(["VOIDED"]);
    });

    test("BR17: a RECEIVE correction removes the 60 kg GOOD of W1 and PO Open returns to 100", async () => {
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

        expect(await qtyAt(s.itemIds[0]!, s.w1.id, "GOOD")).toBe(0);
        expect(await openQtyOf(s, 0)).toBe(100);
    });
});

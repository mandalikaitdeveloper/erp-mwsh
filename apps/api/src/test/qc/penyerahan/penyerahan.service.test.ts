import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import type { StockCondition } from "@prisma/client";
import { ResponseQCPenyerahanPrintSchema, ResponseQCPenyerahanSchema } from "@erp/shared/qc/penyerahan/penyerahan.schema";
import prisma from "../../../config/prisma.js";
import { changeItemStockReservations, lockItemStockItems, lockItemStockWarehouse, postItemStockEntries } from "../../../lib/item-stock-ledger.js";
import * as incomingService from "../../../modules/application/qc/incoming/incoming.service.js";
import * as issueService from "../../../modules/application/qc/issue/issue.service.js";
import * as penyerahanService from "../../../modules/application/qc/penyerahan/penyerahan.service.js";
import { setMainWarehouse } from "../../fixtures/main-warehouse.js";
import { ensureQcWarehouse } from "../../fixtures/qc-warehouse.js";
import { holdLock, waitForLockWaiters } from "../../fixtures/race.js";
import { itemBalance } from "../../fixtures/transfer.js";
import { cleanupTracking, seedItemTrackingPo } from "../../purchase/tracking/tracking.fixture.js";
import { cleanupShipping } from "../../purchase/tracking/tracking.shipping.fixture.js";
import { TEST_SUPERADMIN_ID } from "../../setup.js";
import { cleanupOpnames, createItemOpnameRow } from "../../warehouse/stock-opname/fixtures.js";
import { cleanupQcIncoming, fakeS3Storage, jakartaDate, SYSTEM_ACTOR } from "../incoming/incoming.fixture.js";
import { addFgLine, cleanupQcItemFixture, clearMainWarehouse, QC_ITEM_WH_PREFIX, seedMainWarehouses, shipItemPo, type MainWarehouses } from "../qc-item.fixture.js";

// S4-2b T16: `Penyerahan` (BR38–BR45) at the service. The system keeps one DRAFT per incoming and destination type in step with the
// lots (DRAFT sync, BR40). "Ajukan" posts GOOD − at Q and GOOD + at the main holder, one posting group per line (BR32); "Balik"
// reverses once (BR42). The receipt, count, and decision are set-up through the services. Set-up lots: `SHR-10` (RM, ROLL × 500 = PCS)
// and, with `fg`, `KTP-GOR` (FG, PCS) for F1. AC49–AC52, AC54–AC60, AC65, BR32, BR34, BR45, and the held-lock races of N10 (L381).
// bun test --serial src/test/qc/penyerahan/penyerahan.service.test.ts
const ROLL_LINE = { unit: "ROLL", ratio: 500, item_unit: "PCS" };

fakeS3Storage();

let warehouses: MainWarehouses;
const cleanupAll = async () => {
    await cleanupOpnames(QC_ITEM_WH_PREFIX);
    await cleanupQcIncoming();
    await cleanupTracking();
    await cleanupShipping();
    await cleanupQcItemFixture();
    await ensureQcWarehouse();
};
beforeEach(async () => {
    await cleanupAll();
    warehouses = await seedMainWarehouses();
});
afterEach(cleanupAll);

type Scenario = Awaited<ReturnType<typeof seed>>;

/** An item PO of `SHR-10` (ROLL) and, with `fg`, `KTP-GOR` (FG, destination F1), shipped: the incoming waits at Q. */
const seed = async (input: { roll?: number; fg?: number } = {}) => {
    const roll = input.roll ?? 3;
    const po = await seedItemTrackingPo({ quantities: [roll], lines: [ROLL_LINE] });
    const fgLine = input.fg === undefined ? null : await addFgLine(po, input.fg);
    const items = [
        { po_item_slug: po.po_item_slugs[0]!, quantity: roll },
        ...(fgLine ? [{ po_item_slug: fgLine.po_item_slug, quantity: input.fg!, destination_warehouse_slug: warehouses.f1.slug }] : []),
    ];
    const { incoming } = await shipItemPo(po, { destination: warehouses.w1.slug, items, sj_number: "SJ-PNY", sj_date: jakartaDate() });
    return { po, fgLine, incoming, shrId: po.item_ids[0]!, ktpId: fgLine?.item_id ?? null };
};

const versions = async (s: Scenario) => ({
    incoming: (await prisma.qCIncoming.findUniqueOrThrow({ where: { id: s.incoming.id }, select: { version: true } })).version,
    po: (await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: s.po.po_id }, select: { version: true } })).version,
});
const lotsOf = (s: Scenario) => prisma.qCLot.findMany({ where: { incoming_id: s.incoming.id }, orderBy: { lot_code: "asc" } });
const lotOfItem = async (s: Scenario, itemId: string, batch?: string) =>
    (await lotsOf(s)).find((lot) => lot.item_id === itemId && (batch === undefined || lot.supplier_batch === batch))!;
const lotBySlug = (slug: string) => prisma.qCLot.findUniqueOrThrow({ where: { slug } });

type Receive = Array<{ po_item_slug: string; qty: number; batch?: string }>;
/** Receive and count every lot to its received quantity (the decision is separate, so a test decides lot by lot). */
const receiveAndCount = async (s: Scenario, rows: Receive) => {
    let v = await versions(s);
    await incomingService.receive(s.incoming.slug, {
        expected_version: v.incoming, expected_po_version: v.po, idempotency_key: crypto.randomUUID(), received_on: jakartaDate(),
        items: rows.map((row) => ({ po_item_slug: row.po_item_slug, received_qty: row.qty, ...(row.batch !== undefined && { supplier_batch: row.batch }) })),
    }, SYSTEM_ACTOR);
    v = await versions(s);
    await incomingService.recordCounts(s.incoming.slug, {
        expected_version: v.incoming, expected_po_version: v.po, idempotency_key: crypto.randomUUID(),
        count_items: (await lotsOf(s)).map((lot) => ({ lot_slug: lot.slug, expected_lot_version: lot.version, matches_sj: false, actual_qty: Number(lot.received_qty), reason: "Hitung" })),
    }, SYSTEM_ACTOR);
};

/** One decision request for the given lots (GOOD and REJECT in the line unit). */
const decide = async (s: Scenario, rows: Array<{ lotSlug: string; good: number; reject?: number }>) => {
    const v = await versions(s);
    return incomingService.recordDecisions(s.incoming.slug, {
        expected_version: v.incoming, idempotency_key: crypto.randomUUID(),
        decision_items: await Promise.all(rows.map(async (row) => ({
            lot_slug: row.lotSlug, expected_lot_version: (await lotBySlug(row.lotSlug)).version, good_qty: row.good, reject_qty: row.reject ?? 0,
            ...((row.reject ?? 0) > 0 && { reason: "Reject fixture" }),
        }))),
    }, SYSTEM_ACTOR);
};

/** The AC49 set-up: 3 ROLL of `SHR-10` received and counted, decided GOOD 2.8 ROLL and REJECT 0.2 ROLL. */
const seedDecided = async (input: { good?: number; reject?: number } = {}) => {
    const s = await seed();
    await receiveAndCount(s, [{ po_item_slug: s.po.po_item_slugs[0]!, qty: 3 }]);
    const lot = await lotOfItem(s, s.shrId);
    await decide(s, [{ lotSlug: lot.slug, good: input.good ?? 2.8, reject: input.reject ?? 0.2 }]);
    return { s, lot };
};

const draftOf = (s: Scenario, kind: "RM" | "FG" = "RM") =>
    prisma.qCPenyerahan.findFirst({ where: { incoming_id: s.incoming.id, destination_kind: kind, status: "DRAFT" }, include: { lines: { include: { lot: true }, orderBy: { id: "asc" } } } });
const draftOrThrow = async (s: Scenario, kind: "RM" | "FG" = "RM") => (await draftOf(s, kind))!;

type Draft = NonNullable<Awaited<ReturnType<typeof draftOf>>>;
const submitDraft = (draft: Draft, qtys: number[], key = crypto.randomUUID()) =>
    penyerahanService.submit(draft.slug, {
        expected_version: draft.version, idempotency_key: key,
        lines: qtys.map((qty, index) => ({ line_slug: draft.lines[index]!.slug, qty })),
    }, SYSTEM_ACTOR);
const reverseDoc = (slug: string, version: number, key = crypto.randomUUID()) =>
    penyerahanService.reverse(slug, { expected_version: version, idempotency_key: key, reason: "Salah serah" }, SYSTEM_ACTOR);

const bal = async (itemId: string, warehouseId: string, condition: StockCondition = "GOOD") => (await itemBalance(itemId, warehouseId, condition)).qty;
const movementsOf = (itemId: string) => prisma.itemStockMovement.findMany({ where: { item_id: itemId }, orderBy: { id: "asc" } });
const lotNumbers = async (slug: string) => {
    const lot = await lotBySlug(slug);
    return { good: Number(lot.good_qty), handed: Number(lot.handed_over_qty), reject: Number(lot.reject_qty), version: lot.version };
};
const rejectionOf = async (promise: Promise<unknown>) => promise.then(() => null, (error: unknown) => error as { statusCode: number; code: string });
/** Posts a ledger entry directly, as an opname post or an adjustment would (test set-up only). */
const adjust = async (itemId: string, itemType: "RM" | "FG", warehouseId: string, delta: number) => {
    await prisma.$transaction(async (tx) => {
        await lockItemStockWarehouse(tx, warehouseId);
        await lockItemStockItems(tx, [itemId]);
        await postItemStockEntries(tx, [{ item_id: itemId, item_type: itemType, warehouse_id: warehouseId, stock_condition: "GOOD", delta }],
            { posting_group_id: crypto.randomUUID(), actor: "test@local", reason: "Penyesuaian uji" });
    });
};

describe("DRAFT sync (BR40)", () => {
    test("a GOOD decision creates the DRAFT with the lot at its remaining GOOD; a lot without a decision has no line (AC51)", async () => {
        const s = await seed();
        await receiveAndCount(s, [{ po_item_slug: s.po.po_item_slugs[0]!, qty: 1, batch: "A" }, { po_item_slug: s.po.po_item_slugs[0]!, qty: 2, batch: "B" }]);
        expect(await draftOf(s)).toBeNull();
        const lotA = await lotOfItem(s, s.shrId, "A");

        await decide(s, [{ lotSlug: lotA.slug, good: 1 }]);

        const draft = await draftOrThrow(s);
        expect(draft).toMatchObject({ status: "DRAFT", penyerahan_number: null, destination_warehouse_id: null, destination_kind: "RM" });
        expect(draft.lines.map((line) => line.lot_id)).toEqual([lotA.id]);
        expect(draft.lines[0]!).toMatchObject({ qty: null, posting_group_id: null });
    });

    test("a decision with REJECT only creates no DRAFT; a DRAFT with no line is deleted when the lot GOOD reaches 0", async () => {
        const rejected = await seed();
        await receiveAndCount(rejected, [{ po_item_slug: rejected.po.po_item_slugs[0]!, qty: 3 }]);
        await decide(rejected, [{ lotSlug: (await lotOfItem(rejected, rejected.shrId)).slug, good: 0, reject: 3 }]);
        expect(await draftOf(rejected)).toBeNull();

        const { s, lot } = await seedDecided({ good: 3, reject: 0 });
        const draft = await draftOrThrow(s);
        const created = await issueService.create({
            type: "CONSUMPTION", purpose: "SAMPLING", occurred_on: jakartaDate(), recipient_name: "Lab QC", reason: "Sampel uji",
            idempotency_key: crypto.randomUUID(),
            items: [{ lot_slug: lot.slug, expected_lot_version: (await lotBySlug(lot.slug)).version, source_condition: "GOOD", qty: 3 }],
        }, SYSTEM_ACTOR);

        expect(created.issue.status).toBe("POSTED");
        expect(await prisma.qCPenyerahan.count({ where: { id: draft.id } })).toBe(0);
        expect(await prisma.qCPenyerahanLine.count({ where: { penyerahan_id: draft.id } })).toBe(0);
    });
});

describe("AC49: a partial submit posts the line quantity; the rest goes to the next DRAFT", () => {
    test("DRAFT 2.8 ROLL; submit 2 ROLL → Q −1,000, W1 +1,000, remaining 0.8; next DRAFT 0.8 → 400 PCS; REJECT stays", async () => {
        const { s, lot } = await seedDecided();
        const draft = await draftOrThrow(s);
        expect(Number(draft.lines[0]!.lot.good_qty)).toBe(2.8);
        expect(await bal(s.shrId, warehouses.qc.id, "GOOD")).toBe(1400);
        expect(await bal(s.shrId, warehouses.qc.id, "REJECT")).toBe(100);
        const baseline = (await movementsOf(s.shrId)).length;

        const first = await submitDraft(draft, [2]);

        expect(first.replayed).toBe(false);
        expect(ResponseQCPenyerahanSchema.safeParse(first.penyerahan).success).toBe(true);
        expect(first.penyerahan).toMatchObject({ status: "POSTED", destination_kind: "RM", version: draft.version + 1 });
        expect(first.penyerahan.penyerahan_number).toMatch(/^QCP-\d{6}-\d{5}$/);
        expect(first.penyerahan.destination_warehouse).toMatchObject({ slug: warehouses.w1.slug });
        expect(first.penyerahan.lines[0]!).toMatchObject({ qty: 2, item_unit_qty: 1000, remaining_good_qty: 0.8 });
        expect(await bal(s.shrId, warehouses.qc.id, "GOOD")).toBe(400);
        expect(await bal(s.shrId, warehouses.w1.id, "GOOD")).toBe(1000);
        expect(await lotNumbers(lot.slug)).toMatchObject({ good: 0.8, handed: 2 });
        expect((await movementsOf(s.shrId)).length - baseline).toBe(2);
        const next = await draftOrThrow(s);
        expect(next.id).not.toBe(draft.id);
        expect(next.lines.map((line) => Number(line.lot.good_qty))).toEqual([0.8]);

        const second = await submitDraft(next, [0.8]);

        expect(second.penyerahan.lines[0]!).toMatchObject({ qty: 0.8, item_unit_qty: 400 });
        expect(await bal(s.shrId, warehouses.qc.id, "GOOD")).toBe(0);
        expect(await bal(s.shrId, warehouses.w1.id, "GOOD")).toBe(1400);
        expect(await bal(s.shrId, warehouses.qc.id, "REJECT")).toBe(100);
        expect(await lotNumbers(lot.slug)).toMatchObject({ good: 0, handed: 2.8 });
        expect(await draftOf(s)).toBeNull();
    });
});

describe("AC50: an FG item goes to the main FG holder in whole PCS (BR15)", () => {
    test("`KTP-GOR` to F1 100 PCS passes; 10.5 → 422 QC_ITEM_UNIT_QTY_INVALID and nothing posts", async () => {
        const s = await seed({ fg: 100 });
        await receiveAndCount(s, [{ po_item_slug: s.po.po_item_slugs[0]!, qty: 3 }, { po_item_slug: s.fgLine!.po_item_slug, qty: 100 }]);
        const ktpLot = await lotOfItem(s, s.ktpId!);
        await decide(s, [{ lotSlug: ktpLot.slug, good: 100 }]);
        const draft = await draftOrThrow(s, "FG");
        expect(await draftOf(s, "RM")).toBeNull();
        const baseline = (await movementsOf(s.ktpId!)).length;

        const refused = await rejectionOf(submitDraft(draft, [10.5]));

        expect(refused).toMatchObject({ statusCode: 422, code: "QC_ITEM_UNIT_QTY_INVALID" });
        expect((await movementsOf(s.ktpId!)).length).toBe(baseline);
        expect((await prisma.qCPenyerahan.findUniqueOrThrow({ where: { id: draft.id } })).status).toBe("DRAFT");

        const posted = await submitDraft(draft, [100]);

        expect(posted.penyerahan).toMatchObject({ status: "POSTED", destination_kind: "FG" });
        expect(posted.penyerahan.destination_warehouse).toMatchObject({ slug: warehouses.f1.slug });
        expect(await bal(s.ktpId!, warehouses.qc.id, "GOOD")).toBe(0);
        expect(await bal(s.ktpId!, warehouses.f1.id, "GOOD")).toBe(100);
    });
});

describe("AC51: a line above the remaining GOOD is refused", () => {
    test("1 ROLL above the 0.8 ROLL of the next DRAFT → 422 QC_PENYERAHAN_QTY_INVALID; a line of another DRAFT → 422 QC_PENYERAHAN_LINE_INVALID", async () => {
        const { s } = await seedDecided();
        await submitDraft(await draftOrThrow(s), [2]);
        const next = await draftOrThrow(s);

        const above = await rejectionOf(submitDraft(next, [1]));
        const foreign = await rejectionOf(penyerahanService.submit(next.slug, {
            expected_version: next.version, idempotency_key: crypto.randomUUID(), lines: [{ line_slug: "qcpl-of-another-draft", qty: 0.5 }],
        }, SYSTEM_ACTOR));

        expect(above).toMatchObject({ statusCode: 422, code: "QC_PENYERAHAN_QTY_INVALID" });
        expect(foreign).toMatchObject({ statusCode: 422, code: "QC_PENYERAHAN_LINE_INVALID" });
        expect(await bal(s.shrId, warehouses.w1.id, "GOOD")).toBe(1000);
    });
});

describe("AC52: the item GOOD at Q must cover the line (BR39)", () => {
    test("GOOD at Q 600 PCS → 2 ROLL (1,000) answers 400 STOCK_INSUFFICIENT, 1 ROLL (500) passes", async () => {
        const { s } = await seedDecided();
        await adjust(s.shrId, "RM", warehouses.qc.id, -800);
        expect(await bal(s.shrId, warehouses.qc.id, "GOOD")).toBe(600);
        const draft = await draftOrThrow(s);

        const refused = await rejectionOf(submitDraft(draft, [2]));

        expect(refused).toMatchObject({ statusCode: 400, code: "STOCK_INSUFFICIENT" });
        expect(await bal(s.shrId, warehouses.w1.id, "GOOD")).toBe(0);
        expect((await draftOrThrow(s)).id).toBe(draft.id);

        const passed = await submitDraft(await draftOrThrow(s), [1]);

        expect(passed.penyerahan.status).toBe("POSTED");
        expect(await bal(s.shrId, warehouses.qc.id, "GOOD")).toBe(100);
        expect(await bal(s.shrId, warehouses.w1.id, "GOOD")).toBe(500);
    });
});

describe("AC55, AC56: the reversal posts the opposite entries once", () => {
    test("reverse → W1 −1,000, Q +1,000, remaining 2 ROLL; a second reverse → 409; the lot audit has two entries with number, actor, and time", async () => {
        const { s, lot } = await seedDecided();
        const posted = (await submitDraft(await draftOrThrow(s), [2])).penyerahan;
        await submitDraft(await draftOrThrow(s), [0.8]);
        expect(await bal(s.shrId, warehouses.w1.id, "GOOD")).toBe(1400);

        const reversed = await reverseDoc(posted.slug, posted.version);

        expect(reversed.penyerahan).toMatchObject({ status: "REVERSED", reverse_reason: "Salah serah", version: posted.version + 1 });
        expect(reversed.penyerahan.reversed_at).not.toBeNull();
        expect(await bal(s.shrId, warehouses.w1.id, "GOOD")).toBe(400);
        expect(await bal(s.shrId, warehouses.qc.id, "GOOD")).toBe(1000);
        expect(await lotNumbers(lot.slug)).toMatchObject({ good: 2, handed: 0.8 });
        expect(Number((await draftOrThrow(s)).lines[0]!.lot.good_qty)).toBe(2);
        const line = await prisma.qCPenyerahanLine.findFirstOrThrow({ where: { penyerahan: { slug: posted.slug } } });
        expect(line.reverse_posting_group_id).not.toBeNull();
        expect(line.reverse_posting_group_id).not.toBe(line.posting_group_id);

        const again = await rejectionOf(reverseDoc(posted.slug, reversed.penyerahan.version));
        expect(again).toMatchObject({ statusCode: 409, code: "QC_PENYERAHAN_STATE_INVALID" });

        const events = await prisma.qCAuditEvent.findMany({
            where: { incoming_id: s.incoming.id, source_type: "QC_PENYERAHAN", source_id: line.penyerahan_id },
            orderBy: { created_at: "asc" },
        });
        expect(events.map((event) => event.event_type)).toEqual(["PENYERAHAN_POSTED", "PENYERAHAN_REVERSED"]);
        for (const event of events) {
            expect(event).toMatchObject({ lot_id: lot.id, actor_email: SYSTEM_ACTOR.email });
            expect(event.created_at).toBeInstanceOf(Date);
            expect(event.payload).toMatchObject({ penyerahan_number: posted.penyerahan_number });
        }
        expect(events[0]!.posting_group_id).toBe(line.posting_group_id);
        expect(events[1]!.posting_group_id).toBe(line.reverse_posting_group_id);
    });

    test("GOOD Tersedia at W1 600 (800 reserved of 1,400) → the reversal of 1,000 answers 400 STOCK_INSUFFICIENT and nothing posts", async () => {
        const { s } = await seedDecided();
        const posted = (await submitDraft(await draftOrThrow(s), [2])).penyerahan;
        await submitDraft(await draftOrThrow(s), [0.8]);
        await prisma.$transaction(async (tx) => {
            await lockItemStockWarehouse(tx, warehouses.w1.id);
            await lockItemStockItems(tx, [s.shrId]);
            await changeItemStockReservations(tx, [{ item_id: s.shrId, item_type: "RM", warehouse_id: warehouses.w1.id, stock_condition: "GOOD", reserve_delta: 800 }]);
        });

        const refused = await rejectionOf(reverseDoc(posted.slug, posted.version));

        expect(refused).toMatchObject({ statusCode: 400, code: "STOCK_INSUFFICIENT" });
        expect(await bal(s.shrId, warehouses.w1.id, "GOOD")).toBe(1400);
        expect((await prisma.qCPenyerahan.findUniqueOrThrow({ where: { slug: posted.slug } })).status).toBe("POSTED");
    });
});

describe("AC57: the document goes to the current main holder (BR44)", () => {
    test("mark moved to W2 after the DRAFT → W2 +500, W1 unchanged, the document shows W2", async () => {
        const s = await seed({ roll: 1 });
        await receiveAndCount(s, [{ po_item_slug: s.po.po_item_slugs[0]!, qty: 1 }]);
        await decide(s, [{ lotSlug: (await lotOfItem(s, s.shrId)).slug, good: 1 }]);
        const draft = await draftOrThrow(s);
        await setMainWarehouse("RAW_MATERIAL", warehouses.w2.id);

        const read = await penyerahanService.detail(draft.slug, SYSTEM_ACTOR);
        const posted = await submitDraft(draft, [1]);

        expect(read.destination_warehouse).toMatchObject({ slug: warehouses.w2.slug });
        expect(posted.penyerahan.destination_warehouse).toMatchObject({ slug: warehouses.w2.slug });
        expect(await bal(s.shrId, warehouses.w2.id, "GOOD")).toBe(500);
        expect(await bal(s.shrId, warehouses.w1.id, "GOOD")).toBe(0);
    });
});

describe("AC58, BR45: a correction of a lot with a posted Penyerahan is refused", () => {
    test("count correction and decision correction → 409 QC_LOT_HANDED_OVER; after the reversal the decision correction passes", async () => {
        const { s, lot } = await seedDecided({ good: 3, reject: 0 });
        const posted = (await submitDraft(await draftOrThrow(s), [1])).penyerahan;
        const decision = await prisma.qCDecision.findFirstOrThrow({ where: { lot_id: lot.id } });
        const count = await prisma.qCCount.findFirstOrThrow({ where: { lot_id: lot.id } });
        const correct = async (kind: "COUNT" | "DECISION", sourceSlug: string) => {
            const v = await versions(s);
            return incomingService.correct(s.incoming.slug, {
                expected_version: v.incoming, expected_po_version: v.po, idempotency_key: crypto.randomUUID(),
                correction_kind: kind, source_event_slug: sourceSlug, reason: "Koreksi uji",
            }, SYSTEM_ACTOR);
        };

        const countRefused = await rejectionOf(correct("COUNT", count.slug));
        const decisionRefused = await rejectionOf(correct("DECISION", decision.slug));

        expect(countRefused).toMatchObject({ statusCode: 409, code: "QC_LOT_HANDED_OVER" });
        expect(decisionRefused).toMatchObject({ statusCode: 409, code: "QC_LOT_HANDED_OVER" });
        expect(await lotNumbers(lot.slug)).toMatchObject({ good: 2, handed: 1 });

        await reverseDoc(posted.slug, posted.version);
        await correct("DECISION", decision.slug);

        expect(await lotNumbers(lot.slug)).toMatchObject({ good: 0, handed: 0 });
        expect(await draftOf(s)).toBeNull();
    });
});

describe("AC59: an opname freezes the Warehouse (BR38)", () => {
    test("opname at W1 → submit answers 409 STOCK_WAREHOUSE_FROZEN and nothing posts; the DRAFT stays", async () => {
        const { s } = await seedDecided();
        const draft = await draftOrThrow(s);
        await createItemOpnameRow({ warehouseId: warehouses.w1.id, pjId: TEST_SUPERADMIN_ID, status: "COUNTING" });

        const refused = await rejectionOf(submitDraft(draft, [2]));

        expect(refused).toMatchObject({ statusCode: 409, code: "STOCK_WAREHOUSE_FROZEN" });
        expect(await bal(s.shrId, warehouses.qc.id, "GOOD")).toBe(1400);
        expect((await draftOrThrow(s)).id).toBe(draft.id);
    });
});

describe("AC60: REJECT never leaves Q through a Penyerahan (BR46)", () => {
    test("no line takes REJECT: after both submits REJECT 100 PCS stays at Q and no DRAFT remains", async () => {
        const { s, lot } = await seedDecided();
        await submitDraft(await draftOrThrow(s), [2]);
        await submitDraft(await draftOrThrow(s), [0.8]);

        expect(await draftOf(s)).toBeNull();
        expect(await bal(s.shrId, warehouses.qc.id, "REJECT")).toBe(100);
        expect(await lotNumbers(lot.slug)).toMatchObject({ reject: 0.2 });
        // The transfer draft from Q stays refused by the existing rule (warehouse/transfer/transfer.draft.service.test.ts AC3).
    });
});

describe("AC65: the DRAFT line follows the remaining GOOD of its lot", () => {
    test("partial submit → new DRAFT 0.8; reversal → 2.8; LOAN issue 1 ROLL → 1.8 and a stale version 409; issue reversal → 2.8", async () => {
        const { s, lot } = await seedDecided();
        const first = await submitDraft(await draftOrThrow(s), [2]);
        const remainder = await draftOrThrow(s);
        expect(Number(remainder.lines[0]!.lot.good_qty)).toBe(0.8);

        await reverseDoc(first.penyerahan.slug, first.penyerahan.version);
        const restored = await draftOrThrow(s);
        expect(restored.id).toBe(remainder.id);
        expect(Number(restored.lines[0]!.lot.good_qty)).toBe(2.8);
        expect(restored.version).toBeGreaterThan(remainder.version);

        const issued = await issueService.create({
            type: "LOAN", purpose: "SAMPLING", occurred_on: jakartaDate(), recipient_name: "Lab QC", custodian_location: "Lab R&D", due_date: jakartaDate(7),
            idempotency_key: crypto.randomUUID(),
            items: [{ lot_slug: lot.slug, expected_lot_version: (await lotBySlug(lot.slug)).version, source_condition: "GOOD", qty: 1 }],
        }, SYSTEM_ACTOR);
        const afterIssue = await draftOrThrow(s);
        expect(Number(afterIssue.lines[0]!.lot.good_qty)).toBe(1.8);
        expect(afterIssue.version).toBeGreaterThan(restored.version);
        const stale = await rejectionOf(submitDraft(restored, [1]));
        expect(stale).toMatchObject({ statusCode: 409, code: "STALE_VERSION" });

        await issueService.reverse(issued.issue.slug, { expected_version: issued.issue.version, idempotency_key: crypto.randomUUID(), reason: "Salah catat" }, SYSTEM_ACTOR);

        expect(Number((await draftOrThrow(s)).lines[0]!.lot.good_qty)).toBe(2.8);
    });
});

describe("BR34: the submit needs the main holder of its type", () => {
    test("no main RM holder → 409 WAREHOUSE_MAIN_NOT_SET, nothing posts; the DRAFT stays", async () => {
        const { s } = await seedDecided();
        const draft = await draftOrThrow(s);
        await clearMainWarehouse("RAW_MATERIAL");

        const refused = await rejectionOf(submitDraft(draft, [2]));

        expect(refused).toMatchObject({ statusCode: 409, code: "WAREHOUSE_MAIN_NOT_SET" });
        expect(await bal(s.shrId, warehouses.qc.id, "GOOD")).toBe(1400);
        expect((await draftOrThrow(s)).id).toBe(draft.id);
    });
});

describe("BR32: one movement per line and Warehouse, each line in its own posting group", () => {
    test("two lots in one document → two groups; each group holds GOOD − at Q and GOOD + at W1", async () => {
        const s = await seed();
        await receiveAndCount(s, [{ po_item_slug: s.po.po_item_slugs[0]!, qty: 1, batch: "A" }, { po_item_slug: s.po.po_item_slugs[0]!, qty: 2, batch: "B" }]);
        await decide(s, (await lotsOf(s)).map((lot) => ({ lotSlug: lot.slug, good: Number(lot.hold_qty) })));
        const draft = await draftOrThrow(s);
        expect(draft.lines.length).toBe(2);
        const baseline = (await movementsOf(s.shrId)).length;

        // The DRAFT lines come in id order; each line takes the whole remaining GOOD of its lot (1 ROLL and 2 ROLL).
        const posted = await submitDraft(draft, draft.lines.map((line) => Number(line.lot.good_qty)));

        const lines = await prisma.qCPenyerahanLine.findMany({ where: { penyerahan: { slug: posted.penyerahan.slug } } });
        expect(new Set(lines.map((line) => line.posting_group_id)).size).toBe(2);
        const added = (await movementsOf(s.shrId)).slice(baseline);
        expect(added.length).toBe(4);
        for (const line of lines) {
            const group = added.filter((movement) => movement.posting_group_id === line.posting_group_id);
            expect(group.map((movement) => [movement.warehouse_id, Number(movement.qty_after) - Number(movement.qty_before)].join(":")).sort())
                .toEqual([`${warehouses.qc.id}:-${Number(line.qty) * 500}`, `${warehouses.w1.id}:${Number(line.qty) * 500}`].sort());
        }
    });
});

describe("reads: detail, list, and print", () => {
    test("a DRAFT shows the current holder and no number; the print of a DRAFT answers 409; the print of a POSTED document has its lines", async () => {
        const { s } = await seedDecided();
        const draft = await draftOrThrow(s);

        const read = await penyerahanService.detail(draft.slug, SYSTEM_ACTOR);
        const listed = await penyerahanService.list({ page: 1, take: 50, status: "DRAFT" }, SYSTEM_ACTOR);
        const printDraft = await rejectionOf(penyerahanService.print(draft.slug, SYSTEM_ACTOR));

        expect(read).toMatchObject({ status: "DRAFT", penyerahan_number: null, destination_warehouse: { slug: warehouses.w1.slug } });
        expect(read.lines[0]!).toMatchObject({ qty: null, item_unit_qty: null, remaining_good_qty: 2.8 });
        expect(listed.items.map((row) => row.slug)).toContain(draft.slug);
        expect(listed.items.find((row) => row.slug === draft.slug)).toMatchObject({ line_count: 1, penyerahan_number: null });
        expect(printDraft).toMatchObject({ statusCode: 409, code: "QC_PENYERAHAN_STATE_INVALID" });

        const posted = await submitDraft(draft, [2]);
        const printed = await penyerahanService.print(posted.penyerahan.slug, SYSTEM_ACTOR);

        expect(ResponseQCPenyerahanPrintSchema.safeParse(printed).success).toBe(true);
        expect(printed.lines[0]!).toMatchObject({ qty: 2, item_unit_qty: 1000, unit: { name: "ROLL" }, item_unit: { name: "PCS" } });
        expect(printed.destination_warehouse.slug).toBe(warehouses.w1.slug);
    });
});

describe("idempotency (BR41, AC54)", () => {
    test("the same key and payload returns the first document and posts once; the same key with another quantity → 409 IDEMPOTENCY_CONFLICT", async () => {
        const { s } = await seedDecided();
        const draft = await draftOrThrow(s);
        const key = crypto.randomUUID();

        const first = await submitDraft(draft, [2], key);
        const replay = await submitDraft(draft, [2], key);
        const conflict = await rejectionOf(submitDraft(draft, [1], key));

        expect(replay.replayed).toBe(true);
        expect(replay.penyerahan.slug).toBe(first.penyerahan.slug);
        expect(conflict).toMatchObject({ statusCode: 409, code: "IDEMPOTENCY_CONFLICT" });
        expect(await bal(s.shrId, warehouses.w1.id, "GOOD")).toBe(1000);
        expect(await prisma.qCPenyerahan.count({ where: { incoming_id: s.incoming.id, status: "POSTED" } })).toBe(1);
    });
});

// ─── Held-lock races (L381, N10): every writer takes the incoming row lock first, so the writers wait in the order they queued ──────
const holdIncoming = (incomingId: string) =>
    holdLock(async (tx) => { await tx.$queryRaw`SELECT id FROM qc_incomings WHERE id = ${incomingId}::uuid FOR UPDATE`; });

describe("races on one incoming (BR39, BR41)", () => {
    test("AC54: two submits of one DRAFT with two keys → one document; the other answers 409 QC_PENYERAHAN_STATE_INVALID; stock moves once", async () => {
        const { s } = await seedDecided();
        const draft = await draftOrThrow(s);
        const hold = await holdIncoming(s.incoming.id);

        const one = submitDraft(draft, [2]).then((value) => ({ value }), (error: unknown) => ({ error: error as { code: string; statusCode: number } }));
        await waitForLockWaiters(1);
        const two = submitDraft(draft, [2]).then((value) => ({ value }), (error: unknown) => ({ error: error as { code: string; statusCode: number } }));
        await waitForLockWaiters(2);
        await hold.release();
        const results = await Promise.all([one, two]);

        expect("value" in results[0]).toBe(true);
        expect(results[1]).toMatchObject({ error: { statusCode: 409, code: "QC_PENYERAHAN_STATE_INVALID" } });
        expect(await prisma.qCPenyerahan.count({ where: { incoming_id: s.incoming.id, status: "POSTED" } })).toBe(1);
        expect(await bal(s.shrId, warehouses.w1.id, "GOOD")).toBe(1000);
        expect(await bal(s.shrId, warehouses.qc.id, "GOOD")).toBe(400);
    });

    test("a decision (DRAFT sync) queued before a submit of the same DRAFT → the submit answers 409 STALE_VERSION and nothing posts", async () => {
        const s = await seed();
        await receiveAndCount(s, [{ po_item_slug: s.po.po_item_slugs[0]!, qty: 1, batch: "A" }, { po_item_slug: s.po.po_item_slugs[0]!, qty: 2, batch: "B" }]);
        const [lotA, lotB] = [await lotOfItem(s, s.shrId, "A"), await lotOfItem(s, s.shrId, "B")];
        await decide(s, [{ lotSlug: lotA.slug, good: 1 }]);
        const draft = await draftOrThrow(s);
        const hold = await holdIncoming(s.incoming.id);

        const deciding = decide(s, [{ lotSlug: lotB.slug, good: 2 }]);
        await waitForLockWaiters(1);
        const submitting = rejectionOf(submitDraft(draft, [1]));
        await waitForLockWaiters(2);
        await hold.release();
        await deciding;

        expect(await submitting).toMatchObject({ statusCode: 409, code: "STALE_VERSION" });
        const current = await draftOrThrow(s);
        expect(current.id).toBe(draft.id);
        expect(current.lines.length).toBe(2);
        expect(await bal(s.shrId, warehouses.w1.id, "GOOD")).toBe(0);
    });

    test("a submit queued before a decision of another lot → the document posts whole; the decision adds its lot to a new DRAFT (no partial write)", async () => {
        const s = await seed();
        await receiveAndCount(s, [{ po_item_slug: s.po.po_item_slugs[0]!, qty: 1, batch: "A" }, { po_item_slug: s.po.po_item_slugs[0]!, qty: 2, batch: "B" }]);
        const [lotA, lotB] = [await lotOfItem(s, s.shrId, "A"), await lotOfItem(s, s.shrId, "B")];
        await decide(s, [{ lotSlug: lotA.slug, good: 1 }]);
        const draft = await draftOrThrow(s);
        const hold = await holdIncoming(s.incoming.id);

        const submitting = submitDraft(draft, [1]);
        await waitForLockWaiters(1);
        const deciding = decide(s, [{ lotSlug: lotB.slug, good: 2 }]);
        await waitForLockWaiters(2);
        await hold.release();
        const posted = await submitting;
        await deciding;

        expect(posted.penyerahan.status).toBe("POSTED");
        const lines = await prisma.qCPenyerahanLine.findMany({ where: { penyerahan: { slug: posted.penyerahan.slug } } });
        expect(lines.every((line) => line.qty !== null && line.posting_group_id !== null)).toBe(true);
        const next = await draftOrThrow(s);
        expect(next.id).not.toBe(draft.id);
        expect(next.lines.map((line) => line.lot_id)).toEqual([lotB.id]);
        expect(await bal(s.shrId, warehouses.w1.id, "GOOD")).toBe(500);
    });

    test("BR39: a goods issue queued behind a submit of the same lot sees the remaining GOOD after the submit → 400 STOCK_INSUFFICIENT, no issue", async () => {
        const { s, lot } = await seedDecided({ good: 3, reject: 0 });
        const draft = await draftOrThrow(s);
        const lotVersion = (await lotBySlug(lot.slug)).version;
        const hold = await holdIncoming(s.incoming.id);

        const submitting = submitDraft(draft, [2.5]);
        await waitForLockWaiters(1);
        const issuing = rejectionOf(issueService.create({
            type: "CONSUMPTION", purpose: "SAMPLING", occurred_on: jakartaDate(), recipient_name: "Lab QC", reason: "Sampel uji",
            idempotency_key: crypto.randomUUID(), items: [{ lot_slug: lot.slug, expected_lot_version: lotVersion, source_condition: "GOOD", qty: 1 }],
        }, SYSTEM_ACTOR));
        await waitForLockWaiters(2);
        await hold.release();
        await submitting;

        // The issue holds the lot version it read before the submit; either guard (stale lot version or the shortage) refuses it.
        const refused = await issuing;
        expect(refused).not.toBeNull();
        expect([400, 409]).toContain(refused!.statusCode);
        expect(await prisma.qCIssue.count()).toBe(0);
        expect(await lotNumbers(lot.slug)).toMatchObject({ good: 0.5, handed: 2.5 });
    });
});

import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import type { StockCondition } from "@prisma/client";
import prisma from "../../../config/prisma.js";
import * as incomingService from "../../../modules/application/qc/incoming/incoming.service.js";
import * as issueService from "../../../modules/application/qc/issue/issue.service.js";
import * as penyerahanService from "../../../modules/application/qc/penyerahan/penyerahan.service.js";
import * as countService from "../../../modules/application/warehouse/stock-opname/count/count.service.js";
import * as planService from "../../../modules/application/warehouse/stock-opname/plan/plan.service.js";
import { create as createDisposal } from "../../../modules/application/warehouse/stock/disposal/disposal.service.js";
import { ResponseStockOpnameItemSchema } from "@erp/shared/warehouse/stock-opname/stock-opname.schema";
import { ensureQcWarehouse } from "../../fixtures/qc-warehouse.js";
import { itemBalance } from "../../fixtures/transfer.js";
import { cleanupTracking, seedItemTrackingPo } from "../../purchase/tracking/tracking.fixture.js";
import { cleanupShipping } from "../../purchase/tracking/tracking.shipping.fixture.js";
import { countBody, countItem, NO_WEIGHT } from "../../qc/incoming/incoming.count-body.fixture.js";
import { cleanupQcIncoming, fakeS3Storage, jakartaDate, SYSTEM_ACTOR } from "../../qc/incoming/incoming.fixture.js";
import { recordSplit, splitBody } from "../../qc/incoming/incoming.split-decision.fixture.js";
import { receiveBody, RECEIVER } from "../../qc/penyerahan/penyerahan.fixture.js";
import { cleanupQcItemFixture, seedMainWarehouses, shipItemPo } from "../../qc/qc-item.fixture.js";
import { cleanupItemStock, newItem, postStock } from "../stock/stock.fixture.js";
import { PERM, actorOf, cleanupOpnames, cleanupRbacFixtures, createItemOpnameRow, createPerson, postStartedItemOpname, systemActor, type Person } from "./fixtures.js";

// S4-2c T12: the item opname at the QC Warehouse Q (README BR49, AC63; plan N8). It counts GOOD only, lists the items with a balance
// other than 0 at Q, and freezes Q for every ledger writer (item-stock BR8). The posting changes the item balance only, never a lot.
// Real Postgres; stock enters through the ledger and the QC services. `iqo-` is the prefix of this file.
// bun test --serial src/test/warehouse/stock-opname/stock-opname.qc-warehouse.test.ts
const P = "iqo-";
const SHR = `${P}shr-10`;
const KTP = `${P}ktp-gor`;
const NOISE = `${P}noise`;
const ROLL_LINE = { unit: "ROLL", ratio: 500, item_unit: "PCS" };
const all = { all: true } as const;

fakeS3Storage();

let qc = { id: "", slug: "" };
let pj: Person;
let approver: Person;
type Failure = { statusCode: number; code: string };
const rejectionOf = async (promise: Promise<unknown>) => promise.then(() => null, (error: unknown) => error as Failure);

async function cleanupAll() {
    // The RM disposal drafts at Q hold lines and movements that point to the items (BR47): they go first.
    const atQ = { warehouse: { stock_role: "QC_INCOMING" as const } };
    await prisma.itemStockDocumentAttachment.deleteMany({ where: { disposal: atQ } });
    await prisma.itemStockMovement.deleteMany({ where: { disposal_id: { not: null }, ...atQ } });
    await prisma.itemStockDisposalLine.deleteMany({ where: { disposal: atQ } });
    await prisma.itemStockDisposal.deleteMany({ where: atQ });
    await cleanupOpnames(P);
    await cleanupQcIncoming();
    await cleanupTracking();
    await cleanupShipping();
    await cleanupQcItemFixture();
    await cleanupItemStock(P);
    await ensureQcWarehouse();
}

beforeAll(async () => {
    await cleanupRbacFixtures("iqo");
    await cleanupAll();
    pj = await createPerson("iqo", "pj", ["warehouse:read", PERM.read, PERM.write]);
    approver = await createPerson("iqo", "approver", ["warehouse:read", PERM.read, PERM.approve]);
});
beforeEach(async () => {
    await cleanupAll();
    qc = await ensureQcWarehouse();
});
afterEach(cleanupAll);
afterAll(async () => {
    await cleanupAll();
    await cleanupRbacFixtures("iqo");
});

const bal = async (itemId: string, condition: StockCondition) => (await itemBalance(itemId, qc.id, condition)).qty;
const planAtQ = () =>
    planService.create({ warehouse_slug: qc.slug, scheduled_on: "2026-11-28", pic_account_id: pj.id, idempotency_key: randomUUID() }, actorOf(pj), all);
const lines = async (opnameId: string) => {
    const rows = await prisma.stockOpnameItem.findMany({ where: { stock_opname_id: opnameId }, include: { item: { select: { sku: true } } } });
    return Object.fromEntries(rows.map((row) => [row.item?.sku ?? "?", Number(row.system_qty)]));
};

describe("AC63: the opname at Q counts GOOD only and lists the items with a balance", () => {
    test("plan, PJ options, start: the list holds SHR-10 and KTP-GOR only (GOOD 1,400 and 100; REJECT 100 does not add a line)", async () => {
        const shr = await newItem("RM", SHR, "IQO SHR-10");
        const ktp = await newItem("FG", KTP, "IQO KTP-GOR");
        await newItem("RM", NOISE, "IQO RM without a balance");
        await postStock(qc.id, [
            { itemId: shr, itemType: "RM", delta: 1400 },
            { itemId: shr, itemType: "RM", condition: "REJECT", delta: 100 },
            { itemId: ktp, itemType: "FG", delta: 100 },
        ]);

        const options = await planService.picOptions({ warehouse: qc.slug }, all);
        const { opname } = await planAtQ();
        const detail = await countService.start(opname.slug, actorOf(pj), all);

        expect(options.map((option) => option.id)).toContain(pj.id);
        expect(detail).toMatchObject({ status: "COUNTING", stock_period: null, summary: { item_count: 2 } });
        const row = await prisma.stockOpname.findUniqueOrThrow({ where: { slug: opname.slug } });
        expect(await lines(row.id)).toEqual({ [SHR]: 1400, [KTP]: 100 });
        const page = await planService.listItems(opname.slug, { page: 1, take: 100, sortOrder: "asc", uncounted_only: false, outside_only: false, extreme_only: false, sortBy: "group" }, all);
        for (const item of page.items) expect(ResponseStockOpnameItemSchema.safeParse(item).success).toBe(true);
    });

    test("an added item and an item option work at Q; the added line starts at its GOOD on hand", async () => {
        const shr = await newItem("RM", SHR, "IQO SHR-10");
        const extra = await newItem("RM", `${P}extra`, "IQO extra");
        await postStock(qc.id, [{ itemId: shr, itemType: "RM", delta: 10 }]);
        const row = await startAtQ();

        const options = await countService.itemOptions(row.slug, { take: 50, search: `${P}extra` }, all);
        await countService.addItem(row.slug, { item_id: extra, counted_qty: 3, idempotency_key: randomUUID() }, actorOf(pj), all);

        expect(options.map((option) => option.id)).toEqual([extra]);
        expect(await lines(row.id)).toEqual({ [SHR]: 10, [`${P}extra`]: 0 });
    });

    test("while the opname is active, Terima Fisik at Q answers 409 STOCK_WAREHOUSE_FROZEN and nothing posts; after cancel it passes", async () => {
        const warehouses = await seedMainWarehouses();
        const s = await seedIncoming(warehouses.w1.slug);
        const shr = await newItem("RM", SHR, "IQO SHR-10");
        await postStock(qc.id, [{ itemId: shr, itemType: "RM", delta: 5 }]);
        const row = await startAtQ();
        const movementsBefore = await prisma.itemStockMovement.count({ where: { item_id: s.shrId } });

        const refused = await rejectionOf(receive(s));

        expect(refused).toMatchObject({ statusCode: 409, code: "STOCK_WAREHOUSE_FROZEN" });
        expect(await prisma.itemStockMovement.count({ where: { item_id: s.shrId } })).toBe(movementsBefore);
        await prisma.stockOpname.update({ where: { id: row.id }, data: { status: "CANCELLED" } });
        await receive(s);
        expect(await bal(s.shrId, "HOLD")).toBeGreaterThan(0);
    });

    test("an approved count of 1,350 posts GOOD −50 PCS at Q, leaves REJECT 100, and changes no lot quantity", async () => {
        const shr = await newItem("RM", SHR, "IQO SHR-10");
        const ktp = await newItem("FG", KTP, "IQO KTP-GOR");
        await postStock(qc.id, [
            { itemId: shr, itemType: "RM", delta: 1400 },
            { itemId: shr, itemType: "RM", condition: "REJECT", delta: 100 },
            { itemId: ktp, itemType: "FG", delta: 100 },
        ]);
        const row = await startAtQ();

        await postStartedItemOpname(row, { counts: { [shr]: 1350 }, pj, approver });

        expect(await bal(shr, "GOOD")).toBe(1350);
        expect(await bal(shr, "REJECT")).toBe(100);
        expect(await bal(ktp, "GOOD")).toBe(100);
        const moves = await prisma.itemStockMovement.findMany({ where: { stock_opname_id: row.id } });
        expect(moves.map((move) => [move.item_id, move.stock_condition, Number(move.qty_after) - Number(move.qty_before)])).toEqual([[shr, "GOOD", -50]]);
        expect((await prisma.stockOpname.findUniqueOrThrow({ where: { id: row.id } })).status).toBe("POSTED");
    });

    test("an approved count at Q does not change the quantities of the QC lot of the same item", async () => {
        const warehouses = await seedMainWarehouses();
        const s = await seedIncoming(warehouses.w1.slug);
        const lot = await decidedLot(s, 2);
        const before = await lotNumbers(lot.slug);
        expect(await bal(s.shrId, "GOOD")).toBe(1000);
        const row = await startAtQ();

        await postStartedItemOpname(row, { counts: { [s.shrId]: 950 }, pj, approver });

        expect(await bal(s.shrId, "GOOD")).toBe(950);
        expect(await lotNumbers(lot.slug)).toEqual(before);
    });

    test("a count of an item at Q does not touch its REJECT: GOOD only (BR49)", async () => {
        const shr = await newItem("RM", SHR, "IQO SHR-10");
        await postStock(qc.id, [{ itemId: shr, itemType: "RM", condition: "REJECT", delta: 100 }, { itemId: shr, itemType: "RM", delta: 20 }]);
        const row = await startAtQ();

        await postStartedItemOpname(row, { counts: { [shr]: 25 }, pj, approver });

        expect(await bal(shr, "GOOD")).toBe(25);
        expect(await bal(shr, "REJECT")).toBe(100);
    });
});

const startAtQ = async () => {
    const { opname } = await planAtQ();
    await countService.start(opname.slug, actorOf(pj), all);
    return prisma.stockOpname.findUniqueOrThrow({ where: { slug: opname.slug } });
};

/** An item PO of SHR-10 (RM, ROLL × 500 = PCS) shipped to W1: the incoming waits at Q. */
const seedIncoming = async (destination: string) => {
    const po = await seedItemTrackingPo({ quantities: [3], lines: [ROLL_LINE] });
    const { incoming } = await shipItemPo(po, {
        destination, items: [{ po_item_slug: po.po_item_slugs[0]!, quantity: 3 }], delivery_note_number: "SJ-IQO", delivery_note_date: jakartaDate(),
    });
    return { po, incoming, shrId: po.item_ids[0]! };
};
type Scenario = Awaited<ReturnType<typeof seedIncoming>>;

const versions = async (s: Scenario) => ({
    incoming: (await prisma.qCIncoming.findUniqueOrThrow({ where: { id: s.incoming.id }, select: { version: true } })).version,
    po: (await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: s.po.po_id }, select: { version: true } })).version,
});
const lotsOf = (s: Scenario) => prisma.qCLot.findMany({ where: { incoming_id: s.incoming.id }, orderBy: { lot_code: "asc" } });
const lotBySlug = (slug: string) => prisma.qCLot.findUniqueOrThrow({ where: { slug } });
const lotNumbers = async (slug: string) => {
    const lot = await lotBySlug(slug);
    return { good: Number(lot.good_qty), reject: Number(lot.reject_qty), loan: Number(lot.loan_outstanding_qty), handed: Number(lot.handed_over_qty) };
};

const receive = async (s: Scenario) => {
    const v = await versions(s);
    return incomingService.receive(s.incoming.slug, {
        expected_version: v.incoming, expected_po_version: v.po, idempotency_key: randomUUID(), received_on: jakartaDate(),
        items: [{ po_item_slug: s.po.po_item_slugs[0]!, received_qty: 3 }],
    }, SYSTEM_ACTOR);
};
const count = async (s: Scenario, actualRoll?: number) => {
    const v = await versions(s);
    // The count counts boxes (final-decision BR2); the ROLL lot is not weighed (`NO_WEIGHT`).
    const [lot] = await lotsOf(s);
    return incomingService.recordCounts(s.incoming.slug, countBody({ version: v.incoming, po: { version: v.po } }, [
        countItem(lot!, { ...(actualRoll !== undefined && { actual_qty: actualRoll }), ...NO_WEIGHT }),
    ]), SYSTEM_ACTOR);
};
/** The free GOOD and REJECT split (`recordSplit`): the endpoint takes no such split since final-decision. */
const decide = async (s: Scenario, good: number) => {
    const v = await versions(s);
    const [lot] = await lotsOf(s);
    return recordSplit(s.incoming.slug, splitBody({ version: v.incoming }, lot!, { good, reject: Number((3 - good).toFixed(2)), reason: "Reject fixture" }), SYSTEM_ACTOR);
};
/** Receive, count, and decide `good` ROLL GOOD (the rest REJECT) through the services; returns the lot. */
const decidedLot = async (s: Scenario, good: number) => {
    await receive(s);
    await count(s);
    await decide(s, good);
    return (await lotsOf(s))[0]!;
};

/** Freezes Q like an active opname does (BR8, BR49). */
const freezeQ = () => createItemOpnameRow({ warehouseId: qc.id, pjId: systemActor.id, status: "COUNTING" });
const unfreeze = (id: string) => prisma.stockOpname.update({ where: { id }, data: { status: "CANCELLED" } });

describe("BR49: an active opname at Q refuses every ledger writer at Q with 409 STOCK_WAREHOUSE_FROZEN", () => {
    const frozen = (failure: Failure | null) => expect(failure).toMatchObject({ statusCode: 409, code: "STOCK_WAREHOUSE_FROZEN" });
    const movements = (itemId: string) => prisma.itemStockMovement.count({ where: { item_id: itemId } });
    let s: Scenario;
    beforeEach(async () => {
        s = await seedIncoming((await seedMainWarehouses()).w1.slug);
    });

    // The state a refused write must leave alone: the item ledger at Q (rows and movements), the lot buckets, and the incoming status.
    const stateOf = async () => {
        const lots = await Promise.all((await lotsOf(s)).map(async (lot) => ({ slug: lot.slug, version: lot.version, ...(await lotNumbers(lot.slug)) })));
        const incoming = await prisma.qCIncoming.findUniqueOrThrow({ where: { id: s.incoming.id }, select: { status: true, version: true } });
        return { movements: await movements(s.shrId), hold: await bal(s.shrId, "HOLD"), good: await bal(s.shrId, "GOOD"), reject: await bal(s.shrId, "REJECT"), lots, incoming };
    };

    // The incoming is in the status that accepts a count (after Terima Fisik, the count stage). The control first proves that the same
    // count succeeds without an opname, so the refusal below comes from the freeze and not from the status (BR49, T07).
    test("a count of a lot whose quantity differs from the SJ: control passes without an opname; with one it answers 409 and nothing changes", async () => {
        await receive(s);
        const received = await stateOf();
        expect((await incomingService.detail(s.incoming.slug, SYSTEM_ACTOR)).status).toBe(received.incoming.status);
        const freeze = await freezeQ();

        frozen(await rejectionOf(count(s, 2.5)));

        expect(await stateOf()).toEqual(received);
        await unfreeze(freeze.id);
        await count(s, 2.5);
        const counted = await stateOf();
        expect(counted.incoming.status).not.toBe(received.incoming.status);
        expect(counted.movements).toBeGreaterThan(received.movements);
        // The received stock waits as HOLD at Q (AC6), so the count posts the difference on HOLD.
        expect(counted.hold).toBe(received.hold - 250);
        expect(counted.good).toBe(received.good);
        expect(counted.lots[0]).toMatchObject({ slug: received.lots[0]!.slug, good: expect.any(Number) });
        expect(counted.lots).not.toEqual(received.lots);
    });

    // A decision posts HOLD → GOOD and HOLD → REJECT at Q in one group (BR32), so the ledger freeze refuses it.
    test("a decision that moves quantity to REJECT: control passes without an opname; with one it answers 409 and nothing changes", async () => {
        await receive(s);
        await count(s);
        const counted = await stateOf();
        const freeze = await freezeQ();

        frozen(await rejectionOf(decide(s, 2)));

        expect(await stateOf()).toEqual(counted);
        await unfreeze(freeze.id);
        await decide(s, 2);
        const decided = await stateOf();
        expect(decided.movements).toBeGreaterThan(counted.movements);
        expect(decided.hold).toBe(counted.hold - 1500);
        expect(decided.good).toBe(counted.good + 1000);
        expect(decided.reject).toBe(counted.reject + 500);
        expect(decided.lots[0]).toMatchObject({ good: 2, reject: 1 });
    });

    test("a goods issue, a Penyerahan receipt, and a return", async () => {
        const lot = await decidedLot(s, 2);
        const issue = (await issueService.create({
            type: "LOAN", purpose: "SAMPLING", occurred_on: jakartaDate(), recipient_name: "Lab QC", custodian_location: "Lab R&D", due_date: jakartaDate(7),
            idempotency_key: randomUUID(), items: [{ lot_slug: lot.slug, expected_lot_version: lot.version, source_condition: "GOOD", qty: 1 }],
        }, SYSTEM_ACTOR)).issue;
        const returned = (await issueService.recordReturns(issue.slug, {
            expected_version: (await issueService.detail(issue.slug, SYSTEM_ACTOR)).version, idempotency_key: randomUUID(),
            event_items: [{ issue_item_slug: issue.items![0]!.slug, qty: 0.4, expected_lot_version: (await lotBySlug(lot.slug)).version }],
        }, SYSTEM_ACTOR)).issue;
        // BR2 (AC1): a Penyerahan send only reserves, it moves no stock. The receipt moves Gudang QC GOOD to the destination, so it is the ledger writer at Q.
        const sent = (await penyerahanService.create({
            idempotency_key: randomUUID(), items: [{ lot_slug: lot.slug, expected_lot_version: (await lotBySlug(lot.slug)).version, qty: 0.5 }],
        }, SYSTEM_ACTOR)).penyerahan;
        const freeze = await freezeQ();
        const before = await movements(s.shrId);

        const issueRefused = await rejectionOf(issueService.create({
            type: "CONSUMPTION", purpose: "SAMPLING", occurred_on: jakartaDate(), recipient_name: "Lab QC", reason: "Sampel uji", idempotency_key: randomUUID(),
            items: [{ lot_slug: lot.slug, expected_lot_version: (await lotBySlug(lot.slug)).version, source_condition: "GOOD", qty: 0.5 }],
        }, SYSTEM_ACTOR));
        const receiptRefused = await rejectionOf(penyerahanService.receive(sent.slug, receiveBody(sent), RECEIVER));
        // BR5: the release step is gone; the second return of the same LOAN is the other ledger writer at Q.
        const returnRefused = await rejectionOf(issueService.recordReturns(returned.slug, {
            expected_version: (await issueService.detail(returned.slug, SYSTEM_ACTOR)).version, idempotency_key: randomUUID(),
            event_items: [{ issue_item_slug: returned.items![0]!.slug, qty: 0.3, expected_lot_version: (await lotBySlug(lot.slug)).version }],
        }, SYSTEM_ACTOR));

        frozen(issueRefused);
        frozen(receiptRefused);
        frozen(returnRefused);
        expect(await movements(s.shrId)).toBe(before);
        await unfreeze(freeze.id);
    });

    test("an RM disposal draft that reserves REJECT at Q", async () => {
        const lot = await decidedLot(s, 2);
        const attempt = () => createDisposal({
            location_slug: qc.slug, occurred_on: jakartaDate(), reason: "Barang reject QC", lines: [{ item_id: s.shrId, qty: 100 }], idempotency_key: randomUUID(),
        }, { id: SYSTEM_ACTOR.id, email: SYSTEM_ACTOR.email }, "RM");
        const freeze = await freezeQ();

        frozen(await rejectionOf(attempt()));

        expect(await prisma.itemStockDisposal.count({ where: { warehouse_id: qc.id } })).toBe(0);
        await unfreeze(freeze.id);
        await attempt();
        expect(await lotNumbers(lot.slug)).toMatchObject({ reject: 1 });
    });
});

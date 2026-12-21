import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import * as issueService from "../../../modules/application/qc/issue/issue.service.js";
import { ensureQcWarehouse } from "../../fixtures/qc-warehouse.js";
import { seedHold } from "../incoming/incoming.decision-place.fixture.js";
import {
    cleanupIssueLots, issueInput, ledgerOf, lotState, lotVersion, moveToDestination, seedCountedLot, SYSTEM_ACTOR, type IssueLot, type SeedLotInput,
} from "./issue.item.fixture.js";

// The Goods Issue posts at the place of the lot (lot-release BR1, BR5, BR12) in the item ledger (BR2). The condition follows the coverage
// rule (plan N1). No FG pair (BR13): a destination lot posts its own item at its destination Warehouse.
const cleanup = async () => {
    await cleanupIssueLots();
    await ensureQcWarehouse();
};
beforeEach(cleanup);
afterEach(cleanup);

/** A decided lot of a DIRECT incoming whose stock is in Gudang QC. */
const seedLotInQc = (input: SeedLotInput) => seedCountedLot({ ...input, coverage_rule: "DIRECT" });

type IssueOptions = { type?: "CONSUMPTION" | "LOAN"; purpose?: "SAMPLING" | "PRODEV"; condition?: "GOOD" | "HOLD" };
const issueOf = async (lot: IssueLot, qty: number, { type = "CONSUMPTION", purpose = "SAMPLING", condition = "GOOD" }: IssueOptions = {}) =>
    (await issueService.create({ ...await issueInput(lot, { type, qty, condition }), purpose }, SYSTEM_ACTOR)).issue;
type Issue = Awaited<ReturnType<typeof issueOf>>;

const eventOf = async (lot: IssueLot, issue: Issue, qty: number) => ({
    expected_version: issue.version, idempotency_key: crypto.randomUUID(),
    event_items: [{ issue_item_slug: issue.items![0]!.slug, qty, expected_lot_version: await lotVersion(lot) }],
});
const returnOf = async (lot: IssueLot, issue: Issue, qty: number) => (await issueService.recordReturns(issue.slug, await eventOf(lot, issue, qty), SYSTEM_ACTOR)).issue;
const reversal = (issue: Issue) => ({ expected_version: issue.version, idempotency_key: crypto.randomUUID(), reason: "Salah catat" });

const qcStock = async (lot: IssueLot) => ({ good: await ledgerOf(lot, lot.qc_warehouse_id, "GOOD"), hold: await ledgerOf(lot, lot.qc_warehouse_id, "HOLD") });
const qualityOf = async (lot: IssueLot) => (await prisma.qCLot.findUniqueOrThrow({ where: { id: lot.lot_id }, select: { quality_status: true } })).quality_status;

describe("a lot of the new flow in Gudang QC", () => {
    test("S3 AC11, S2 AC64: samples of 5 and 10 leave 982; a Prodev loan of 10 leaves 972, and its return gives 982 GOOD", async () => {
        const lot = await seedLotInQc({ qty: 1000, good: 997, reject: 3 });
        await issueOf(lot, 5);
        await issueOf(lot, 10, { purpose: "PRODEV" });
        expect(await lotState(lot.lot_slug)).toMatchObject({ good: 982, issued: 15 });
        expect(await qcStock(lot)).toEqual({ good: 982, hold: 0 });

        const loan = await issueOf(lot, 10, { type: "LOAN", purpose: "PRODEV" });
        expect(loan).toMatchObject({ type: "LOAN", purpose: "PRODEV", status: "POSTED" });
        expect(await lotState(lot.lot_slug)).toMatchObject({ good: 972, loan: 10 });
        expect(await qcStock(lot)).toEqual({ good: 972, hold: 0 });

        expect((await returnOf(lot, loan, 10)).status).toBe("RETURNED");
        expect(await lotState(lot.lot_slug)).toMatchObject({ good: 982, hold: 0, loan: 0 });
        expect(await qcStock(lot)).toEqual({ good: 982, hold: 0 });
    });

    test("an undecided quantity is refused and changes nothing", async () => {
        const lot = await seedLotInQc({ qty: 10, good: 4 });
        const before = await lotState(lot.lot_slug);
        await expect(issueOf(lot, 1, { condition: "HOLD" })).rejects.toMatchObject({ statusCode: 400, code: "QC_ISSUE_CONDITION_INVALID" });
        expect(await lotState(lot.lot_slug)).toEqual(before);
        expect(await qcStock(lot)).toEqual({ good: 4, hold: 6 });
    });

    test("the reversal of a return, a settlement with its reversal, and the reversal of the loan stay in Gudang QC", async () => {
        const lot = await seedLotInQc({ qty: 10, good: 10 });
        const loan = await issueOf(lot, 6, { type: "LOAN" });
        const returned = await returnOf(lot, loan, 2);
        expect(await qcStock(lot)).toEqual({ good: 6, hold: 0 });
        const open = (await issueService.reverseReturn(loan.slug, returned.items![0]!.returns[0]!.slug, reversal(returned), SYSTEM_ACTOR)).issue;
        expect(await lotState(lot.lot_slug)).toMatchObject({ good: 4, hold: 0, loan: 6 });
        expect(await qcStock(lot)).toEqual({ good: 4, hold: 0 });

        const settled = (await issueService.recordSettlements(loan.slug, { ...(await eventOf(lot, open, 6)), reason: "Hilang" }, SYSTEM_ACTOR)).issue;
        expect(await lotState(lot.lot_slug)).toMatchObject({ good: 4, loan: 0, issued: 6 });
        const reopened = (await issueService.reverseSettlement(loan.slug, settled.items![0]!.settlements[0]!.slug, reversal(settled), SYSTEM_ACTOR)).issue;
        expect(await qcStock(lot)).toEqual({ good: 4, hold: 0 });

        await issueService.reverse(loan.slug, reversal(reopened), SYSTEM_ACTOR);
        expect(await lotState(lot.lot_slug)).toMatchObject({ good: 10, hold: 0, loan: 0, issued: 0 });
        expect(await qcStock(lot)).toEqual({ good: 10, hold: 0 });
    });

    test("the reversal of a return is refused after its GOOD was used", async () => {
        const lot = await seedLotInQc({ qty: 10, good: 10 });
        const loan = await issueOf(lot, 10, { type: "LOAN" });
        const returned = await returnOf(lot, loan, 5);
        await issueOf(lot, 3);
        await expect(issueService.reverseReturn(loan.slug, returned.items![0]!.returns[0]!.slug, reversal(returned), SYSTEM_ACTOR))
            .rejects.toMatchObject({ code: "STOCK_INSUFFICIENT" });
        expect(await qcStock(lot)).toEqual({ good: 2, hold: 0 });
    });

    test("BR15 (replaces the whole-unit rule of the FG pair): a quantity that is no item-unit quantity is refused with 422 and nothing posts", async () => {
        const lot = await seedLotInQc({ qty: 10, good: 10 });
        // One line unit is a third of an item unit: 1 line unit gives 0.333…, more than 2 decimals.
        await prisma.purchaseOrderItem.update({ where: { id: lot.flow.po.po_item_ids[0]! }, data: { item_unit_ratio_n: 1, item_unit_ratio_d: 3 } });
        const before = await lotState(lot.lot_slug);
        await expect(issueOf(lot, 1)).rejects.toMatchObject({ statusCode: 422, code: "QC_ITEM_UNIT_QTY_INVALID" });
        expect(await lotState(lot.lot_slug)).toEqual(before);
    });
});

test("a lot of the direct flow posts and returns at its destination, with its own item (BR13: no FG pair)", async () => {
    const lot = await seedLotInQc({ qty: 60 });
    await moveToDestination(lot);
    const good = () => ledgerOf(lot, lot.destination_warehouse_id, "GOOD");
    expect(await good()).toBe(60);

    const loan = await issueOf(lot, 10, { type: "LOAN" });
    expect(await good()).toBe(50);
    await returnOf(lot, loan, 10);
    expect(await good()).toBe(60);
    expect(await ledgerOf(lot, lot.qc_warehouse_id, "GOOD")).toBe(0);
    // The movements name the item of the lot at the destination: no other item moved.
    const moved = await prisma.itemStockMovement.findMany({ where: { warehouse_id: lot.destination_warehouse_id }, select: { item_id: true } });
    expect(new Set(moved.map((movement) => movement.item_id))).toEqual(new Set([lot.item_id]));
});

describe("an older lot keeps its rules and a valid quality status (S2 I13)", () => {
    test("a loan of the whole RELEASE lot returns as HOLD: the status is empty until the return is reversed", async () => {
        const lot = await seedCountedLot({ qty: 10, good: 10 });
        const loan = await issueOf(lot, 10, { type: "LOAN" });
        expect(await qualityOf(lot)).toBe("RELEASE");
        const returned = await returnOf(lot, loan, 10);
        expect(await qcStock(lot)).toEqual({ good: 0, hold: 10 });
        expect(await qualityOf(lot)).toBeNull();
        await issueService.reverseReturn(loan.slug, returned.items![0]!.returns[0]!.slug, reversal(returned), SYSTEM_ACTOR);
        expect(await qualityOf(lot)).toBe("RELEASE");
    });

    test("a lot on HOLD gives a part of its undecided quantity, never all of it", async () => {
        const lot = await seedCountedLot({ qty: 10 });
        await seedHold(lot.lot_id);
        await expect(issueOf(lot, 10, { condition: "HOLD" })).rejects.toMatchObject({ code: "QC_STATE_INVALID" });
        await issueOf(lot, 4, { condition: "HOLD" });
        expect(await lotState(lot.lot_slug)).toMatchObject({ hold: 6, issued: 4 });
        expect(await qualityOf(lot)).toBe("HOLD");
    });
});

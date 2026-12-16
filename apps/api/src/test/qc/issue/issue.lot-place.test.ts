import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import * as incomingService from "../../../modules/application/qc/incoming/incoming.service.js";
import * as issueService from "../../../modules/application/qc/issue/issue.service.js";
import { seedHold } from "../incoming/incoming.decision-place.fixture.js";
import { countBody, countedAs, countItem, MATCHES_SJ } from "../incoming/incoming.count-body.fixture.js";
import { decisionBody, decisionItem } from "../incoming/incoming.decision-body.fixture.js";
import { receiveInDirectFlow, seedDirectScenario, seedWarehouse } from "../incoming/incoming.direct.fixture.js";
import { balanceOf, cleanupQcIncoming, jakartaDate, jakartaPeriod, SYSTEM_ACTOR } from "../incoming/incoming.fixture.js";
import { lotState, seedCountedLot, type CountedLot } from "../qc-flow.fixture.js";

// The Goods Issue posts at the place of the lot (lot-release BR1, BR5, BR12). The condition follows the coverage rule (plan N1).
beforeEach(cleanupQcIncoming);
afterEach(cleanupQcIncoming);

/** A decided lot of a DIRECT incoming whose stock is in Gudang QC. The flow fixture makes a LEGACY Incoming, so its rule changes here. */
const seedLotInQc = async (input: { qty: number; good?: number; reject?: number }): Promise<CountedLot> => {
    const lot = await seedCountedLot(input);
    await prisma.qCIncoming.update({ where: { slug: lot.incoming.slug }, data: { coverage_rule: "DIRECT" } });
    await prisma.qCLot.update({ where: { id: lot.lotId }, data: { stock_place: "QC_WAREHOUSE" } });
    return lot;
};

type IssueOptions = { type?: "CONSUMPTION" | "LOAN"; purpose?: "SAMPLING" | "PRODEV"; condition?: "GOOD" | "HOLD" };
const issueOf = async (lotSlug: string, qty: number, { type = "CONSUMPTION", purpose = "SAMPLING", condition = "GOOD" }: IssueOptions = {}) =>
    (await issueService.create({
        type, purpose, occurred_on: jakartaDate(), recipient_name: "Lab QC", idempotency_key: crypto.randomUUID(),
        ...(type === "CONSUMPTION" ? { reason: "Sampel uji" } : { custodian_location: "Lab R&D", due_date: jakartaDate(7) }),
        items: [{ lot_slug: lotSlug, expected_lot_version: (await lotState(lotSlug)).version, source_condition: condition, qty }],
    }, SYSTEM_ACTOR)).issue;
type Issue = Awaited<ReturnType<typeof issueOf>>;

const eventOf = async (issue: Issue, lotSlug: string, qty: number) => ({
    expected_version: issue.version, idempotency_key: crypto.randomUUID(),
    event_items: [{ issue_item_slug: issue.items![0]!.slug, qty, expected_lot_version: (await lotState(lotSlug)).version }],
});
const returnOf = async (issue: Issue, lotSlug: string, qty: number) =>
    (await issueService.recordReturns(issue.slug, await eventOf(issue, lotSlug, qty), SYSTEM_ACTOR)).issue;
const reversal = (issue: Issue) => ({ expected_version: issue.version, idempotency_key: crypto.randomUUID(), reason: "Salah catat" });

const qcStock = async (lot: CountedLot) => {
    const at = (condition: "GOOD" | "HOLD") => balanceOf(lot.ctx.po.rm_ids[0]!, lot.ctx.qcWarehouse.id, condition, jakartaPeriod());
    return { good: await at("GOOD"), hold: await at("HOLD") };
};
const qualityOf = async (lot: CountedLot) =>
    (await prisma.qCLot.findUniqueOrThrow({ where: { id: lot.lotId }, select: { quality_status: true } })).quality_status;

describe("a lot of the new flow in Gudang QC", () => {
    test("S3 AC11, S2 AC64: samples of 5 and 10 leave 982; a Prodev loan of 10 leaves 972, and its return gives 982 GOOD", async () => {
        const lot = await seedLotInQc({ qty: 1000, good: 997, reject: 3 });
        await issueOf(lot.lotSlug, 5);
        await issueOf(lot.lotSlug, 10, { purpose: "PRODEV" });
        expect(await lotState(lot.lotSlug)).toMatchObject({ good: 982, issued: 15 });
        expect(await qcStock(lot)).toEqual({ good: 982, hold: 0 });

        const loan = await issueOf(lot.lotSlug, 10, { type: "LOAN", purpose: "PRODEV" });
        expect(loan).toMatchObject({ type: "LOAN", purpose: "PRODEV", status: "POSTED" });
        expect(await lotState(lot.lotSlug)).toMatchObject({ good: 972, loan: 10 });
        expect(await qcStock(lot)).toEqual({ good: 972, hold: 0 });

        expect((await returnOf(loan, lot.lotSlug, 10)).status).toBe("RETURNED");
        expect(await lotState(lot.lotSlug)).toMatchObject({ good: 982, hold: 0, loan: 0 });
        expect(await qcStock(lot)).toEqual({ good: 982, hold: 0 });
    });

    test("an undecided quantity is refused and changes nothing", async () => {
        const lot = await seedLotInQc({ qty: 10, good: 4 });
        const before = await lotState(lot.lotSlug);
        await expect(issueOf(lot.lotSlug, 1, { condition: "HOLD" })).rejects.toMatchObject({ statusCode: 400, code: "QC_ISSUE_CONDITION_INVALID" });
        expect(await lotState(lot.lotSlug)).toEqual(before);
        expect(await qcStock(lot)).toEqual({ good: 4, hold: 6 });
    });

    test("the reversal of a return, a settlement with its reversal, and the reversal of the loan stay in Gudang QC", async () => {
        const lot = await seedLotInQc({ qty: 10, good: 10 });
        const loan = await issueOf(lot.lotSlug, 6, { type: "LOAN" });
        const returned = await returnOf(loan, lot.lotSlug, 2);
        expect(await qcStock(lot)).toEqual({ good: 6, hold: 0 });
        const open = (await issueService.reverseReturn(loan.slug, returned.items![0]!.returns[0]!.slug, reversal(returned), SYSTEM_ACTOR)).issue;
        expect(await lotState(lot.lotSlug)).toMatchObject({ good: 4, hold: 0, loan: 6 });
        expect(await qcStock(lot)).toEqual({ good: 4, hold: 0 });

        const settled = (await issueService.recordSettlements(loan.slug, { ...(await eventOf(open, lot.lotSlug, 6)), reason: "Hilang" }, SYSTEM_ACTOR)).issue;
        expect(await lotState(lot.lotSlug)).toMatchObject({ good: 4, loan: 0, issued: 6 });
        const reopened = (await issueService.reverseSettlement(loan.slug, settled.items![0]!.settlements[0]!.slug, reversal(settled), SYSTEM_ACTOR)).issue;
        expect(await qcStock(lot)).toEqual({ good: 4, hold: 0 });

        await issueService.reverse(loan.slug, reversal(reopened), SYSTEM_ACTOR);
        expect(await lotState(lot.lotSlug)).toMatchObject({ good: 10, hold: 0, loan: 0, issued: 0 });
        expect(await qcStock(lot)).toEqual({ good: 10, hold: 0 });
    });

    test("the reversal of a return is refused after its GOOD was used", async () => {
        const lot = await seedLotInQc({ qty: 10, good: 10 });
        const loan = await issueOf(lot.lotSlug, 10, { type: "LOAN" });
        const returned = await returnOf(loan, lot.lotSlug, 5);
        await issueOf(lot.lotSlug, 3);
        await expect(issueService.reverseReturn(loan.slug, returned.items![0]!.returns[0]!.slug, reversal(returned), SYSTEM_ACTOR))
            .rejects.toMatchObject({ code: "STOCK_INSUFFICIENT" });
        expect(await qcStock(lot)).toEqual({ good: 2, hold: 0 });
    });

    test("a lot for an FG warehouse moves in whole units only", async () => {
        const lot = await seedLotInQc({ qty: 10, good: 10 });
        const gudangFg = await seedWarehouse("Gudang FG", ["FINISH_GOODS"]);
        await prisma.qCIncomingItem.updateMany({
            where: { incoming: { slug: lot.incoming.slug } }, data: { destination_kind: "FG", destination_warehouse_id: gudangFg.id },
        });
        await expect(issueOf(lot.lotSlug, 1.5)).rejects.toMatchObject({ statusCode: 422, code: "QC_FG_QTY_NOT_WHOLE" });
    });
});

test("a lot of the direct flow posts and returns at its destination", async () => {
    const s = await seedDirectScenario();
    await receiveInDirectFlow(s, [{ index: 0, qty: 60 }]);
    let incoming = await incomingService.detail(s.incoming.slug, SYSTEM_ACTOR);
    const lotRow = () => incoming.items!.flatMap((item) => item.lots)[0]!;
    incoming = (await incomingService.recordCounts(incoming.slug, countBody(incoming, [countItem(lotRow(), MATCHES_SJ)]), SYSTEM_ACTOR)).incoming;
    await incomingService.recordDecisions(incoming.slug, decisionBody(incoming, [decisionItem(lotRow(), { good: 60, reject: 0 })]), SYSTEM_ACTOR);
    const good = () => balanceOf(s.po.rm_ids[0]!, s.gudangRmA.id, "GOOD", jakartaPeriod());

    const loan = await issueOf(lotRow().slug, 10, { type: "LOAN" });
    expect(await good()).toBe(50);
    await returnOf(loan, lotRow().slug, 10);
    expect(await good()).toBe(60);
    expect(await balanceOf(s.po.rm_ids[0]!, s.qcWarehouse.id, "GOOD", jakartaPeriod())).toBeNull();
});

describe("an older lot keeps its rules and a valid quality status (S2 I13)", () => {
    test("a loan of the whole RELEASE lot returns as HOLD: the status is empty until the return is reversed", async () => {
        const lot = await seedCountedLot({ qty: 10, good: 10 });
        await prisma.qCLot.update({ where: { id: lot.lotId }, data: { quality_status: "RELEASE", stock_place: "QC_WAREHOUSE" } });
        const loan = await issueOf(lot.lotSlug, 10, { type: "LOAN" });
        expect(await qualityOf(lot)).toBe("RELEASE");
        const returned = await returnOf(loan, lot.lotSlug, 10);
        expect(await qcStock(lot)).toEqual({ good: 0, hold: 10 });
        expect(await qualityOf(lot)).toBeNull();
        await issueService.reverseReturn(loan.slug, returned.items![0]!.returns[0]!.slug, reversal(returned), SYSTEM_ACTOR);
        expect(await qualityOf(lot)).toBe("RELEASE");
    });

    test("a lot on HOLD gives a part of its undecided quantity, never all of it", async () => {
        const lot = await seedCountedLot({ qty: 10 });
        await seedHold(lot.lotId);
        await expect(issueOf(lot.lotSlug, 10, { condition: "HOLD" })).rejects.toMatchObject({ code: "QC_STATE_INVALID" });
        await issueOf(lot.lotSlug, 4, { condition: "HOLD" });
        expect(await lotState(lot.lotSlug)).toMatchObject({ hold: 6, issued: 4 });
        expect(await qualityOf(lot)).toBe("HOLD");
    });
});

describe("a lot of the old rule whose whole GOOD came back from a loan as HOLD", () => {
    test("its active decision refuses a Koreksi Hitung and a receive correction (lot-release flow.md, Penyerahan)", async () => {
        const lot = await seedCountedLot({ qty: 100, good: 100 });
        await returnOf(await issueOf(lot.lotSlug, 100, { type: "LOAN" }), lot.lotSlug, 100);
        const before = await lotState(lot.lotSlug);
        expect(before).toMatchObject({ accepted: 100, good: 0, hold: 100, loan: 0 });
        const incoming = await incomingService.detail(lot.incoming.slug, SYSTEM_ACTOR);
        const current = incoming.items![0]!.lots[0]!;
        const correction = { expected_version: incoming.version, expected_po_version: incoming.po.version, reason: "Salah hitung" };
        const refused = { statusCode: 400, code: "QC_DOWNSTREAM_EXISTS" };

        await expect(incomingService.correct(incoming.slug, {
            ...correction, idempotency_key: crypto.randomUUID(), correction_kind: "COUNT", source_event_slug: current.counts.at(-1)!.slug,
            count_items: [countItem(current, countedAs(90, "Kurang 10"))],
        }, SYSTEM_ACTOR)).rejects.toMatchObject(refused);
        await expect(incomingService.correct(incoming.slug, {
            ...correction, idempotency_key: crypto.randomUUID(), correction_kind: "RECEIVE", source_event_slug: lot.lotSlug,
        }, SYSTEM_ACTOR)).rejects.toMatchObject(refused);
        expect(await lotState(lot.lotSlug)).toEqual(before);
    });

    test("QC works back: the return, the loan, the decision, and then the count", async () => {
        const lot = await seedCountedLot({ qty: 100, good: 100 });
        const loan = await issueOf(lot.lotSlug, 100, { type: "LOAN" });
        const returned = await returnOf(loan, lot.lotSlug, 100);
        const afterReturn = (await issueService.reverseReturn(loan.slug, returned.items![0]!.returns[0]!.slug, reversal(returned), SYSTEM_ACTOR)).issue;
        await issueService.reverse(loan.slug, reversal(afterReturn), SYSTEM_ACTOR);
        const correct = async (kind: "DECISION" | "COUNT") => {
            const incoming = await incomingService.detail(lot.incoming.slug, SYSTEM_ACTOR);
            const current = incoming.items![0]!.lots[0]!;
            return incomingService.correct(incoming.slug, {
                expected_version: incoming.version, expected_po_version: incoming.po.version, reason: "Salah", idempotency_key: crypto.randomUUID(), correction_kind: kind,
                source_event_slug: (kind === "COUNT" ? current.counts : current.decisions).at(-1)!.slug,
                ...(kind === "COUNT" && { count_items: [countItem(current, countedAs(90, "Kurang 10"))] }),
            }, SYSTEM_ACTOR);
        };
        await correct("DECISION");
        await correct("COUNT");
        expect(await lotState(lot.lotSlug)).toMatchObject({ accepted: 90, good: 0, hold: 90, loan: 0 });
    });
});

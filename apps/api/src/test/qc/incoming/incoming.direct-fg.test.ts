import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import * as incomingService from "../../../modules/application/qc/incoming/incoming.service.js";
import * as issueService from "../../../modules/application/qc/issue/issue.service.js";
import { lotState } from "../qc-flow.fixture.js";
import { countBody, countItem } from "./incoming.count-body.fixture.js";
import { decisionBody, decisionItem } from "./incoming.decision-body.fixture.js";
import { fgBalance, receiveInDirectFlow, seedDirectScenario, seedKertasTester, type Scenario } from "./incoming.direct.fixture.js";
import { cleanupQcIncoming, jakartaDate, jakartaPeriod, SYSTEM_ACTOR } from "./incoming.fixture.js";

// lot-release flow.md -> Paired FG of a lot in the direct flow (AC26, AC28, AC29). The lot is a Kertas Tester of 50 that an FG
// warehouse got as FG A before the release. Its RM is paired with FG B after that.
beforeEach(cleanupQcIncoming);
afterEach(cleanupQcIncoming);

const PAIR_INVALID = { statusCode: 409, code: "FG_PAIR_INVALID" };

const seedStock = (fgId: string, locationId: string, qty: number) =>
    prisma.fGStock.create({ data: { fg_id: fgId, location_id: locationId, stock_condition: "GOOD", period_month: jakartaPeriod(), qty } });

/** The Kertas Tester lot of FG A, and FG B with 10 in the same warehouse. `repair` pairs the RM with FG B. */
const seedFgLot = async () => {
    const s = await seedDirectScenario();
    await receiveInDirectFlow(s, [{ index: 1, qty: 50 }]);
    const rmId = s.po.rm_ids[1]!;
    const fgA = s.ktFgId;
    const fgB = await seedKertasTester(rmId);
    await seedStock(fgB, s.gudangFgA.id, 10);
    await prisma.rawMaterial.update({ where: { id: rmId }, data: { paired_fg_id: fgA } });
    const repair = (fgId = fgB) => prisma.rawMaterial.update({ where: { id: rmId }, data: { paired_fg_id: fgId } });
    return { s, fgA, fgB, repair, stock: () => stockOf(s, fgA, fgB) };
};
const stockOf = async (s: Scenario, fgA: string, fgB: string) => [await fgBalance(fgA, s.gudangFgA.id), await fgBalance(fgB, s.gudangFgA.id)];

const read = async (s: Scenario, index = 1) => {
    const incoming = await incomingService.detail(s.incoming.slug, SYSTEM_ACTOR);
    return { incoming, lot: incoming.items!.find((item) => item.po_item_slug === s.po.po_item_slugs[index])!.lots[0]! };
};
const count = async (s: Scenario, qty: number, index = 1) => {
    const { incoming, lot } = await read(s, index);
    await incomingService.recordCounts(incoming.slug, countBody(incoming, [countItem(lot, { actual_qty: qty })]), SYSTEM_ACTOR);
    return prisma.qCCount.findFirstOrThrow({ where: { lot: { slug: lot.slug } }, orderBy: { created_at: "desc" } });
};
const decide = async (s: Scenario, good: number, reject: number, index = 1) => {
    const { incoming, lot } = await read(s, index);
    await incomingService.recordDecisions(incoming.slug, decisionBody(incoming, [decisionItem(lot, { good, reject })]), SYSTEM_ACTOR);
    return prisma.qCDecision.findFirstOrThrow({ where: { lot: { slug: lot.slug } }, orderBy: { created_at: "desc" } });
};
const correct = async (s: Scenario, kind: "COUNT" | "DECISION" | "RECEIVE", sourceSlug: string, replacement?: number, index = 1) => {
    const { incoming, lot } = await read(s, index);
    await incomingService.correct(incoming.slug, {
        correction_kind: kind, source_event_slug: sourceSlug, reason: "Salah catat", expected_version: incoming.version, expected_po_version: incoming.po.version,
        idempotency_key: crypto.randomUUID(), ...(replacement !== undefined && { count_items: [countItem(lot, { actual_qty: replacement })] as [ReturnType<typeof countItem>] }),
    }, SYSTEM_ACTOR);
};
const loanOf = async (s: Scenario, qty: number, indexes = [1]) => {
    const lots = await Promise.all(indexes.map(async (index) => (await read(s, index)).lot));
    return (await issueService.create({
        type: "LOAN", purpose: "PRODEV", occurred_on: jakartaDate(), recipient_name: "Lab", idempotency_key: crypto.randomUUID(), custodian_location: "Lab", due_date: jakartaDate(7),
        items: lots.map((lot) => ({ lot_slug: lot.slug, expected_lot_version: lot.version, source_condition: "GOOD" as const, qty })),
    }, SYSTEM_ACTOR)).issue;
};
type Issue = Awaited<ReturnType<typeof loanOf>>;
const returnOf = async (s: Scenario, issue: Issue, qty: number) => (await issueService.recordReturns(issue.slug, {
    expected_version: issue.version, idempotency_key: crypto.randomUUID(),
    event_items: [{ issue_item_slug: issue.items![0]!.slug, qty, expected_lot_version: (await lotState((await read(s)).lot.slug)).version }],
}, SYSTEM_ACTOR)).issue;
const reversal = (issue: Issue) => ({ expected_version: issue.version, idempotency_key: crypto.randomUUID(), reason: "Salah catat" });
const issueGroupOf = async (issue: Issue): Promise<string> =>
    (await prisma.qCAuditEvent.findFirstOrThrow({ where: { event_type: "ISSUE_POSTED", issue: { slug: issue.slug } } })).posting_group_id!;

/** Makes a posting as the code before this release left it: on the FG that was the pair then, and without an FG on its audit event. */
const asOlderPosting = async (groupId: string, fgId: string): Promise<void> => {
    for (const event of await prisma.qCAuditEvent.findMany({ where: { posting_group_id: groupId } })) {
        const { paired_fgs: _stored, ...payload } = event.payload as { paired_fgs?: unknown };
        await prisma.qCAuditEvent.update({ where: { id: event.id }, data: { payload } });
    }
    for (const row of await prisma.stockMovement.findMany({ where: { posting_group_id: groupId, entity_type: "FG" } })) {
        const delta = row.qty_after.minus(row.qty_before).toNumber();
        const at = { location_id: row.location_id, stock_condition: row.stock_condition, period_month: row.period_month };
        await prisma.fGStock.update({ where: { fg_stock_period_unique: { fg_id: row.entity_id, ...at } }, data: { qty: { decrement: delta } } });
        await prisma.fGStock.update({ where: { fg_stock_period_unique: { fg_id: fgId, ...at } }, data: { qty: { increment: delta } } });
        await prisma.stockMovement.update({ where: { id: row.id }, data: { entity_id: fgId } });
    }
};

describe("a new posting uses the FG of the receipt", () => {
    test("AC26: a count of 49 lowers FG A, and FG B does not change", async () => {
        const { s, repair, stock } = await seedFgLot();
        await repair();
        await count(s, 49);
        expect(await stock()).toEqual([49, 10]);
    });

    test("a REJECT, a loan, and a Koreksi Terima Fisik use FG A too", async () => {
        const { s, fgA, fgB, repair, stock } = await seedFgLot();
        await repair();
        const counted = await count(s, 50);
        const decision = await decide(s, 46, 4);
        expect(await stock()).toEqual([46, 10]);
        expect([await fgBalance(fgA, s.gudangFgA.id, "REJECT"), await fgBalance(fgB, s.gudangFgA.id, "REJECT")]).toEqual([4, 0]);
        const loan = await loanOf(s, 10);
        expect(await stock()).toEqual([36, 10]);

        await issueService.reverse(loan.slug, reversal(loan), SYSTEM_ACTOR);
        await correct(s, "DECISION", decision.slug);
        await correct(s, "COUNT", counted.slug);
        expect(await stock()).toEqual([50, 10]);
        await correct(s, "RECEIVE", (await read(s)).lot.slug);
        expect(await stock()).toEqual([0, 10]);
    });

    test("a deleted FG A is refused, and no stock moves", async () => {
        const { s, fgA, repair, stock } = await seedFgLot();
        await repair();
        await prisma.finishGood.update({ where: { id: fgA }, data: { deleted_at: new Date() } });
        await expect(count(s, 49)).rejects.toMatchObject(PAIR_INVALID);
        expect(await stock()).toEqual([50, 10]);
    });
});

describe("a posting back uses the FG of its source", () => {
    test("AC28: a count that took FG B before the release gives FG B back, and its replacement uses FG A", async () => {
        const { s, fgB, repair, stock } = await seedFgLot();
        await repair();
        const old = await count(s, 49);
        await asOlderPosting(old.posting_group_id!, fgB);
        expect(await stock()).toEqual([50, 9]);

        await correct(s, "COUNT", old.slug, 50);
        expect(await stock()).toEqual([50, 10]);
    });

    test("AC28: a loan that took FG B before the release comes back to FG B, and a reversed return takes FG B again", async () => {
        const { s, fgB, repair, stock } = await seedFgLot();
        await repair();
        await count(s, 50);
        await decide(s, 50, 0);
        const loan = await loanOf(s, 10);
        await asOlderPosting(await issueGroupOf(loan), fgB);
        expect(await stock()).toEqual([50, 0]);

        const returned = await returnOf(s, loan, 10);
        expect(await stock()).toEqual([50, 10]);
        const reopened = (await issueService.reverseReturn(loan.slug, returned.items![0]!.returns[0]!.slug, reversal(returned), SYSTEM_ACTOR)).issue;
        expect(await stock()).toEqual([50, 0]);
        await issueService.reverse(loan.slug, reversal(reopened), SYSTEM_ACTOR);
        expect(await stock()).toEqual([50, 10]);
    });

    test("a REJECT that took FG B before the release is corrected on FG B", async () => {
        const { s, fgA, fgB, repair, stock } = await seedFgLot();
        await repair();
        await count(s, 50);
        await prisma.fGStock.create({ data: { fg_id: fgB, location_id: s.gudangFgA.id, stock_condition: "REJECT", period_month: jakartaPeriod(), qty: 0 } });
        const old = await decide(s, 46, 4);
        await asOlderPosting(old.posting_group_id!, fgB);
        await correct(s, "DECISION", old.slug);
        expect(await stock()).toEqual([50, 10]);
        expect([await fgBalance(fgA, s.gudangFgA.id, "REJECT"), await fgBalance(fgB, s.gudangFgA.id, "REJECT")]).toEqual([0, 0]);
    });
});

describe("one posting with two FGs of one warehouse", () => {
    /** Lot X of 50 as FG A and lot Y of 60 as FG B. `exchange` gives each RM the FG of the other one. */
    const seedTwoLots = async () => {
        const s = await seedDirectScenario();
        const [rmY, rmX] = [s.po.rm_ids[0]!, s.po.rm_ids[1]!];
        const fgA = s.ktFgId;
        const fgB = await seedKertasTester(rmY);
        await receiveInDirectFlow(s, [{ index: 0, qty: 60, destination: s.gudangFgA.slug }, { index: 1, qty: 50 }]);
        const exchange = async () => {
            await prisma.rawMaterial.updateMany({ where: { id: { in: [rmX, rmY] } }, data: { paired_fg_id: null } });
            await prisma.rawMaterial.update({ where: { id: rmX }, data: { paired_fg_id: fgB } });
            await prisma.rawMaterial.update({ where: { id: rmY }, data: { paired_fg_id: fgA } });
        };
        return { s, fgA, fgB, exchange, stock: () => stockOf(s, fgA, fgB) };
    };
    /** One save before the release that counted both lots one lower, X on `fgOfX` and Y on `fgOfY`. Returns the count of X. */
    const olderCount = async (s: Scenario, fgOfX: string, fgOfY: string) => {
        const x = await count(s, 49);
        const y = await count(s, 59, 0);
        await asOlderPosting(x.posting_group_id!, fgOfX);
        await asOlderPosting(y.posting_group_id!, fgOfY);
        const [from, to] = [{ where: { posting_group_id: y.posting_group_id! } }, { data: { posting_group_id: x.posting_group_id! } }];
        await prisma.qCCount.updateMany({ ...from, ...to });
        await prisma.stockMovement.updateMany({ ...from, ...to });
        await prisma.qCAuditEvent.updateMany({ ...from, ...to });
        return x;
    };

    test("AC29: after the pairs were exchanged the correction of an older count is refused, and no stock moves", async () => {
        const { s, fgA, fgB, exchange, stock } = await seedTwoLots();
        const x = await olderCount(s, fgB, fgA);
        await exchange();
        const before = await stock();
        await expect(correct(s, "COUNT", x.slug, 50)).rejects.toMatchObject(PAIR_INVALID);
        expect(await stock()).toEqual(before);
        expect(await prisma.qCIncomingCorrection.count({ where: { incoming: { slug: s.incoming.slug } } })).toBe(0);
    });

    test("with the pairs of the receipt that correction uses FG A, as today", async () => {
        const { s, fgA, fgB, stock } = await seedTwoLots();
        const x = await olderCount(s, fgA, fgB);
        expect(await stock()).toEqual([49, 59]);
        await correct(s, "COUNT", x.slug);
        expect(await stock()).toEqual([50, 59]);
    });

    test("a loan of both lots after the release names its FGs, so it is reversed also after the pairs were exchanged", async () => {
        const { s, exchange, stock } = await seedTwoLots();
        await count(s, 50);
        await count(s, 60, 0);
        await decide(s, 50, 0);
        await decide(s, 60, 0, 0);
        const loan = await loanOf(s, 10, [1, 0]);
        expect(await stock()).toEqual([40, 50]);
        await exchange();
        await issueService.reverse(loan.slug, reversal(loan), SYSTEM_ACTOR);
        expect(await stock()).toEqual([50, 60]);
    });
});

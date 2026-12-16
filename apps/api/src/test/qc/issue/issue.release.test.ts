import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import type { StockCondition } from "@prisma/client";
import { ResponseQCIssueSchema } from "@erp/shared/qc/issue/issue.schema";
import prisma from "../../../config/prisma.js";
import { postItemStockEntries } from "../../../lib/item-stock-ledger.js";
import * as incomingService from "../../../modules/application/qc/incoming/incoming.service.js";
import * as issueService from "../../../modules/application/qc/issue/issue.service.js";
import { ensureQcWarehouse } from "../../fixtures/qc-warehouse.js";
import { holdLock, waitForLockWaiters } from "../../fixtures/race.js";
import { itemBalance } from "../../fixtures/transfer.js";
import { cleanupTracking, seedItemTrackingPo } from "../../purchase/tracking/tracking.fixture.js";
import { cleanupShipping } from "../../purchase/tracking/tracking.shipping.fixture.js";
import { cleanupQcIncoming, fakeS3Storage, jakartaDate, SYSTEM_ACTOR } from "../incoming/incoming.fixture.js";
import { cleanupQcItemFixture, seedMainWarehouses, shipItemPo, type MainWarehouses } from "../qc-item.fixture.js";

// S4-2c T8: the release "Lepas ke Good" of a LOAN goods issue line and its reversal at the service (BR48, BR32, BR33, BR40).
// A release moves REJECT to GOOD of the item at Q (one posting group), adds the quantity to the remaining GOOD of the lot, and
// runs the DRAFT sync. A reversal posts the opposite entries once. AC62, AC65 (release clause), the held-lock race of N5 (L381).
// bun test --serial src/test/qc/issue/issue.release.test.ts
const ROLL_LINE = { unit: "ROLL", ratio: 500, item_unit: "PCS" };

fakeS3Storage();

let warehouses: MainWarehouses;
const cleanupAll = async () => {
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
type IssueDTO = Awaited<ReturnType<typeof issueService.create>>["issue"];
type Failure = { statusCode: number; code: string };

/** An item PO of `SHR-10` (RM, ROLL × 500 = PCS), shipped to W1: the incoming waits at Q. */
const seed = async () => {
    const po = await seedItemTrackingPo({ quantities: [3], lines: [ROLL_LINE] });
    const { incoming } = await shipItemPo(po, {
        destination: warehouses.w1.slug, items: [{ po_item_slug: po.po_item_slugs[0]!, quantity: 3 }], sj_number: "SJ-REL", sj_date: jakartaDate(),
    });
    return { po, incoming, shrId: po.item_ids[0]! };
};

const versions = async (s: Scenario) => ({
    incoming: (await prisma.qCIncoming.findUniqueOrThrow({ where: { id: s.incoming.id }, select: { version: true } })).version,
    po: (await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: s.po.po_id }, select: { version: true } })).version,
});
const lotBySlug = (slug: string) => prisma.qCLot.findUniqueOrThrow({ where: { slug } });
const lotsOf = (s: Scenario) => prisma.qCLot.findMany({ where: { incoming_id: s.incoming.id }, orderBy: { lot_code: "asc" } });

/** Set-up through the services: 3 ROLL received and counted, decided GOOD `good` ROLL and REJECT the rest. Returns the lot. */
const seedDecided = async (good = 3) => {
    const s = await seed();
    let v = await versions(s);
    await incomingService.receive(s.incoming.slug, {
        expected_version: v.incoming, expected_po_version: v.po, idempotency_key: crypto.randomUUID(), received_on: jakartaDate(),
        items: [{ po_item_slug: s.po.po_item_slugs[0]!, received_qty: 3 }],
    }, SYSTEM_ACTOR);
    v = await versions(s);
    await incomingService.recordCounts(s.incoming.slug, {
        expected_version: v.incoming, expected_po_version: v.po, idempotency_key: crypto.randomUUID(),
        count_items: (await lotsOf(s)).map((lot) => ({ lot_slug: lot.slug, expected_lot_version: lot.version, matches_sj: false, actual_qty: Number(lot.received_qty), reason: "Hitung" })),
    }, SYSTEM_ACTOR);
    v = await versions(s);
    const [counted] = await lotsOf(s);
    await incomingService.recordDecisions(s.incoming.slug, {
        expected_version: v.incoming, idempotency_key: crypto.randomUUID(),
        decision_items: [{
            lot_slug: counted!.slug, expected_lot_version: counted!.version, good_qty: good, reject_qty: Number((3 - good).toFixed(2)),
            ...(good < 3 && { reason: "Reject fixture" }),
        }],
    }, SYSTEM_ACTOR);
    return { s, lot: (await lotsOf(s))[0]! };
};

const createIssue = async (type: "CONSUMPTION" | "LOAN", lotSlug: string, qty: number) =>
    (await issueService.create({
        type, purpose: "SAMPLING", occurred_on: jakartaDate(), recipient_name: "Lab QC",
        ...(type === "CONSUMPTION" ? { reason: "Sampel uji" } : { custodian_location: "Lab R&D", due_date: jakartaDate(7) }),
        idempotency_key: crypto.randomUUID(),
        items: [{ lot_slug: lotSlug, expected_lot_version: (await lotBySlug(lotSlug)).version, source_condition: "GOOD", qty }],
    }, SYSTEM_ACTOR)).issue;

const detail = (issue: IssueDTO) => issueService.detail(issue.slug, SYSTEM_ACTOR);
const returnQty = async (issue: IssueDTO, lotSlug: string, qty: number) =>
    (await issueService.recordReturns(issue.slug, {
        expected_version: (await detail(issue)).version, idempotency_key: crypto.randomUUID(),
        event_items: [{ issue_item_slug: issue.items![0]!.slug, qty, expected_lot_version: (await lotBySlug(lotSlug)).version }],
    }, SYSTEM_ACTOR)).issue;
const releaseBody = async (issue: IssueDTO, qty: number, key = crypto.randomUUID()) => ({
    expected_version: (await detail(issue)).version, idempotency_key: key, issue_item_slug: issue.items![0]!.slug, qty, reason: "Lolos pemeriksaan ulang",
});
const release = async (issue: IssueDTO, qty: number) => issueService.release(issue.slug, await releaseBody(issue, qty), SYSTEM_ACTOR);
const reverseBody = async (issue: IssueDTO) => ({ expected_version: (await detail(issue)).version, idempotency_key: crypto.randomUUID(), reason: "Salah rilis" });
const reverseRelease = async (issue: IssueDTO, releaseSlug: string) =>
    issueService.reverseRelease(issue.slug, releaseSlug, await reverseBody(issue), SYSTEM_ACTOR);
const reverseReturn = async (issue: IssueDTO, returnSlug: string) =>
    issueService.reverseReturn(issue.slug, returnSlug, await reverseBody(issue), SYSTEM_ACTOR);

const bal = async (itemId: string, condition: StockCondition) => (await itemBalance(itemId, warehouses.qc.id, condition)).qty;
const movementsOf = (itemId: string) => prisma.itemStockMovement.findMany({ where: { item_id: itemId }, orderBy: { id: "asc" } });
const deltaOf = (movement: { qty_before: unknown; qty_after: unknown }) => Number(movement.qty_after) - Number(movement.qty_before);
const kindsOf = (movements: Awaited<ReturnType<typeof movementsOf>>) =>
    movements.map((movement) => [movement.stock_condition, deltaOf(movement)] as const).sort((a, b) => a[0].localeCompare(b[0]));
const lotNumbers = async (slug: string) => {
    const lot = await lotBySlug(slug);
    return { good: Number(lot.good_qty), reject: Number(lot.reject_qty), loan: Number(lot.loan_outstanding_qty), issued: Number(lot.issued_permanent_qty) };
};
const rejectionOf = async (promise: Promise<unknown>) => promise.then(() => null, (error: unknown) => error as Failure);
const adjustGood = async (itemId: string, delta: number) =>
    prisma.$transaction(async (tx) => {
        await postItemStockEntries(tx, [{ item_id: itemId, item_type: "RM", warehouse_id: warehouses.qc.id, stock_condition: "GOOD", delta }],
            { posting_group_id: crypto.randomUUID(), actor: "test@local", reason: "Penyesuaian uji" });
    });

/** A LOAN of 1 ROLL with 0.6 ROLL returned: the state in which a release is possible. */
const loanWithReturn = async (good = 3) => {
    const { s, lot } = await seedDecided(good);
    const issue = await createIssue("LOAN", lot.slug, 1);
    const returned = await returnQty(issue, lot.slug, 0.6);
    return { s, lot, issue: returned };
};

describe("AC62: the release moves REJECT to GOOD at Q and adds to the remaining GOOD of the lot", () => {
    test("release 0.6 ROLL → REJECT −300 and GOOD +300 in one group, released_qty 0.6, lot GOOD 2.6; a second release of 0.1 → 422", async () => {
        const { s, lot, issue } = await loanWithReturn();
        const baseline = (await movementsOf(s.shrId)).length;
        const goodBefore = await bal(s.shrId, "GOOD");
        const rejectBefore = await bal(s.shrId, "REJECT");

        const released = await release(issue, 0.6);

        expect(ResponseQCIssueSchema.safeParse(released.issue).success).toBe(true);
        expect(released.replayed).toBe(false);
        expect(released.issue.items![0]).toMatchObject({ returned_qty: 0.6, released_qty: 0.6 });
        expect(released.issue.items![0]!.releases).toHaveLength(1);
        expect(released.issue.items![0]!.releases![0]).toMatchObject({ qty: 0.6, reason: "Lolos pemeriksaan ulang", reversed_by: null });
        expect(await bal(s.shrId, "GOOD")).toBe(goodBefore + 300);
        expect(await bal(s.shrId, "REJECT")).toBe(rejectBefore - 300);
        const posted = (await movementsOf(s.shrId)).slice(baseline);
        expect(kindsOf(posted)).toEqual([["GOOD", 300], ["REJECT", -300]]);
        expect(new Set(posted.map((movement) => movement.posting_group_id)).size).toBe(1);
        const row = await prisma.qCIssueRelease.findFirstOrThrow({ where: { issue_item: { issue: { slug: issue.slug } } } });
        expect(row).toMatchObject({ posting_group_id: posted[0]!.posting_group_id, reverse_posting_group_id: null, created_by: SYSTEM_ACTOR.email });
        expect(Number(row.qty)).toBe(0.6);
        expect(await lotNumbers(lot.slug)).toMatchObject({ good: 2.6, reject: 0, loan: 0.4 });
        expect(released.issue.version).toBe(issue.version + 1);

        const second = await rejectionOf(release(released.issue, 0.1));

        expect(second).toMatchObject({ statusCode: 422, code: "QC_RELEASE_QTY_INVALID" });
        expect(await movementsOf(s.shrId)).toHaveLength(baseline + 2);
        expect(await lotNumbers(lot.slug)).toMatchObject({ good: 2.6 });
    });

    test("the reversal posts GOOD −300 and REJECT +300 in its own group, restores the lot GOOD to 2; a second reversal → 409 QC_RELEASE_ALREADY_REVERSED", async () => {
        const { s, lot, issue } = await loanWithReturn();
        const released = (await release(issue, 0.6)).issue;
        const afterRelease = (await movementsOf(s.shrId)).length;
        const releaseSlug = released.items![0]!.releases![0]!.slug;

        const reversed = await reverseRelease(released, releaseSlug);

        expect(reversed.issue.items![0]).toMatchObject({ released_qty: 0 });
        expect(reversed.issue.items![0]!.releases![0]).toMatchObject({ slug: releaseSlug, reversed_by: SYSTEM_ACTOR.email, reverse_reason: "Salah rilis" });
        const posted = (await movementsOf(s.shrId)).slice(afterRelease);
        expect(kindsOf(posted)).toEqual([["GOOD", -300], ["REJECT", 300]]);
        expect(new Set(posted.map((movement) => movement.posting_group_id)).size).toBe(1);
        const row = await prisma.qCIssueRelease.findFirstOrThrow({ where: { slug: releaseSlug } });
        expect(row.reverse_posting_group_id).toBe(posted[0]!.posting_group_id);
        expect(row.reverse_posting_group_id).not.toBe(row.posting_group_id);
        expect(await lotNumbers(lot.slug)).toMatchObject({ good: 2, reject: 0.6, loan: 0.4 });

        const again = await rejectionOf(reverseRelease(reversed.issue, releaseSlug));

        expect(again).toMatchObject({ statusCode: 409, code: "QC_RELEASE_ALREADY_REVERSED" });
        expect(await movementsOf(s.shrId)).toHaveLength(afterRelease + 2);
    });

    test("after a reversal the quantity can be released again (released_qty counts active releases only)", async () => {
        const { lot, issue } = await loanWithReturn();
        const released = (await release(issue, 0.6)).issue;
        const reversed = (await reverseRelease(released, released.items![0]!.releases![0]!.slug)).issue;

        const again = await release(reversed, 0.6);

        expect(again.issue.items![0]).toMatchObject({ released_qty: 0.6 });
        expect(again.issue.items![0]!.releases).toHaveLength(2);
        expect(await lotNumbers(lot.slug)).toMatchObject({ good: 2.6, reject: 0 });
    });

    test("a release on a CONSUMPTION line → 422 QC_RELEASE_QTY_INVALID and nothing posts", async () => {
        const { s, lot } = await seedDecided();
        const issue = await createIssue("CONSUMPTION", lot.slug, 1);
        const before = (await movementsOf(s.shrId)).length;

        const failure = await rejectionOf(release(issue, 0.5));

        expect(failure).toMatchObject({ statusCode: 422, code: "QC_RELEASE_QTY_INVALID" });
        expect(await movementsOf(s.shrId)).toHaveLength(before);
        expect(await prisma.qCIssueRelease.count()).toBe(0);
    });

    test("a release above the returned quantity (nothing returned yet) → 422 QC_RELEASE_QTY_INVALID", async () => {
        const { s, lot } = await seedDecided();
        const issue = await createIssue("LOAN", lot.slug, 1);
        const before = (await movementsOf(s.shrId)).length;

        const failure = await rejectionOf(release(issue, 0.1));

        expect(failure).toMatchObject({ statusCode: 422, code: "QC_RELEASE_QTY_INVALID" });
        expect(await movementsOf(s.shrId)).toHaveLength(before);
    });
});

describe("BR48: a return reversal below the released quantity is refused", () => {
    test("return 0.6, release 0.6, reverse the return → 409 QC_RELEASE_EXISTS; after the release is reversed the return reversal passes", async () => {
        const { s, lot, issue } = await loanWithReturn();
        const released = (await release(issue, 0.6)).issue;
        const returnSlug = released.items![0]!.returns[0]!.slug;
        const before = (await movementsOf(s.shrId)).length;

        const refused = await rejectionOf(reverseReturn(released, returnSlug));

        expect(refused).toMatchObject({ statusCode: 409, code: "QC_RELEASE_EXISTS" });
        expect(await movementsOf(s.shrId)).toHaveLength(before);
        expect(await lotNumbers(lot.slug)).toMatchObject({ good: 2.6, reject: 0, loan: 0.4 });
        expect(Number((await prisma.qCIssueItem.findFirstOrThrow({ where: { issue: { slug: issue.slug } } })).returned_qty)).toBe(0.6);

        const reversed = (await reverseRelease(released, released.items![0]!.releases![0]!.slug)).issue;
        const passed = await reverseReturn(reversed, returnSlug);

        expect(passed.issue.items![0]).toMatchObject({ returned_qty: 0, released_qty: 0 });
    });

    test("a return reversal that leaves returned at or above released passes (return 0.4 + 0.2, release 0.4, reverse the 0.2)", async () => {
        const { s, lot } = await seedDecided();
        const issue = await createIssue("LOAN", lot.slug, 1);
        const first = await returnQty(issue, lot.slug, 0.4);
        const second = await returnQty(first, lot.slug, 0.2);
        const released = (await release(second, 0.4)).issue;

        const reversed = await reverseReturn(released, released.items![0]!.returns[1]!.slug);

        expect(reversed.issue.items![0]).toMatchObject({ returned_qty: 0.4, released_qty: 0.4 });
        expect(await lotNumbers(lot.slug)).toMatchObject({ good: 2.4, reject: 0, loan: 0.6 });
        // The LOAN put 500 PCS in REJECT at Q; the release of 0.4 ROLL took 200 back; the return moved no stock.
        expect(await bal(s.shrId, "REJECT")).toBe(300);
    });
});

describe("BR40, AC65: the release and its reversal run the DRAFT sync", () => {
    test("lot GOOD 2.8: LOAN 1 ROLL → DRAFT line 1.8; return 0.6 and release 0.6 → 2.4 ROLL; the reversal → 1.8", async () => {
        const { lot } = await seedDecided(2.8);
        const draftLine = async () => {
            const draft = await prisma.qCPenyerahan.findFirst({ where: { incoming_id: lot.incoming_id, status: "DRAFT" }, include: { lines: { include: { lot: true } } } });
            return draft ? { version: draft.version, lines: draft.lines.map((line) => ({ lot: line.lot.slug, good: Number(line.lot.good_qty) })) } : null;
        };
        expect((await draftLine())!.lines).toEqual([{ lot: lot.slug, good: 2.8 }]);
        const issue = await createIssue("LOAN", lot.slug, 1);
        const returned = await returnQty(issue, lot.slug, 0.6);
        expect((await draftLine())!.lines).toEqual([{ lot: lot.slug, good: 1.8 }]);
        const versionBefore = (await draftLine())!.version;

        const released = (await release(returned, 0.6)).issue;

        expect((await draftLine())!.lines).toEqual([{ lot: lot.slug, good: 2.4 }]);
        expect((await draftLine())!.version).toBeGreaterThan(versionBefore);

        await reverseRelease(released, released.items![0]!.releases![0]!.slug);

        expect((await draftLine())!.lines).toEqual([{ lot: lot.slug, good: 1.8 }]);
    });

    test("a lot with remaining GOOD 0 gets its DRAFT line when a release brings GOOD back", async () => {
        const { lot } = await seedDecided(1);
        const issue = await createIssue("LOAN", lot.slug, 1);
        const returned = await returnQty(issue, lot.slug, 1);
        expect(await prisma.qCPenyerahanLine.count({ where: { lot_id: lot.id } })).toBe(0);

        await release(returned, 1);

        const lines = await prisma.qCPenyerahanLine.findMany({ where: { lot_id: lot.id }, include: { lot: true } });
        expect(lines).toHaveLength(1);
        expect(Number(lines[0]!.lot.good_qty)).toBe(1);
    });
});

describe("BR32, BR43: one posting group per release and per reversal, and the audit events", () => {
    test("ISSUE_RELEASED and ISSUE_RELEASE_REVERSED each carry their own posting group, the release slug, and the lot", async () => {
        const { lot, issue } = await loanWithReturn();
        const released = (await release(issue, 0.6)).issue;
        const row = await prisma.qCIssueRelease.findFirstOrThrow({ where: { issue_item: { issue: { slug: issue.slug } } } });
        await reverseRelease(released, row.slug);

        const events = await prisma.qCAuditEvent.findMany({
            where: { issue: { slug: issue.slug }, event_type: { in: ["ISSUE_RELEASED", "ISSUE_RELEASE_REVERSED"] } }, orderBy: { created_at: "asc" },
        });

        expect(events.map((event) => event.event_type)).toEqual(["ISSUE_RELEASED", "ISSUE_RELEASE_REVERSED"]);
        const reversedRow = await prisma.qCIssueRelease.findUniqueOrThrow({ where: { id: row.id } });
        expect(events[0]).toMatchObject({ lot_id: lot.id, source_type: "QC_ISSUE_RELEASE", source_id: row.id, posting_group_id: row.posting_group_id });
        expect(events[1]).toMatchObject({ lot_id: lot.id, source_type: "QC_ISSUE_RELEASE", source_id: row.id, posting_group_id: reversedRow.reverse_posting_group_id });
        expect(events.every((event) => event.idempotency_key !== null)).toBe(true);
    });

    test("the same key and payload returns the first result and posts nothing again", async () => {
        const { s, issue } = await loanWithReturn();
        const body = await releaseBody(issue, 0.6);
        const first = await issueService.release(issue.slug, body, SYSTEM_ACTOR);
        const movements = (await movementsOf(s.shrId)).length;

        const replay = await issueService.release(issue.slug, body, SYSTEM_ACTOR);

        expect(replay.replayed).toBe(true);
        expect(replay.issue.version).toBe(first.issue.version);
        expect(await movementsOf(s.shrId)).toHaveLength(movements);
        expect(await prisma.qCIssueRelease.count()).toBe(1);
    });
});

describe("the reversal refuses a shortfall (400 STOCK_INSUFFICIENT) and posts nothing", () => {
    test("the lot remaining GOOD is below the release: a second LOAN took the GOOD", async () => {
        const { s, lot, issue } = await loanWithReturn();
        const released = (await release(issue, 0.6)).issue;
        await createIssue("CONSUMPTION", lot.slug, 2.6);
        expect(await lotNumbers(lot.slug)).toMatchObject({ good: 0 });
        const before = (await movementsOf(s.shrId)).length;

        const failure = await rejectionOf(reverseRelease(released, released.items![0]!.releases![0]!.slug));

        expect(failure).toMatchObject({ statusCode: 400, code: "STOCK_INSUFFICIENT" });
        expect(await movementsOf(s.shrId)).toHaveLength(before);
        expect((await prisma.qCIssueRelease.findFirstOrThrow({ where: { issue_item: { issue: { slug: issue.slug } } } })).reversed_at).toBeNull();
    });

    test("GOOD of the item at Q is below the release (an opname-style adjustment) while the lot has enough", async () => {
        const { s, lot, issue } = await loanWithReturn();
        const released = (await release(issue, 0.6)).issue;
        await adjustGood(s.shrId, -(await bal(s.shrId, "GOOD")) + 100);
        expect(await bal(s.shrId, "GOOD")).toBe(100);
        const before = (await movementsOf(s.shrId)).length;

        const failure = await rejectionOf(reverseRelease(released, released.items![0]!.releases![0]!.slug));

        expect(failure).toMatchObject({ statusCode: 400, code: "STOCK_INSUFFICIENT" });
        expect(await movementsOf(s.shrId)).toHaveLength(before);
        expect(await lotNumbers(lot.slug)).toMatchObject({ good: 2.6 });
        expect(await prisma.qCIssueRelease.count({ where: { reversed_at: null } })).toBe(1);
    });
});

describe("held-lock race (L381, N5): a release and a return reversal on one issue line serialize", () => {
    const holdIssue = (issueId: string) =>
        holdLock(async (tx) => { await tx.$queryRaw`SELECT id FROM qc_issues WHERE id = ${issueId}::uuid FOR UPDATE`; });

    // The release is queued first, so the lock queue (FIFO) runs it first and it raises the issue version by 1. The return reversal
    // carries that next version, so it passes the version check and meets the release guard, not the CHECK (which stays the backstop).
    test("release queued first, return reversal second: the release posts, the reversal answers 409 QC_RELEASE_EXISTS, returned ≥ released", async () => {
        const { lot, issue } = await loanWithReturn();
        const row = await prisma.qCIssueItem.findFirstOrThrow({ where: { issue: { slug: issue.slug } } });
        const returnSlug = issue.items![0]!.returns[0]!.slug;
        const releasing = await releaseBody(issue, 0.6);
        const reversing = { ...(await reverseBody(issue)), expected_version: issue.version + 1 };
        const hold = await holdIssue(row.issue_id);

        const one = rejectionOf(issueService.release(issue.slug, releasing, SYSTEM_ACTOR));
        await waitForLockWaiters(1);
        const two = rejectionOf(issueService.reverseReturn(issue.slug, returnSlug, reversing, SYSTEM_ACTOR));
        await waitForLockWaiters(2);
        await hold.release();
        const [releaseResult, reverseResult] = await Promise.all([one, two]);

        expect(releaseResult).toBeNull();
        expect(reverseResult).toMatchObject({ statusCode: 409, code: "QC_RELEASE_EXISTS" });
        const final = await prisma.qCIssueItem.findUniqueOrThrow({ where: { id: row.id } });
        expect(Number(final.returned_qty)).toBe(0.6);
        expect(Number(final.released_qty)).toBe(0.6);
        expect(await lotNumbers(lot.slug)).toMatchObject({ good: 2.6, reject: 0, loan: 0.4 });
    });

    test("return reversal queued first, release second: the reversal passes, the release answers 422 QC_RELEASE_QTY_INVALID, nothing is released", async () => {
        const { s, lot, issue } = await loanWithReturn();
        const row = await prisma.qCIssueItem.findFirstOrThrow({ where: { issue: { slug: issue.slug } } });
        const returnSlug = issue.items![0]!.returns[0]!.slug;
        const reversing = await reverseBody(issue);
        const releasing = { ...(await releaseBody(issue, 0.6)), expected_version: issue.version + 1 };
        const before = (await movementsOf(s.shrId)).length;
        const hold = await holdIssue(row.issue_id);

        const one = rejectionOf(issueService.reverseReturn(issue.slug, returnSlug, reversing, SYSTEM_ACTOR));
        await waitForLockWaiters(1);
        const two = rejectionOf(issueService.release(issue.slug, releasing, SYSTEM_ACTOR));
        await waitForLockWaiters(2);
        await hold.release();
        const [reverseResult, releaseResult] = await Promise.all([one, two]);

        expect(reverseResult).toBeNull();
        expect(releaseResult).toMatchObject({ statusCode: 422, code: "QC_RELEASE_QTY_INVALID" });
        const final = await prisma.qCIssueItem.findUniqueOrThrow({ where: { id: row.id } });
        expect(Number(final.returned_qty)).toBe(0);
        expect(Number(final.released_qty)).toBe(0);
        expect(await movementsOf(s.shrId)).toHaveLength(before);
        expect(await lotNumbers(lot.slug)).toMatchObject({ good: 2, reject: 0, loan: 1 });
    });
});

import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, spyOn, test } from "bun:test";
import type { Client } from "pg";
import app from "../../../app.js";
import prisma from "../../../config/prisma.js";
import { encryptAccess } from "../../../lib/paseto.js";
import * as s3Lib from "../../../lib/s3.js";
import { TEST_STAFF_ID } from "../../setup.js";
import { loadSupplierCoverage } from "../../../lib/purchase-coverage/coverage.js";
import * as issueService from "../../../modules/application/qc/issue/issue.service.js";
import { QueryQCIssueSchema } from "../../../modules/application/qc/issue/issue.schema.js";
import { ensureQcWarehouse } from "../../fixtures/qc-warehouse.js";
import { holdLock, waitForLockWaiters } from "../../fixtures/race.js";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import {
    addDays, cleanupIssueLots, decideLot, holdAtQ, issueInput, jakartaToday, ledgerOf, LOCAL_PURCHASE_KEYS, lotState, lotVersion,
    seedCountedLot, staffActor, SYSTEM_ACTOR, type IssueLot,
} from "./issue.item.fixture.js";
import { finalRequestOf, finish } from "../incoming/incoming.decision-lot.fixture.js";
import { jakartaDate } from "../incoming/incoming.fixture.js";
import {
    correctNewest, save, saveDestructiveSort, savedStateOf, seedDirectLot, seedDirectSpecialLot, seedOlderLots, SORT, sortResult, STAFF,
} from "../incoming/incoming.full-inspection.fixture.js";
import { cleanupPlanIncoming, countedLot, type SeededPlanIncoming } from "../incoming/incoming.sampling-plan.fixture.js";
import { connectTestClient } from "../sampling-standard/sampling-standard.fixture.js";
import { statementsOf } from "../../fixtures/statements.js";

// Main's Goods Issue, loan return, and reversal tests on ITEM lots and the item ledger (back-merge T7, BR2, BR5, BR9). A lot holds HOLD at
// Gudang QC in the item ledger (T6b receive). The S4-2c exits are gone (BR5): there is no release and no return without a stock move.

const cleanup = async () => {
    await cleanupIssueLots();
    await ensureQcWarehouse();
};
beforeEach(cleanup);
afterEach(cleanup);

/** The body of one loan event on the current lot version. */
const eventBody = async (lot: IssueLot, issueVersion: number, itemSlug: string, qty: number) => ({
    expected_version: issueVersion, idempotency_key: crypto.randomUUID(), event_items: [{ issue_item_slug: itemSlug, qty, expected_lot_version: await lotVersion(lot) }],
});
const settleBody = async (lot: IssueLot, issueVersion: number, itemSlug: string, qty: number, reason: string) => ({ ...await eventBody(lot, issueVersion, itemSlug, qty), reason });
const reversalBody = (version: number, reason = "Salah catat") => ({ expected_version: version, idempotency_key: crypto.randomUUID(), reason });

describe("Goods Issue CONSUMPTION (QC-10)", () => {
    test("sampling 2 of a PO that received 100 lowers QC stock in the item ledger and keeps the PO RECEIVED", async () => {
        const lot = await seedCountedLot({ qty: 100 });
        const before = await lotVersion(lot);
        const { issue, replayed } = await issueService.create(await issueInput(lot, { type: "CONSUMPTION", qty: 2 }), SYSTEM_ACTOR);
        expect(replayed).toBe(false);
        expect(issue).toMatchObject({ type: "CONSUMPTION", purpose: "SAMPLING", status: "POSTED", version: 1, reason: "Sampel uji" });
        expect(issue.issue_number).toMatch(/^QCG-\d{6}-\d{5}$/);
        expect(issue.items?.[0]).toMatchObject({ source_condition: "HOLD", issued_qty: 2, outstanding_qty: 0, item_unit_qty: 2 });
        expect(issue.items?.[0]?.lot).toMatchObject({ slug: lot.lot_slug, po_slug: lot.flow.po.po_slug, incoming_slug: lot.incoming_slug });
        expect(await lotState(lot.lot_slug)).toMatchObject({ hold: 98, issued: 2, accepted: 100, version: before + 1 });
        expect(await holdAtQ(lot)).toBe(98);
        const [coverage] = await loadSupplierCoverage(prisma, [lot.flow.po.po_id]);
        expect(coverage?.supplier_received_qty.toNumber()).toBe(100);
        expect(coverage?.open_qty.toNumber()).toBe(0);
        const po = await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: lot.flow.po.po_id } });
        expect(po.status).toBe("RECEIVED");
        expect(issue.timeline?.map((event) => event.event_type)).toEqual(["ISSUE_POSTED"]);
    });

    test("BR2: the issue posts one movement of the item in the item unit, with the frozen factor of the PO line", async () => {
        const lot = await seedCountedLot({ qty: 10, ratio: 500 });
        const { issue } = await issueService.create(await issueInput(lot, { type: "CONSUMPTION", qty: 2 }), SYSTEM_ACTOR);
        // 10 line units × 500 = 5000 in the item unit; 2 line units leave 4000.
        expect(await holdAtQ(lot)).toBe(4000);
        expect(issue.items?.[0]).toMatchObject({ issued_qty: 2, item_unit_qty: 1000 });
        const movements = await prisma.itemStockMovement.findMany({ where: { item_id: lot.item_id, stock_condition: "HOLD" }, orderBy: { id: "asc" } });
        expect(movements.map((movement) => [Number(movement.qty), Number(movement.qty_before), Number(movement.qty_after)])).toEqual([[5000, 0, 5000], [1000, 5000, 4000]]);
        expect(new Set(movements.map((movement) => movement.posting_group_id)).size).toBe(2);
    });

    test("an issue cannot exceed the free balance or use a lot that is not counted yet", async () => {
        const lot = await seedCountedLot({ qty: 10 });
        await expect(issueService.create(await issueInput(lot, { type: "CONSUMPTION", qty: 11 }), SYSTEM_ACTOR)).rejects.toMatchObject({ code: "STOCK_INSUFFICIENT", statusCode: 400 });
        const current = await lotVersion(lot);
        await expect(issueService.create(await issueInput(lot, { type: "CONSUMPTION", qty: 1, version: current - 1 }), SYSTEM_ACTOR)).rejects.toMatchObject({ code: "STALE_VERSION", statusCode: 409 });
        // The count is undone (spec A3: issue after the count).
        await prisma.qCLot.update({ where: { id: lot.lot_id }, data: { counted_at: null, version: { increment: 1 } } });
        await expect(issueService.create(await issueInput(lot, { type: "CONSUMPTION", qty: 1 }), SYSTEM_ACTOR)).rejects.toMatchObject({ code: "QC_STATE_INVALID" });
        expect(await holdAtQ(lot)).toBe(10);
    });

    test("GOOD that is allocated is not free for an issue (QC-14)", async () => {
        const lot = await seedCountedLot({ qty: 10, good: 10 });
        // An allocation reserves 8 GOOD (written directly).
        await prisma.qCLot.update({ where: { id: lot.lot_id }, data: { allocated_good_qty: 8 } });
        await expect(issueService.create(await issueInput(lot, { type: "CONSUMPTION", qty: 3, condition: "GOOD" }), SYSTEM_ACTOR))
            .rejects.toMatchObject({ code: "STOCK_INSUFFICIENT" });
        const { issue } = await issueService.create(await issueInput(lot, { type: "CONSUMPTION", qty: 2, condition: "GOOD" }), SYSTEM_ACTOR);
        expect(issue.items?.[0]).toMatchObject({ source_condition: "GOOD", issued_qty: 2 });
        expect(await lotState(lot.lot_slug)).toMatchObject({ good: 8, allocated: 8, issued: 2 });
        expect(await ledgerOf(lot, lot.qc_warehouse_id, "GOOD")).toBe(8);
    });

    // Review r1 F1 (user decision 19 October 2026): REJECT stock stays in QC custody, also for a caller that skips the route schema.
    test("an issue from REJECT stock is refused and changes nothing", async () => {
        const lot = await seedCountedLot({ qty: 10, reject: 5 });
        const before = await lotState(lot.lot_slug);
        await expect(issueService.create(await issueInput(lot, { type: "CONSUMPTION", qty: 1, condition: "REJECT" }), SYSTEM_ACTOR))
            .rejects.toMatchObject({ code: "QC_ISSUE_CONDITION_INVALID", statusCode: 400 });
        expect(await lotState(lot.lot_slug)).toEqual(before);
        expect(await prisma.qCIssue.count({ where: { items: { some: { lot_id: lot.lot_id } } } })).toBe(0);
        expect(await ledgerOf(lot, lot.qc_warehouse_id, "REJECT")).toBe(5);
    });

    test("two concurrent issues never spend the same lot quantity (QC-14, QC-22)", async () => {
        const lot = await seedCountedLot({ qty: 10 });
        const results = await Promise.allSettled([
            issueInput(lot, { type: "CONSUMPTION", qty: 7 }).then((input) => issueService.create(input, SYSTEM_ACTOR)),
            issueInput(lot, { type: "CONSUMPTION", qty: 7 }).then((input) => issueService.create(input, SYSTEM_ACTOR)),
        ]);
        expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
        const rejected = results.find((result) => result.status === "rejected") as PromiseRejectedResult;
        // The loser waits for the lot lock, then sees the new lot version (or the spent balance).
        expect(["STALE_VERSION", "STOCK_INSUFFICIENT"]).toContain((rejected.reason as { code: string }).code);
        expect(await lotState(lot.lot_slug)).toMatchObject({ hold: 3, issued: 7 });
        expect(await holdAtQ(lot)).toBe(3);
    });
});

describe("repeated requests of a Goods Issue (S11, T08)", () => {
    /** Both sends wait for the Incoming lock of the lot. One posts, and the other one gives its result. */
    const twice = async (lot: IssueLot, send: () => Promise<{ replayed: boolean; issue: { slug: string; version: number } }>) => {
        const movements = await prisma.itemStockMovement.count();
        const held = await holdLock(async (tx) => { await tx.$queryRaw`SELECT id FROM qc_incomings WHERE slug = ${lot.incoming_slug} FOR UPDATE`; });
        const running = Promise.all([send(), send()]);
        await waitForLockWaiters(2);
        await held.release();
        const results = await running;
        expect(results.map((result) => result.replayed).sort()).toEqual([false, true]);
        expect(results[0]!.issue).toEqual(results[1]!.issue);
        return { issue: results[0]!.issue, moved: await prisma.itemStockMovement.count() - movements };
    };
    const eventsOf = (slug: string) => prisma.qCAuditEvent.count({ where: { issue: { slug }, idempotency_key: { not: null } } });

    test("two equal sends at the same time post once: create, return, settlement, and each reversal", async () => {
        const lot = await seedCountedLot({ qty: 20 });
        const loan = await issueInput(lot, { type: "LOAN", qty: 5 });
        const created = await twice(lot, () => issueService.create(loan, SYSTEM_ACTOR));
        expect(created.moved).toBe(1);
        const { slug } = created.issue;
        const view = () => issueService.detail(slug, SYSTEM_ACTOR);
        const itemSlug = (await view()).items![0]!.slug;
        const event = async (qty: number) => eventBody(lot, (await view()).version, itemSlug, qty);
        const reversal = async () => reversalBody((await view()).version, "Salah");

        const returned = await event(2);
        expect((await twice(lot, () => issueService.recordReturns(slug, returned, SYSTEM_ACTOR))).moved).toBe(1);
        const settled = { ...await event(1), reason: "Rusak" };
        expect((await twice(lot, () => issueService.recordSettlements(slug, settled, SYSTEM_ACTOR))).moved).toBe(0);
        expect(await lotState(lot.lot_slug)).toMatchObject({ hold: 17, loan: 2 });

        const [item] = (await view()).items!;
        const backSettled = await reversal();
        await twice(lot, () => issueService.reverseSettlement(slug, item!.settlements[0]!.slug, backSettled, SYSTEM_ACTOR));
        const backReturned = await reversal();
        expect((await twice(lot, () => issueService.reverseReturn(slug, item!.returns[0]!.slug, backReturned, SYSTEM_ACTOR))).moved).toBe(1);
        const back = await reversal();
        expect((await twice(lot, () => issueService.reverse(slug, back, SYSTEM_ACTOR))).moved).toBe(1);

        expect(await lotState(lot.lot_slug)).toMatchObject({ hold: 20, loan: 0, issued: 0 });
        expect(await holdAtQ(lot)).toBe(20);
        expect(await eventsOf(slug)).toBe(6);
    });

    test("one key of two officers is two requests, for each operation", async () => {
        const lots = [await seedCountedLot({ qty: 20 }), await seedCountedLot({ qty: 20 })];
        const base = await Promise.all(lots.map(lotVersion));
        const { issueWrite, issueReturn, issueSettle, issueReverse } = PERMISSIONS.qc;
        const officers = [SYSTEM_ACTOR, staffActor([issueWrite, issueReturn, issueSettle, issueReverse, ...LOCAL_PURCHASE_KEYS])];
        const key = crypto.randomUUID();
        type Call = (index: number) => Promise<{ replayed: boolean; issue: { slug: string } }>;
        /** Both officers send, then send again: each one gets the document of their own. */
        const each = async (call: Call) => {
            const first = [await call(0), await call(1)];
            const again = [await call(0), await call(1)];
            expect([...first, ...again].map((result) => result.replayed)).toEqual([false, false, true, true]);
            expect(again.map((result) => result.issue.slug)).toEqual(first.map((result) => result.issue.slug));
            return first.map((result) => result.issue.slug);
        };
        const inputs = await Promise.all(lots.map((lot) => issueInput(lot, { type: "LOAN", qty: 5, key })));
        const slugs = await each((index) => issueService.create(inputs[index]!, officers[index]!));
        const views = await Promise.all(slugs.map((slug) => issueService.detail(slug, SYSTEM_ACTOR)));
        const event = (index: number, step: number) => ({
            idempotency_key: key, expected_version: step, reason: "Rusak", event_items: [{ issue_item_slug: views[index]!.items![0]!.slug, qty: 1, expected_lot_version: base[index]! + step }],
        });
        await each((index) => { const { reason: _reason, ...body } = event(index, 1); return issueService.recordReturns(slugs[index]!, body, officers[index]!); });
        await each((index) => issueService.recordSettlements(slugs[index]!, event(index, 2), officers[index]!));

        const items = await Promise.all(slugs.map(async (slug) => (await issueService.detail(slug, SYSTEM_ACTOR)).items![0]!));
        const reversal = (step: number) => ({ idempotency_key: key, expected_version: step, reason: "Salah" });
        await each((index) => issueService.reverseSettlement(slugs[index]!, items[index]!.settlements[0]!.slug, reversal(3), officers[index]!));
        await each((index) => issueService.reverseReturn(slugs[index]!, items[index]!.returns[0]!.slug, reversal(4), officers[index]!));
        await each((index) => issueService.reverse(slugs[index]!, reversal(5), officers[index]!));
        for (const lot of lots) expect(await lotState(lot.lot_slug)).toMatchObject({ hold: 20, loan: 0 });
    });
});

describe("Goods Issue LOAN, returns, and settlements (QC-11, QC-12, QC-13)", () => {
    test("a loan keeps outstanding; partial return goes to HOLD; settlement does not debit QC twice", async () => {
        const lot = await seedCountedLot({ qty: 100, good: 90 });
        const { issue } = await issueService.create(await issueInput(lot, { type: "LOAN", qty: 10, condition: "GOOD" }), SYSTEM_ACTOR);
        expect(issue).toMatchObject({ type: "LOAN", status: "POSTED", custodian_location: "Lab R&D", due_date: addDays(7) });
        expect(issue.summary).toMatchObject({ issued_qty: 10, outstanding_qty: 10 });
        expect(await lotState(lot.lot_slug)).toMatchObject({ good: 80, loan: 10, hold: 10 });
        const itemSlug = issue.items![0]!.slug;

        const returned = (await issueService.recordReturns(issue.slug, await eventBody(lot, 1, itemSlug, 4), SYSTEM_ACTOR)).issue;
        expect(returned.status).toBe("PARTIALLY_RETURNED");
        expect(returned.items?.[0]).toMatchObject({ returned_qty: 4, outstanding_qty: 6 });
        // A return goes to HOLD, never back to GOOD (spec A6).
        expect(await lotState(lot.lot_slug)).toMatchObject({ good: 80, hold: 14, loan: 6 });
        expect(await holdAtQ(lot)).toBe(14);

        await expect(issueService.recordSettlements(issue.slug, await settleBody(lot, returned.version, itemSlug, 7, "Habis dipakai"), SYSTEM_ACTOR))
            .rejects.toMatchObject({ code: "QC_QUANTITY_MISMATCH" });
        const settled = (await issueService.recordSettlements(issue.slug, await settleBody(lot, returned.version, itemSlug, 6, "Habis dipakai"), SYSTEM_ACTOR)).issue;
        expect(settled.status).toBe("SETTLED");
        expect(settled.items?.[0]).toMatchObject({ issued_qty: 10, returned_qty: 4, settled_qty: 6, outstanding_qty: 0 });
        expect(settled.items?.[0]?.settlements[0]).toMatchObject({ qty: 6, reason: "Habis dipakai", reversed: false });
        // Settlement moves the loan to permanent issue; the QC balance does not change a second time (BR5: no REJECT exit).
        expect(await lotState(lot.lot_slug)).toMatchObject({ good: 80, hold: 14, loan: 0, issued: 6 });
        expect(await holdAtQ(lot)).toBe(14);
        expect(await ledgerOf(lot, lot.qc_warehouse_id, "GOOD")).toBe(80);
        expect(await ledgerOf(lot, lot.qc_warehouse_id, "REJECT")).toBe(0);
        await expect(issueService.recordReturns(issue.slug, await eventBody(lot, settled.version, itemSlug, 1), SYSTEM_ACTOR)).rejects.toMatchObject({ code: "QC_STATE_INVALID" });
    });

    test("full return makes the loan RETURNED; returns and settlements apply to LOAN only", async () => {
        const lot = await seedCountedLot({ qty: 20 });
        const consumption = (await issueService.create(await issueInput(lot, { type: "CONSUMPTION", qty: 1 }), SYSTEM_ACTOR)).issue;
        await expect(issueService.recordReturns(consumption.slug, await eventBody(lot, 1, consumption.items![0]!.slug, 1), SYSTEM_ACTOR)).rejects.toMatchObject({ code: "QC_STATE_INVALID" });
        const loan = (await issueService.create(await issueInput(lot, { type: "LOAN", qty: 5 }), SYSTEM_ACTOR)).issue;
        const returned = (await issueService.recordReturns(loan.slug, await eventBody(lot, 1, loan.items![0]!.slug, 5), SYSTEM_ACTOR)).issue;
        expect(returned.status).toBe("RETURNED");
        expect(returned.summary.outstanding_qty).toBe(0);
    });

    test("an outstanding loan keeps the Incoming in QUALITY_CHECK until it is returned or settled", async () => {
        const lot = await seedCountedLot({ qty: 10 });
        const statusOf = async () => (await prisma.qCIncoming.findUniqueOrThrow({ where: { id: lot.incoming_id }, select: { status: true } })).status;
        const loan = (await issueService.create(await issueInput(lot, { type: "LOAN", qty: 2 }), SYSTEM_ACTOR)).issue;
        await decideLot(lot, { good: 8, reject: 0 });
        expect(await statusOf()).toBe("QUALITY_CHECK");
        await issueService.recordSettlements(loan.slug, await settleBody(lot, 1, loan.items![0]!.slug, 2, "Tidak kembali"), SYSTEM_ACTOR);
        expect(await statusOf()).toBe("INSPECTION_COMPLETED");
    });

    test("BR15: a loan event quantity that is no valid item-unit quantity is refused with 422 at event_items.0.qty and nothing posts", async () => {
        const lot = await seedCountedLot({ qty: 10 });
        const loan = (await issueService.create(await issueInput(lot, { type: "LOAN", qty: 5 }), SYSTEM_ACTOR)).issue;
        // One line unit is a third of an item unit: 1 line unit gives 0.333…, more than 2 decimals.
        await prisma.purchaseOrderItem.update({ where: { id: lot.flow.po.po_item_ids[0]! }, data: { item_unit_ratio_n: 1, item_unit_ratio_d: 3 } });
        const before = { lot: await lotState(lot.lot_slug), movements: await prisma.itemStockMovement.count({ where: { item_id: lot.item_id } }) };
        const error = await issueService.recordSettlements(loan.slug, await settleBody(lot, 1, loan.items![0]!.slug, 1, "Hilang"), SYSTEM_ACTOR).then(() => null, (reason: unknown) => reason);
        expect(error).toMatchObject({ statusCode: 422, code: "QC_ITEM_UNIT_QTY_INVALID" });
        expect({ lot: await lotState(lot.lot_slug), movements: await prisma.itemStockMovement.count({ where: { item_id: lot.item_id } }) }).toEqual(before);
    });
});

describe("Goods Issue reversals (Q07 Langkah 3)", () => {
    test("an issue with an active return cannot be reversed; after the return reversal it can", async () => {
        const lot = await seedCountedLot({ qty: 10 });
        const loan = (await issueService.create(await issueInput(lot, { type: "LOAN", qty: 6 }), SYSTEM_ACTOR)).issue;
        const returned = (await issueService.recordReturns(loan.slug, await eventBody(lot, 1, loan.items![0]!.slug, 2), SYSTEM_ACTOR)).issue;
        await expect(issueService.reverse(loan.slug, reversalBody(returned.version), SYSTEM_ACTOR)).rejects.toMatchObject({ code: "QC_DOWNSTREAM_EXISTS" });
        const returnSlug = returned.items![0]!.returns[0]!.slug;
        const reopened = (await issueService.reverseReturn(loan.slug, returnSlug, reversalBody(returned.version), SYSTEM_ACTOR)).issue;
        expect(reopened.status).toBe("POSTED");
        expect(reopened.items?.[0]?.returns[0]?.reversed).toBe(true);
        expect(await lotState(lot.lot_slug)).toMatchObject({ hold: 4, loan: 6 });
        const reversed = (await issueService.reverse(loan.slug, reversalBody(reopened.version), SYSTEM_ACTOR)).issue;
        expect(reversed).toMatchObject({ status: "REVERSED", reverse_reason: "Salah catat" });
        expect(reversed.corrections?.map((correction) => correction.kind)).toEqual(["RETURN", "ISSUE"]);
        expect(await lotState(lot.lot_slug)).toMatchObject({ hold: 10, loan: 0, issued: 0 });
        expect(await holdAtQ(lot)).toBe(10);
        await expect(issueService.reverse(loan.slug, reversalBody(reversed.version, "Lagi"), SYSTEM_ACTOR)).rejects.toMatchObject({ code: "QC_STATE_INVALID" });
    });

    test("(code-be r1 F2) a reversed LOAN shows outstanding 0 on the reverse, detail, and list responses; history stays", async () => {
        const lot = await seedCountedLot({ qty: 10 });
        const loan = (await issueService.create(await issueInput(lot, { type: "LOAN", qty: 6 }), SYSTEM_ACTOR)).issue;
        expect(loan.summary.outstanding_qty).toBe(6);
        const reversed = (await issueService.reverse(loan.slug, reversalBody(loan.version), SYSTEM_ACTOR)).issue;
        expect(await lotState(lot.lot_slug)).toMatchObject({ loan: 0 });
        const expectReversed = (issue: typeof reversed) => {
            expect(issue.status).toBe("REVERSED");
            expect(issue.summary).toMatchObject({ issued_qty: 6, returned_qty: 0, settled_qty: 0, outstanding_qty: 0 });
        };
        expectReversed(reversed);
        expect(reversed.items?.[0]).toMatchObject({ issued_qty: 6, outstanding_qty: 0 });
        const detail = await issueService.detail(loan.slug, SYSTEM_ACTOR);
        expectReversed(detail);
        expect(detail.items?.[0]).toMatchObject({ issued_qty: 6, outstanding_qty: 0 });
        const list = await issueService.list(QueryQCIssueSchema.parse({ search: loan.issue_number }), SYSTEM_ACTOR);
        expect(list.items.map((row) => row.slug)).toEqual([loan.slug]);
        expectReversed(list.items[0]!);
    });

    test("a return reversal needs the returned HOLD to be free; a settlement reversal reopens the loan without stock", async () => {
        const lot = await seedCountedLot({ qty: 10 });
        const loan = (await issueService.create(await issueInput(lot, { type: "LOAN", qty: 10 }), SYSTEM_ACTOR)).issue;
        const returned = (await issueService.recordReturns(loan.slug, await eventBody(lot, 1, loan.items![0]!.slug, 5), SYSTEM_ACTOR)).issue;
        // The returned HOLD is decided GOOD, so it is not free any more.
        await decideLot(lot, { good: 5, reject: 0 });
        await expect(issueService.reverseReturn(loan.slug, returned.items![0]!.returns[0]!.slug, reversalBody(returned.version, "Salah"), SYSTEM_ACTOR))
            .rejects.toMatchObject({ code: "STOCK_INSUFFICIENT" });

        const settled = (await issueService.recordSettlements(loan.slug, await settleBody(lot, returned.version, loan.items![0]!.slug, 5, "Hilang"), SYSTEM_ACTOR)).issue;
        const [holdBefore, goodBefore] = [await holdAtQ(lot), await ledgerOf(lot, lot.qc_warehouse_id, "GOOD")];
        const reopened = (await issueService.reverseSettlement(loan.slug, settled.items![0]!.settlements[0]!.slug, reversalBody(settled.version, "Ternyata ada"), SYSTEM_ACTOR)).issue;
        expect(reopened.status).toBe("PARTIALLY_RETURNED");
        expect(reopened.items?.[0]).toMatchObject({ settled_qty: 0, outstanding_qty: 5 });
        expect(await lotState(lot.lot_slug)).toMatchObject({ loan: 5, issued: 0 });
        expect(await holdAtQ(lot)).toBe(holdBefore);
        expect(await ledgerOf(lot, lot.qc_warehouse_id, "GOOD")).toBe(goodBefore);
    });

    test("(Q12R CR-4) a reversal into an archived QC warehouse is refused with 409 and changes nothing", async () => {
        const lot = await seedCountedLot({ qty: 10 });
        const consumed = (await issueService.create(await issueInput(lot, { type: "CONSUMPTION", qty: 10 }), SYSTEM_ACTOR)).issue;
        // The archive guard allows it: the lot has no balance and no open loan.
        // The archive is written as the warehouse service writes it (`deleted_at`); the service itself loads only after T7b.
        await prisma.warehouse.update({ where: { id: lot.qc_warehouse_id }, data: { deleted_at: new Date() } });
        const snapshot = async () => ({ lot: await lotState(lot.lot_slug), hold: await holdAtQ(lot), status: (await issueService.detail(consumed.slug, SYSTEM_ACTOR)).status });
        const before = await snapshot();
        await expect(issueService.reverse(consumed.slug, reversalBody(consumed.version), SYSTEM_ACTOR)).rejects.toMatchObject({ code: "WAREHOUSE_ARCHIVED", statusCode: 409 });
        expect(await snapshot()).toEqual(before);
        expect(before.status).toBe("POSTED");
    });
});

describe("Goods Issue with two conditions of one lot (Q12R code review)", () => {
    const ledger = (lot: IssueLot, condition: "GOOD" | "HOLD") => ledgerOf(lot, lot.qc_warehouse_id, condition);
    const twoConditions = async (lot: IssueLot, type: "CONSUMPTION" | "LOAN", good: number, hold: number) => {
        const version = await lotVersion(lot);
        const input = await issueInput(lot, { type, qty: good, condition: "GOOD", version });
        return { ...input, items: [...input.items, { lot_slug: lot.lot_slug, expected_lot_version: version, source_condition: "HOLD" as const, qty: hold }] };
    };

    test("a loan, its returns, and a consumption reversal keep the lot balances equal to the ledger", async () => {
        const lot = await seedCountedLot({ qty: 10, good: 4 });
        const loan = (await issueService.create(await twoConditions(lot, "LOAN", 2, 3), SYSTEM_ACTOR)).issue;
        expect(await lotState(lot.lot_slug)).toMatchObject({ good: 2, hold: 3, loan: 5 });
        expect([await ledger(lot, "GOOD"), await ledger(lot, "HOLD")]).toEqual([2, 3]);

        const version = await lotVersion(lot);
        await issueService.recordReturns(loan.slug, {
            expected_version: loan.version, idempotency_key: crypto.randomUUID(),
            event_items: loan.items!.map((item) => ({ issue_item_slug: item.slug, qty: item.issued_qty, expected_lot_version: version })),
        }, SYSTEM_ACTOR);
        // Returns go to HOLD (spec A6).
        expect(await lotState(lot.lot_slug)).toMatchObject({ good: 2, hold: 8, loan: 0 });
        expect([await ledger(lot, "GOOD"), await ledger(lot, "HOLD")]).toEqual([2, 8]);

        const consumption = (await issueService.create(await twoConditions(lot, "CONSUMPTION", 1, 2), SYSTEM_ACTOR)).issue;
        expect(await lotState(lot.lot_slug)).toMatchObject({ good: 1, hold: 6, issued: 3 });
        await issueService.reverse(consumption.slug, reversalBody(consumption.version), SYSTEM_ACTOR);
        expect(await lotState(lot.lot_slug)).toMatchObject({ good: 2, hold: 8, issued: 0 });
        expect([await ledger(lot, "GOOD"), await ledger(lot, "HOLD")]).toEqual([2, 8]);
    });
});

describe("Goods Issue idempotency and access", () => {
    test("a retry after the actor lost the category key is refused, not replayed (SEC-QC-02)", async () => {
        const lot = await seedCountedLot({ qty: 10 });
        const keys = [PERMISSIONS.qc.issueRead, PERMISSIONS.qc.issueWrite];
        const input = await issueInput(lot, { type: "CONSUMPTION", qty: 1 });
        const first = await issueService.create(input, staffActor([...keys, ...LOCAL_PURCHASE_KEYS]));
        await expect(issueService.create(input, staffActor(keys))).rejects.toMatchObject({ statusCode: 403 });
        const retry = await issueService.create(input, staffActor([...keys, ...LOCAL_PURCHASE_KEYS]));
        expect(retry).toMatchObject({ replayed: true, issue: { slug: first.issue.slug } });
    });

    test("a retry after a reversal returns the first result, not the current aggregate (F4)", async () => {
        const lot = await seedCountedLot({ qty: 10 });
        const input = await issueInput(lot, { type: "CONSUMPTION", qty: 1 });
        const first = await issueService.create(input, SYSTEM_ACTOR);
        await issueService.reverse(first.issue.slug, reversalBody(first.issue.version), SYSTEM_ACTOR);
        const retry = await issueService.create(input, SYSTEM_ACTOR);
        expect(retry.replayed).toBe(true);
        expect(retry.issue).toEqual(first.issue);
        expect(retry.issue.status).toBe("POSTED");
    });

    test("an identical retry replays; key reuse is a conflict; the PO category read key is required", async () => {
        const lot = await seedCountedLot({ qty: 10, category: "IMPORT" });
        const input = await issueInput(lot, { type: "CONSUMPTION", qty: 1 });
        const first = await issueService.create(input, SYSTEM_ACTOR);
        const retry = await issueService.create(input, SYSTEM_ACTOR);
        expect(retry.replayed).toBe(true);
        expect(retry.issue.slug).toBe(first.issue.slug);
        expect(await prisma.qCIssue.count()).toBe(1);
        await expect(issueService.create({ ...input, recipient_name: "Orang lain" }, SYSTEM_ACTOR)).rejects.toMatchObject({ code: "IDEMPOTENCY_CONFLICT" });

        const localUser = staffActor([PERMISSIONS.qc.issueRead, PERMISSIONS.qc.issueWrite, ...LOCAL_PURCHASE_KEYS]);
        await expect(issueService.create(await issueInput(lot, { type: "CONSUMPTION", qty: 1 }), localUser)).rejects.toMatchObject({ statusCode: 403 });
        await expect(issueService.detail(first.issue.slug, localUser)).rejects.toMatchObject({ statusCode: 403 });
        const list = await issueService.list({ page: 1, take: 25, sortBy: "created_at", sortOrder: "desc" }, localUser);
        expect(list.items).toHaveLength(0);
        const importUser = staffActor([PERMISSIONS.qc.issueRead, "qc:category:import:read"]);
        const visible = await issueService.list({ page: 1, take: 25, sortBy: "created_at", sortOrder: "desc", lot_slug: lot.lot_slug }, importUser);
        expect(visible.items.map((item) => item.slug)).toEqual([first.issue.slug]);
        expect(visible.items[0]?.items).toBeUndefined();
    });
});

describe("Goods Issue list rows and detail (ADR 0026 §3: output pinned literally)", () => {
    test("every list row and the detail read match the pinned output, across status and type cases", async () => {
        const lot = await seedCountedLot({ qty: 100, good: 40 });
        const lotItem = async (condition: "GOOD" | "HOLD", qty: number) => ({ lot_slug: lot.lot_slug, expected_lot_version: await lotVersion(lot), source_condition: condition, qty });
        const base = (type: "CONSUMPTION" | "LOAN") => ({
            type, purpose: "SAMPLING" as const, occurred_on: jakartaToday(), recipient_name: "Lab QC", idempotency_key: crypto.randomUUID(),
            ...(type === "CONSUMPTION" ? { reason: "Sampel uji" } : { custodian_location: "Lab R&D", due_date: addDays(7) }),
        });
        const eventItem = async (itemSlug: string, qty: number) => ({ issue_item_slug: itemSlug, qty, expected_lot_version: await lotVersion(lot) });

        // A: a two-item LOAN with a partial return on item 1 and a partial settlement on item 2.
        const createdA = (await issueService.create({ ...base("LOAN"), items: [await lotItem("GOOD", 10)] }, SYSTEM_ACTOR)).issue;
        const loanA = (await issueService.create({ ...base("LOAN"), items: [await lotItem("GOOD", 8), await lotItem("HOLD", 2)] }, SYSTEM_ACTOR)).issue;
        const [itemA1, itemA2] = [loanA.items!.find((item) => item.source_condition === "GOOD")!, loanA.items!.find((item) => item.source_condition === "HOLD")!];
        const returnedA = (await issueService.recordReturns(loanA.slug, {
            expected_version: loanA.version, idempotency_key: crypto.randomUUID(), event_items: [await eventItem(itemA1.slug, 4)],
        }, SYSTEM_ACTOR)).issue;
        const settledA = (await issueService.recordSettlements(loanA.slug, {
            expected_version: returnedA.version, idempotency_key: crypto.randomUUID(), reason: "Habis dipakai", event_items: [await eventItem(itemA2.slug, 1)],
        }, SYSTEM_ACTOR)).issue;
        // B: a LOAN whose only return is reversed (a correction row): returned goes back to 0.
        const loanB = (await issueService.create({ ...base("LOAN"), items: [await lotItem("HOLD", 6)] }, SYSTEM_ACTOR)).issue;
        const returnedB = (await issueService.recordReturns(loanB.slug, {
            expected_version: loanB.version, idempotency_key: crypto.randomUUID(), event_items: [await eventItem(loanB.items![0]!.slug, 2)],
        }, SYSTEM_ACTOR)).issue;
        const reversedReturnB = (await issueService.reverseReturn(loanB.slug, returnedB.items![0]!.returns[0]!.slug, reversalBody(returnedB.version, "Salah"), SYSTEM_ACTOR)).issue;
        // C: a CONSUMPTION never has an outstanding quantity.
        const consumptionC = (await issueService.create({ ...base("CONSUMPTION"), items: [await lotItem("HOLD", 5)] }, SYSTEM_ACTOR)).issue;
        // D: a reversed LOAN keeps issued as history and shows outstanding 0.
        const loanD = (await issueService.create({ ...base("LOAN"), items: [await lotItem("HOLD", 2)] }, SYSTEM_ACTOR)).issue;
        const reversedD = (await issueService.reverse(loanD.slug, reversalBody(loanD.version), SYSTEM_ACTOR)).issue;

        expect(settledA.status).toBe("PARTIALLY_RETURNED");
        expect(reversedReturnB.status).toBe("POSTED");
        // Literal output of main's list and detail, with the item fields of the lot reference (BR29, BR15). Generated ids, names, and timestamps use matchers.
        const text = expect.any(String);
        // The expected values use matchers and plain strings, so they are not assignable to the DTO types: pass them through `pinned`.
        const pinned = (value: unknown) => value as never;
        const stamp = expect.any(Date);
        const issueFields = (slug: string, overrides: Record<string, unknown>) => ({
            created_at: stamp, created_by: "qc-system@test.local", custodian_location: "Lab R&D", due_date: addDays(7),
            issue_number: expect.stringMatching(/^QCG-\d{6}-\d{5}$/), notes: null, occurred_on: jakartaToday(), purpose: "SAMPLING", purpose_detail: null,
            qc_warehouse: { name: text, slug: text }, reason: null, recipient_name: "Lab QC", reverse_reason: null, reversed_at: null, reversed_by: null,
            slug, updated_at: stamp,
            // special-test api.md → Goods Issue list: the one lot of the items, and no special test for a manual Goods Issue.
            lot_code: expect.stringMatching(/^LOT-\d{6}-\d{5}$/), special_test: null, ...overrides,
        });
        const summary = (issued_qty: number, returned_qty: number, settled_qty: number, outstanding_qty: number, item_count: number) => ({ issued_qty, returned_qty, settled_qty, outstanding_qty, item_count });
        const expectedRows = [
            issueFields(createdA.slug, { status: "POSTED", type: "LOAN", version: 1, summary: summary(10, 0, 0, 10, 1) }),
            issueFields(loanA.slug, { status: "PARTIALLY_RETURNED", type: "LOAN", version: 3, summary: summary(10, 4, 1, 5, 2) }),
            issueFields(loanB.slug, { status: "POSTED", type: "LOAN", version: 3, summary: summary(6, 0, 0, 6, 1) }),
            issueFields(consumptionC.slug, { status: "POSTED", type: "CONSUMPTION", version: 1, custodian_location: null, due_date: null, reason: "Sampel uji", summary: summary(5, 0, 0, 0, 1) }),
            issueFields(reversedD.slug, { status: "REVERSED", type: "LOAN", version: 2, reverse_reason: "Salah catat", reversed_at: stamp, reversed_by: "qc-system@test.local", summary: summary(2, 0, 0, 0, 1) }),
        ];

        const list = await issueService.list(QueryQCIssueSchema.parse({ lot_slug: lot.lot_slug, take: 500 }), SYSTEM_ACTOR);
        expect(list.total).toBe(5);
        expect(list.take).toBe(500);
        // Newest first; a list row has no items, corrections, timeline, or attachments.
        expect(list.items).toEqual(pinned([...expectedRows].reverse()));

        // The lot reference of an item lot: the item fields, no rm, fg, or uom (BR29, BR13).
        const lotView = {
            destination_kind: "RM", destination_warehouse: { name: text, slug: text }, incoming_number: expect.stringMatching(/^QCI-/),
            incoming_slug: text, lot_code: expect.stringMatching(/^LOT-\d{6}-\d{5}$/), po_number: text, po_slug: text, qc_warehouse: { name: text, slug: text },
            delivery_note_number: text, slug: lot.lot_slug, supplier_batch: "B-1", version: await lotVersion(lot),
            // Additive (final-decision BR67, plan 2026-12-22 T9): the mark of an internal SJ number; a typed SJ number has none.
            delivery_note_number_internal: false,
            item: { id: lot.item_id, sku: text, name: text, type: "RM" }, unit: { id: expect.any(Number), name: text },
            item_unit_ratio: { n: "1", d: "1" }, item_unit: { id: expect.any(Number), name: text }, item_unit_qty: 100,
        };
        const event = (overrides: Record<string, unknown>) => ({ created_at: stamp, created_by: "qc-system@test.local", occurred_on: jakartaToday(), reversed: false, slug: text, ...overrides });
        const timelineEntry = (event_type: string, lot_slug: string | null) => ({ actor_email: "qc-system@test.local", created_at: stamp, event_type, lot_slug, slug: text });

        // Detail A: a partial return on a GOOD item and a partial settlement on a HOLD item.
        // Both items share one created_at, so their order is the random id order: sort by source_condition (GOOD, HOLD).
        const detailA = await issueService.detail(loanA.slug, SYSTEM_ACTOR);
        expect({ ...detailA, items: [...detailA.items!].sort((left, right) => left.source_condition.localeCompare(right.source_condition)) }).toEqual(pinned({
            ...expectedRows[1],
            // special-test BR23: only a Goods Issue of a special test can be blocked.
            reversal_blocked: null,
            items: [
                { issued_qty: 8, item_unit_qty: 8, lot: lotView, outstanding_qty: 4, returned_qty: 4, returns: [event({ notes: null, qty: 4 })], settled_qty: 0, settlements: [], slug: text, source_condition: "GOOD" },
                { issued_qty: 2, item_unit_qty: 2, lot: lotView, outstanding_qty: 1, returned_qty: 0, returns: [], settled_qty: 1, settlements: [event({ qty: 1, reason: "Habis dipakai" })], slug: text, source_condition: "HOLD" },
            ],
            corrections: [],
            timeline: [timelineEntry("ISSUE_POSTED", null), timelineEntry("ISSUE_RETURNED", lot.lot_slug), timelineEntry("ISSUE_SETTLED", lot.lot_slug)],
            attachments: [],
        }));
        // Detail B: a reversed return keeps the event flagged and adds a RETURN correction; outstanding is back to 6.
        expect(await issueService.detail(loanB.slug, SYSTEM_ACTOR)).toEqual(pinned({
            ...expectedRows[2],
            reversal_blocked: null,
            items: [{ issued_qty: 6, item_unit_qty: 6, lot: lotView, outstanding_qty: 6, returned_qty: 0, returns: [event({ notes: null, qty: 2, reversed: true })], settled_qty: 0, settlements: [], slug: text, source_condition: "HOLD" }],
            corrections: [{ created_at: stamp, created_by: "qc-system@test.local", kind: "RETURN", occurred_on: jakartaToday(), reason: "Salah", slug: text, source_event_slug: text }],
            timeline: [timelineEntry("ISSUE_POSTED", null), timelineEntry("ISSUE_RETURNED", lot.lot_slug), timelineEntry("ISSUE_RETURN_REVERSED", lot.lot_slug)],
            attachments: [],
        }));
        // Detail D: a reversed issue keeps issued 2, shows outstanding 0, and adds an ISSUE correction.
        expect(await issueService.detail(reversedD.slug, SYSTEM_ACTOR)).toEqual(pinned({
            ...expectedRows[4],
            reversal_blocked: null,
            items: [{ issued_qty: 2, item_unit_qty: 2, lot: lotView, outstanding_qty: 0, returned_qty: 0, returns: [], settled_qty: 0, settlements: [], slug: text, source_condition: "HOLD" }],
            corrections: [{ created_at: stamp, created_by: "qc-system@test.local", kind: "ISSUE", occurred_on: jakartaToday(), reason: "Salah catat", slug: text, source_event_slug: null }],
            timeline: [timelineEntry("ISSUE_POSTED", null), timelineEntry("ISSUE_REVERSED", null)],
            attachments: [],
        }));
    });
});

describe("Goods Issue list category scope (ADR 0026 §3, Q1)", () => {
    const query = { page: 1, take: 25, sortBy: "created_at" as const, sortOrder: "desc" as const };
    const ALL_READ_KEYS = [PERMISSIONS.qc.issueRead, "qc:category:local:read", "qc:category:import:read", "qc:category:fragrance:read"];
    const consume = async (lot: IssueLot) => (await issueService.create(await issueInput(lot, { type: "CONSUMPTION", qty: 1 }), SYSTEM_ACTOR)).issue.slug;

    test("an actor with all three read keys and a system actor list the same issues and total", async () => {
        const slugs = [await consume(await seedCountedLot({ qty: 10 })), await consume(await seedCountedLot({ qty: 10, category: "IMPORT" })), await consume(await seedCountedLot({ qty: 10, category: "FRAGRANCE" }))];
        const all = await issueService.list(query, staffActor(ALL_READ_KEYS));
        const system = await issueService.list(query, SYSTEM_ACTOR);
        expect(all.total).toBe(3);
        expect([...all.items.map((item) => item.slug)].sort()).toEqual([...slugs].sort());
        expect(all.items).toEqual(system.items);
        expect(system.total).toBe(3);
    });

    test("a LOCAL-only actor does not see an issue of an IMPORT or FRAGRANCE PO", async () => {
        const local = await consume(await seedCountedLot({ qty: 10 }));
        await consume(await seedCountedLot({ qty: 10, category: "IMPORT" }));
        await consume(await seedCountedLot({ qty: 10, category: "FRAGRANCE" }));
        const result = await issueService.list(query, staffActor([PERMISSIONS.qc.issueRead, ...LOCAL_PURCHASE_KEYS]));
        expect(result.items.map((item) => item.slug)).toEqual([local]);
        expect(result.total).toBe(1);
    });

    test("an issue with lots of LOCAL and FRAGRANCE stays hidden from a LOCAL + IMPORT actor, and the total matches", async () => {
        const first = await seedCountedLot({ qty: 30 });
        const second = await seedCountedLot({ qty: 20, category: "FRAGRANCE" });
        const mixed = (await issueService.create({
            ...await issueInput(first, { type: "CONSUMPTION", qty: 1 }),
            items: await Promise.all([first, second].map(async (lot) => ({ lot_slug: lot.lot_slug, expected_lot_version: await lotVersion(lot), source_condition: "HOLD" as const, qty: 1 }))),
        }, SYSTEM_ACTOR)).issue.slug;
        const pureLocal = await consume(await seedCountedLot({ qty: 10 }));
        const localImport = staffActor([PERMISSIONS.qc.issueRead, "qc:category:local:read", "qc:category:import:read"]);
        const hidden = await issueService.list(query, localImport);
        expect(hidden.items.map((item) => item.slug)).toEqual([pureLocal]);
        expect(hidden.total).toBe(1);
        const visible = await issueService.list(query, staffActor(ALL_READ_KEYS));
        expect(visible.items.map((item) => item.slug).sort()).toEqual([mixed, pureLocal].sort());
        expect(visible.total).toBe(2);
        // special-test api.md → Goods Issue list: an issue of two lots has no single lot code.
        expect(visible.items.find((item) => item.slug === mixed)?.lot_code).toBeNull();
        expect(visible.items.find((item) => item.slug === pureLocal)?.lot_code).toMatch(/^LOT-/);
    });
});

// special-test plan N3 (T14): `specialTestHold` is an option of the internal posting of a quality check only. The Goods Issue route
// and the Goods Issue service never take it, so a DIRECT lot in Gudang QC still issues GOOD only (A4).
// Back-merge T6: the lot is an item lot (`IssueLot`); `issueInput` is async on staging.
describe("special-test N3: a manual Goods Issue never takes the internal specialTestHold option", () => {
    const seedDirectLotInQc = async (): Promise<IssueLot> => {
        const lot = await seedCountedLot({ qty: 20 });
        await prisma.qCIncoming.update({ where: { slug: lot.incoming_slug }, data: { coverage_rule: "DIRECT" } });
        await prisma.qCLot.update({ where: { id: lot.lot_id }, data: { stock_place: "QC_WAREHOUSE" } });
        return lot;
    };

    test("the Goods Issue route refuses a body with specialTestHold (strict object) and posts nothing", async () => {
        const lot = await seedDirectLotInQc();
        const before = await lotState(lot.lot_slug);
        const token = await encryptAccess({
            sub: TEST_STAFF_ID, role: "staff", perms: [PERMISSIONS.qc.issueRead, PERMISSIONS.qc.issueWrite, ...LOCAL_PURCHASE_KEYS], is_system: false, email: "staff@test.local",
        });

        const res = await app.request("/api/app/qc/issue", {
            method: "POST", headers: { Authorization: `Bearer ${token}`, "content-type": "application/json" },
            body: JSON.stringify({ ...(await issueInput(lot, { type: "CONSUMPTION", qty: 1, version: before.version })), specialTestHold: true }),
        });

        expect(res.status).toBe(422);
        expect(await res.json()).toMatchObject({ code: "VALIDATION_ERROR" });
        expect(await lotState(lot.lot_slug)).toEqual(before);
        expect(await prisma.qCIssue.count({ where: { items: { some: { lot_id: lot.lot_id } } } })).toBe(0);
    });

    test("the Goods Issue service ignores a specialTestHold field: a HOLD issue of a DIRECT lot in Gudang QC is refused", async () => {
        const lot = await seedDirectLotInQc();
        const before = await lotState(lot.lot_slug);
        const input = { ...(await issueInput(lot, { type: "CONSUMPTION", qty: 1, version: before.version })), specialTestHold: true };

        await expect(issueService.create(input, SYSTEM_ACTOR)).rejects.toMatchObject({ statusCode: 400, code: "QC_ISSUE_CONDITION_INVALID" });
        expect(await lotState(lot.lot_slug)).toEqual(before);
    });
});

// T9 of docs/plans/2026-12-22-qc-full-inspection-main.md: units that nobody sorted never come back into the undecided quantity while a
// result of "Sortir 100%" is active (docs/modules/qc/full-inspection/README.md A5; plan N6).
describe("the Goods Issue of a lot with a result of Sortir 100% (full-inspection A5)", () => {
    let observer: Client;
    const spies = [spyOn(s3Lib, "putObject"), spyOn(s3Lib, "deleteObject")];
    beforeAll(async () => {
        observer = await connectTestClient();
    });
    beforeEach(() => {
        for (const spy of spies) spy.mockImplementation(async () => {});
    });
    // It runs before the cleanup of the file, so no QC row of these tests is left for it.
    afterEach(cleanupPlanIncoming);
    afterAll(async () => {
        for (const spy of spies) spy.mockRestore();
        await observer.end();
    });

    const reversalBody = (version: number) => ({ expected_version: version, idempotency_key: crypto.randomUUID(), reason: "Salah catat" });
    const LOT_SORTED = { statusCode: 409, code: "QC_LOT_SORTED" };
    const REVERSER = staffActor([PERMISSIONS.qc.issueReverse, ...LOCAL_PURCHASE_KEYS]);
    const versionOf = async (seeded: SeededPlanIncoming, lot = 0) => (await prisma.qCLot.findUniqueOrThrow({ where: { id: seeded.lot_ids[lot]! } })).version;
    /** One Goods Issue of `qty` from `condition` of each named lot. */
    const issueOf = async (seeded: SeededPlanIncoming, type: "CONSUMPTION" | "LOAN", qty: number, { lots = [0], condition = "HOLD" as "GOOD" | "HOLD" } = {}) => (await issueService.create({
        type, purpose: "SAMPLING", occurred_on: jakartaDate(), recipient_name: "Lab QC", idempotency_key: crypto.randomUUID(),
        ...(type === "CONSUMPTION" ? { reason: "Sampel uji" } : { custodian_location: "Lab R&D", due_date: jakartaDate(7) }),
        items: await Promise.all(lots.map(async (lot) => ({ lot_slug: seeded.lot_slugs[lot]!, expected_lot_version: await versionOf(seeded, lot), source_condition: condition, qty }))),
    }, SYSTEM_ACTOR)).issue;
    /** The return of `qty` on the lines of the named lots, with the present lot versions. */
    const returnOf = async (seeded: SeededPlanIncoming, issue: { slug: string; version: number }, qty: number, lots = [0]) => {
        const { items } = await issueService.detail(issue.slug, SYSTEM_ACTOR);
        return {
            expected_version: issue.version, idempotency_key: crypto.randomUUID(),
            event_items: await Promise.all(lots.map(async (lot) => ({
                issue_item_slug: items!.find((item) => item.lot.slug === seeded.lot_slugs[lot])!.slug, qty, expected_lot_version: await versionOf(seeded, lot),
            }))),
        };
    };
    const blockedOf = async (issue: { slug: string }) => (await issueService.detail(issue.slug, SYSTEM_ACTOR)).reversal_blocked;
    const olderLots = async (lots = 1) => {
        await seedDirectLot(observer);
        return seedOlderLots(...Array.from({ length: lots }, () => countedLot("1000")));
    };

    test("AC23: after a destructive test of 13 and the result, the reversal by a user with qc:issue:reverse is refused; after the correction of the result it posts", async () => {
        const seeded = await seedDirectSpecialLot(observer);
        await saveDestructiveSort(seeded);
        const issue = await prisma.qCIssue.findFirstOrThrow();
        expect(await blockedOf(issue)).toBeNull();
        await save(seeded, sortResult(984), STAFF);
        expect(await blockedOf(issue)).toBe("LOT_SORTED");
        const before = await savedStateOf(seeded);

        await expect(issueService.reverse(issue.slug, reversalBody(issue.version), REVERSER)).rejects.toMatchObject(LOT_SORTED);
        expect(await savedStateOf(seeded)).toEqual(before);

        await correctNewest(seeded);
        expect(await blockedOf(issue)).toBeNull();
        const { issue: reversed } = await issueService.reverse(issue.slug, reversalBody(issue.version), REVERSER);
        expect(reversed).toMatchObject({ status: "REVERSED", reversal_blocked: null });
        expect(await lotState(seeded.lot_slugs[0]!)).toMatchObject({ hold: 1000, issued: 0 });
    });

    test("LOT_DECIDED goes first for a destructive Goods Issue after the final decision", async () => {
        const seeded = await seedDirectSpecialLot(observer);
        await saveDestructiveSort(seeded);
        await save(seeded, sortResult(984), STAFF);
        await finish(seeded, await finalRequestOf(seeded));
        const issue = await prisma.qCIssue.findFirstOrThrow();

        expect(await blockedOf(issue)).toBe("LOT_DECIDED");
        await expect(issueService.reverse(issue.slug, reversalBody(issue.version), REVERSER)).rejects.toMatchObject({ statusCode: 409, code: "QC_SPECIAL_SAMPLE_LOT_DECIDED" });
    });

    test("AB8: an ordinary Goods Issue from HOLD cannot be reversed after the result, also after the final decision; without the result it can", async () => {
        const seeded = await olderLots();
        const [kept, back] = [await issueOf(seeded, "CONSUMPTION", 5), await issueOf(seeded, "CONSUMPTION", 5)];
        await save(seeded, SORT, STAFF);
        // The HOLD alone blocks nothing.
        expect(await blockedOf(back)).toBeNull();
        await issueService.reverse(back.slug, reversalBody(back.version), SYSTEM_ACTOR);
        await save(seeded, sortResult(986), STAFF);

        const refused = async () => {
            const before = await savedStateOf(seeded);
            expect(await blockedOf(kept)).toBe("LOT_SORTED");
            await expect(issueService.reverse(kept.slug, reversalBody(kept.version), SYSTEM_ACTOR)).rejects.toMatchObject(LOT_SORTED);
            expect(await savedStateOf(seeded)).toEqual(before);
        };
        await refused();
        await finish(seeded, await finalRequestOf(seeded));
        await refused();
        // A reversed Goods Issue has nothing to block.
        expect(await blockedOf(back)).toBeNull();
    });

    test("AB8: a loan of an older lot cannot return or be reversed after the result; it can settle, and it returns after the correction", async () => {
        const seeded = await olderLots();
        const loan = await issueOf(seeded, "LOAN", 10);
        await save(seeded, SORT, STAFF);
        const stale = await returnOf(seeded, loan, 4);
        await save(seeded, sortResult(981), STAFF);
        const before = await savedStateOf(seeded);

        await expect(issueService.recordReturns(loan.slug, await returnOf(seeded, loan, 4), SYSTEM_ACTOR)).rejects.toMatchObject(LOT_SORTED);
        // The version of the lot goes first.
        await expect(issueService.recordReturns(loan.slug, stale, SYSTEM_ACTOR)).rejects.toMatchObject({ statusCode: 409, code: "STALE_VERSION" });
        await expect(issueService.reverse(loan.slug, reversalBody(loan.version), SYSTEM_ACTOR)).rejects.toMatchObject(LOT_SORTED);
        expect(await blockedOf(loan)).toBe("LOT_SORTED");
        expect(await savedStateOf(seeded)).toEqual(before);

        // A settlement and its reversal put nothing into the undecided quantity.
        const settled = (await issueService.recordSettlements(loan.slug, { ...await returnOf(seeded, loan, 6), reason: "Habis" }, SYSTEM_ACTOR)).issue;
        const reopened = (await issueService.reverseSettlement(loan.slug, settled.items![0]!.settlements[0]!.slug, reversalBody(settled.version), SYSTEM_ACTOR)).issue;
        await correctNewest(seeded);
        await issueService.recordReturns(loan.slug, await returnOf(seeded, reopened, 4), SYSTEM_ACTOR);
        expect(await lotState(seeded.lot_slugs[0]!)).toMatchObject({ hold: 994, loan: 6 });
    });

    test("the detail and the reversal give the same answer for a loan that has a return", async () => {
        const seeded = await olderLots();
        const loan = await issueOf(seeded, "LOAN", 10);
        const { issue } = await issueService.recordReturns(loan.slug, await returnOf(seeded, loan, 4), SYSTEM_ACTOR);
        await save(seeded, SORT, STAFF);
        await save(seeded, sortResult(985), STAFF);

        expect(await blockedOf(issue)).toBe("LOT_SORTED");
        await expect(issueService.reverse(issue.slug, reversalBody(issue.version), SYSTEM_ACTOR)).rejects.toMatchObject(LOT_SORTED);
    });

    test("only the lots of the lines that move count: the line of another lot returns, and both lines together are refused", async () => {
        const seeded = await olderLots(2);
        const loan = await issueOf(seeded, "LOAN", 10, { lots: [0, 1] });
        await save(seeded, SORT, STAFF);
        await save(seeded, sortResult(981), STAFF);
        const before = await savedStateOf(seeded);
        await expect(issueService.recordReturns(loan.slug, await returnOf(seeded, loan, 4, [1, 0]), SYSTEM_ACTOR)).rejects.toMatchObject(LOT_SORTED);
        await expect(issueService.reverse(loan.slug, reversalBody(loan.version), SYSTEM_ACTOR)).rejects.toMatchObject(LOT_SORTED);
        expect(await savedStateOf(seeded)).toEqual(before);

        await issueService.recordReturns(loan.slug, await returnOf(seeded, loan, 4, [1]), SYSTEM_ACTOR);
        expect(await lotState(seeded.lot_slugs[1]!)).toMatchObject({ hold: 994, loan: 6 });
    });

    test("units that come back as GOOD stay allowed: a loan of a DIRECT lot and the reversal of a GOOD Goods Issue", async () => {
        const seeded = await seedDirectLot(observer);
        await prisma.qCLot.update({ where: { id: seeded.lot_ids[0]! }, data: { destination_warehouse_id: null } });
        await save(seeded, SORT, STAFF);
        await save(seeded, sortResult(991), STAFF);
        await finish(seeded, await finalRequestOf(seeded));
        const good = { condition: "GOOD" as const };
        const [consumed, loan] = [await issueOf(seeded, "CONSUMPTION", 5, good), await issueOf(seeded, "LOAN", 10, good)];
        expect([await blockedOf(consumed), await blockedOf(loan)]).toEqual([null, null]);

        await issueService.reverse(consumed.slug, reversalBody(consumed.version), SYSTEM_ACTOR);
        await issueService.recordReturns(loan.slug, await returnOf(seeded, loan, 10), SYSTEM_ACTOR);
        expect(await lotState(seeded.lot_slugs[0]!)).toMatchObject({ good: 991, hold: 0, loan: 0, issued: 0 });
    });

    test("D09: the detail of one line and of three lines, with and without a result, sends the same number of statements", async () => {
        const seeded = await olderLots(3);
        const [one, three] = [await issueOf(seeded, "CONSUMPTION", 5), await issueOf(seeded, "CONSUMPTION", 5, { lots: [0, 1, 2] })];
        const statements = (issue: { slug: string }) => statementsOf(() => issueService.detail(issue.slug, SYSTEM_ACTOR));
        const count = await statements(one);
        expect(await statements(three)).toBe(count);
        for (const lot of [0, 1, 2]) {
            await save(seeded, SORT, STAFF, lot);
            await save(seeded, sortResult(lot === 0 ? 981 : 986), STAFF, lot);
        }
        expect([await blockedOf(one), await blockedOf(three)]).toEqual(["LOT_SORTED", "LOT_SORTED"]);
        expect([await statements(one), await statements(three)]).toEqual([count, count]);
    });

    test("D09: the detail of a destructive Goods Issue has a fixed number of statements before and after the result", async () => {
        const seeded = await seedDirectSpecialLot(observer);
        await saveDestructiveSort(seeded);
        const issue = await prisma.qCIssue.findFirstOrThrow();
        const statements = () => statementsOf(() => issueService.detail(issue.slug, SYSTEM_ACTOR));
        const before = await statements();
        await save(seeded, sortResult(984), STAFF);
        expect(await statements()).toBe(before);
    });
});

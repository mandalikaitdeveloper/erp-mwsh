import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import { loadSupplierCoverage } from "../../../modules/application/purchase/internal/purchase.coverage.shared.js";
import * as incomingService from "../../../modules/application/qc/incoming/incoming.service.js";
import * as issueService from "../../../modules/application/qc/issue/issue.service.js";
import { QueryQCIssueSchema } from "../../../modules/application/qc/issue/issue.schema.js";
import * as warehouseService from "../../../modules/application/warehouse/warehouse.service.js";
import { balanceOf, cleanupQcIncoming, jakartaDate, jakartaPeriod, LOCAL_PURCHASE_KEYS, staffActor, SYSTEM_ACTOR } from "../incoming/incoming.fixture.js";
import { lotState, seedCountedLot, type CountedLot } from "../qc-flow.fixture.js";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";

beforeEach(cleanupQcIncoming);
afterEach(cleanupQcIncoming);

const issueInput = (lot: CountedLot, input: { type: "CONSUMPTION" | "LOAN"; qty: number; condition?: "GOOD" | "HOLD" | "REJECT"; version?: number; key?: string }) => ({
    type: input.type,
    purpose: "SAMPLING" as const,
    occurred_on: jakartaDate(),
    recipient_name: "Lab QC",
    ...(input.type === "CONSUMPTION" ? { reason: "Sampel uji" } : { custodian_location: "Lab R&D", due_date: jakartaDate(7) }),
    idempotency_key: input.key ?? crypto.randomUUID(),
    items: [{ lot_slug: lot.lotSlug, expected_lot_version: input.version ?? 2, source_condition: input.condition ?? "HOLD", qty: input.qty }],
});

const holdOf = (lot: CountedLot) => balanceOf(lot.ctx.po.rm_ids[0]!, lot.ctx.qcWarehouse.id, "HOLD", jakartaPeriod());

describe("Goods Issue CONSUMPTION (QC-10)", () => {
    test("sampling 2 of a PO that received 100 lowers QC stock and keeps the PO RECEIVED", async () => {
        const lot = await seedCountedLot({ qty: 100 });
        const { issue, replayed } = await issueService.create(issueInput(lot, { type: "CONSUMPTION", qty: 2 }), SYSTEM_ACTOR);
        expect(replayed).toBe(false);
        expect(issue).toMatchObject({ type: "CONSUMPTION", purpose: "SAMPLING", status: "POSTED", version: 1, reason: "Sampel uji" });
        expect(issue.issue_number).toMatch(/^QCG-\d{6}-\d{5}$/);
        expect(issue.items?.[0]).toMatchObject({ source_condition: "HOLD", issued_qty: 2, outstanding_qty: 0 });
        expect(issue.items?.[0]?.lot).toMatchObject({ slug: lot.lotSlug, po_slug: lot.ctx.po.po_slug, incoming_slug: lot.incoming.slug });
        expect(await lotState(lot.lotSlug)).toMatchObject({ hold: 98, issued: 2, accepted: 100, version: 3 });
        expect(await holdOf(lot)).toBe(98);
        const [coverage] = await loadSupplierCoverage(prisma, [lot.ctx.po.po_id]);
        expect(coverage?.supplier_received_qty.toNumber()).toBe(100);
        expect(coverage?.open_qty.toNumber()).toBe(0);
        const po = await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: lot.ctx.po.po_id } });
        expect(po.status).toBe("RECEIVED");
        expect(issue.timeline?.map((event) => event.event_type)).toEqual(["ISSUE_POSTED"]);
    });

    test("an issue cannot exceed the free balance or use a lot that is not counted yet", async () => {
        const lot = await seedCountedLot({ qty: 10 });
        await expect(issueService.create(issueInput(lot, { type: "CONSUMPTION", qty: 11 }), SYSTEM_ACTOR)).rejects.toMatchObject({ code: "STOCK_INSUFFICIENT", statusCode: 400 });
        await expect(issueService.create(issueInput(lot, { type: "CONSUMPTION", qty: 1, version: 1 }), SYSTEM_ACTOR)).rejects.toMatchObject({ code: "STALE_VERSION", statusCode: 409 });
        // Reverse the count: the lot is in quantity check again (spec A3: issue after the count).
        const countSlug = lot.incoming.items![0]!.lots[0]!.counts[0]!.slug;
        await incomingService.correct(lot.incoming.slug, {
            expected_version: lot.incoming.version, expected_po_version: lot.incoming.po.version, idempotency_key: crypto.randomUUID(),
            correction_kind: "COUNT", source_event_slug: countSlug, reason: "Hitung ulang",
        }, SYSTEM_ACTOR);
        await expect(issueService.create(issueInput(lot, { type: "CONSUMPTION", qty: 1, version: 3 }), SYSTEM_ACTOR)).rejects.toMatchObject({ code: "QC_STATE_INVALID" });
    });

    test("GOOD reserved by a handover is not free for an issue (QC-14)", async () => {
        const lot = await seedCountedLot({ qty: 10, good: 10 });
        // An active handover reserves 8 GOOD (written directly: the handover service is Q09).
        await prisma.qCLot.update({ where: { id: lot.lotId }, data: { allocated_good_qty: 8 } });
        await expect(issueService.create(issueInput(lot, { type: "CONSUMPTION", qty: 3, condition: "GOOD", version: 3 }), SYSTEM_ACTOR))
            .rejects.toMatchObject({ code: "STOCK_INSUFFICIENT" });
        const { issue } = await issueService.create(issueInput(lot, { type: "CONSUMPTION", qty: 2, condition: "GOOD", version: 3 }), SYSTEM_ACTOR);
        expect(issue.items?.[0]).toMatchObject({ source_condition: "GOOD", issued_qty: 2 });
        expect(await lotState(lot.lotSlug)).toMatchObject({ good: 8, allocated: 8, issued: 2 });
    });

    // Review r1 F1 (user decision 19 October 2026): REJECT stock stays in QC custody, also for a caller that skips the route schema.
    test("an issue from REJECT stock is refused and changes nothing", async () => {
        const lot = await seedCountedLot({ qty: 10, reject: 5 });
        const before = await lotState(lot.lotSlug);
        await expect(issueService.create(issueInput(lot, { type: "CONSUMPTION", qty: 1, condition: "REJECT", version: before.version }), SYSTEM_ACTOR))
            .rejects.toMatchObject({ code: "QC_ISSUE_CONDITION_INVALID", statusCode: 400 });
        expect(await lotState(lot.lotSlug)).toEqual(before);
        expect(await prisma.qCIssue.count({ where: { items: { some: { lot_id: lot.lotId } } } })).toBe(0);
    });

    test("two concurrent issues never spend the same lot quantity (QC-14, QC-22)", async () => {
        const lot = await seedCountedLot({ qty: 10 });
        const results = await Promise.allSettled([
            issueService.create(issueInput(lot, { type: "CONSUMPTION", qty: 7 }), SYSTEM_ACTOR),
            issueService.create(issueInput(lot, { type: "CONSUMPTION", qty: 7 }), SYSTEM_ACTOR),
        ]);
        expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
        const rejected = results.find((result) => result.status === "rejected") as PromiseRejectedResult;
        // The loser waits for the lot lock, then sees the new lot version (or the spent balance).
        expect(["STALE_VERSION", "STOCK_INSUFFICIENT"]).toContain((rejected.reason as { code: string }).code);
        expect(await lotState(lot.lotSlug)).toMatchObject({ hold: 3, issued: 7 });
        expect(await holdOf(lot)).toBe(3);
    });
});

describe("Goods Issue LOAN, returns, and settlements (QC-11, QC-12, QC-13)", () => {
    test("a loan keeps outstanding; partial return goes to HOLD; settlement does not debit QC twice", async () => {
        const lot = await seedCountedLot({ qty: 100, good: 90 });
        const { issue } = await issueService.create(issueInput(lot, { type: "LOAN", qty: 10, condition: "GOOD", version: 3 }), SYSTEM_ACTOR);
        expect(issue).toMatchObject({ type: "LOAN", status: "POSTED", custodian_location: "Lab R&D", due_date: jakartaDate(7) });
        expect(issue.summary).toMatchObject({ issued_qty: 10, outstanding_qty: 10 });
        expect(await lotState(lot.lotSlug)).toMatchObject({ good: 80, loan: 10, hold: 10 });
        const itemSlug = issue.items![0]!.slug;

        const returned = (await issueService.recordReturns(issue.slug, {
            expected_version: 1, idempotency_key: crypto.randomUUID(),
            event_items: [{ issue_item_slug: itemSlug, qty: 4, expected_lot_version: 4 }],
        }, SYSTEM_ACTOR)).issue;
        expect(returned.status).toBe("PARTIALLY_RETURNED");
        expect(returned.items?.[0]).toMatchObject({ returned_qty: 4, outstanding_qty: 6 });
        // A return goes to HOLD, never back to GOOD (spec A6).
        expect(await lotState(lot.lotSlug)).toMatchObject({ good: 80, hold: 14, loan: 6 });
        expect(await holdOf(lot)).toBe(14);

        await expect(issueService.recordSettlements(issue.slug, {
            expected_version: returned.version, idempotency_key: crypto.randomUUID(), reason: "Habis dipakai",
            event_items: [{ issue_item_slug: itemSlug, qty: 7, expected_lot_version: 5 }],
        }, SYSTEM_ACTOR)).rejects.toMatchObject({ code: "QC_QUANTITY_MISMATCH" });
        const settled = (await issueService.recordSettlements(issue.slug, {
            expected_version: returned.version, idempotency_key: crypto.randomUUID(), reason: "Habis dipakai",
            event_items: [{ issue_item_slug: itemSlug, qty: 6, expected_lot_version: 5 }],
        }, SYSTEM_ACTOR)).issue;
        expect(settled.status).toBe("SETTLED");
        expect(settled.items?.[0]).toMatchObject({ issued_qty: 10, returned_qty: 4, settled_qty: 6, outstanding_qty: 0 });
        expect(settled.items?.[0]?.settlements[0]).toMatchObject({ qty: 6, reason: "Habis dipakai", reversed: false });
        // Settlement moves the loan to permanent issue; the QC balance does not change a second time.
        expect(await lotState(lot.lotSlug)).toMatchObject({ good: 80, hold: 14, loan: 0, issued: 6 });
        expect(await holdOf(lot)).toBe(14);
        expect(await balanceOf(lot.ctx.po.rm_ids[0]!, lot.ctx.qcWarehouse.id, "GOOD", jakartaPeriod())).toBe(80);
        await expect(issueService.recordReturns(issue.slug, {
            expected_version: settled.version, idempotency_key: crypto.randomUUID(),
            event_items: [{ issue_item_slug: itemSlug, qty: 1, expected_lot_version: 6 }],
        }, SYSTEM_ACTOR)).rejects.toMatchObject({ code: "QC_STATE_INVALID" });
    });

    test("full return makes the loan RETURNED; returns and settlements apply to LOAN only", async () => {
        const lot = await seedCountedLot({ qty: 20 });
        const consumption = (await issueService.create(issueInput(lot, { type: "CONSUMPTION", qty: 1 }), SYSTEM_ACTOR)).issue;
        await expect(issueService.recordReturns(consumption.slug, {
            expected_version: 1, idempotency_key: crypto.randomUUID(),
            event_items: [{ issue_item_slug: consumption.items![0]!.slug, qty: 1, expected_lot_version: 3 }],
        }, SYSTEM_ACTOR)).rejects.toMatchObject({ code: "QC_STATE_INVALID" });
        const loan = (await issueService.create(issueInput(lot, { type: "LOAN", qty: 5, version: 3 }), SYSTEM_ACTOR)).issue;
        const returned = (await issueService.recordReturns(loan.slug, {
            expected_version: 1, idempotency_key: crypto.randomUUID(),
            event_items: [{ issue_item_slug: loan.items![0]!.slug, qty: 5, expected_lot_version: 4 }],
        }, SYSTEM_ACTOR)).issue;
        expect(returned.status).toBe("RETURNED");
        expect(returned.summary.outstanding_qty).toBe(0);
    });

    test("an outstanding loan keeps the Incoming in QUALITY_CHECK until it is returned or settled", async () => {
        const lot = await seedCountedLot({ qty: 10 });
        const loan = (await issueService.create(issueInput(lot, { type: "LOAN", qty: 2 }), SYSTEM_ACTOR)).issue;
        const detail = await incomingService.detail(lot.incoming.slug, SYSTEM_ACTOR);
        const counted = detail.items![0]!.lots[0]!;
        const decided = (await incomingService.recordDecisions(lot.incoming.slug, {
            expected_version: detail.version, idempotency_key: crypto.randomUUID(),
            decision_items: [{ lot_slug: counted.slug, expected_lot_version: counted.version, good_qty: 8, reject_qty: 0 }],
        }, SYSTEM_ACTOR)).incoming;
        expect(decided.status).toBe("QUALITY_CHECK");
        await issueService.recordSettlements(loan.slug, {
            expected_version: 1, idempotency_key: crypto.randomUUID(), reason: "Tidak kembali",
            event_items: [{ issue_item_slug: loan.items![0]!.slug, qty: 2, expected_lot_version: decided.items![0]!.lots[0]!.version }],
        }, SYSTEM_ACTOR);
        expect((await incomingService.detail(lot.incoming.slug, SYSTEM_ACTOR)).status).toBe("INSPECTION_COMPLETED");
    });
});

describe("Goods Issue reversals (Q07 Langkah 3)", () => {
    test("an issue with an active return cannot be reversed; after the return reversal it can", async () => {
        const lot = await seedCountedLot({ qty: 10 });
        const loan = (await issueService.create(issueInput(lot, { type: "LOAN", qty: 6 }), SYSTEM_ACTOR)).issue;
        const returned = (await issueService.recordReturns(loan.slug, {
            expected_version: 1, idempotency_key: crypto.randomUUID(),
            event_items: [{ issue_item_slug: loan.items![0]!.slug, qty: 2, expected_lot_version: 3 }],
        }, SYSTEM_ACTOR)).issue;
        await expect(issueService.reverse(loan.slug, { expected_version: returned.version, idempotency_key: crypto.randomUUID(), reason: "Salah catat" }, SYSTEM_ACTOR))
            .rejects.toMatchObject({ code: "QC_DOWNSTREAM_EXISTS" });
        const returnSlug = returned.items![0]!.returns[0]!.slug;
        const reopened = (await issueService.reverseReturn(loan.slug, returnSlug, { expected_version: returned.version, idempotency_key: crypto.randomUUID(), reason: "Salah catat" }, SYSTEM_ACTOR)).issue;
        expect(reopened.status).toBe("POSTED");
        expect(reopened.items?.[0]?.returns[0]?.reversed).toBe(true);
        expect(await lotState(lot.lotSlug)).toMatchObject({ hold: 4, loan: 6 });
        const reversed = (await issueService.reverse(loan.slug, { expected_version: reopened.version, idempotency_key: crypto.randomUUID(), reason: "Salah catat" }, SYSTEM_ACTOR)).issue;
        expect(reversed).toMatchObject({ status: "REVERSED", reverse_reason: "Salah catat" });
        expect(reversed.corrections?.map((correction) => correction.kind)).toEqual(["RETURN", "ISSUE"]);
        expect(await lotState(lot.lotSlug)).toMatchObject({ hold: 10, loan: 0, issued: 0 });
        expect(await holdOf(lot)).toBe(10);
        await expect(issueService.reverse(loan.slug, { expected_version: reversed.version, idempotency_key: crypto.randomUUID(), reason: "Lagi" }, SYSTEM_ACTOR))
            .rejects.toMatchObject({ code: "QC_STATE_INVALID" });
    });

    test("(code-be r1 F2) a reversed LOAN shows outstanding 0 on the reverse, detail, and list responses; history stays", async () => {
        const lot = await seedCountedLot({ qty: 10 });
        const loan = (await issueService.create(issueInput(lot, { type: "LOAN", qty: 6 }), SYSTEM_ACTOR)).issue;
        expect(loan.summary.outstanding_qty).toBe(6);
        const reversed = (await issueService.reverse(loan.slug, { expected_version: loan.version, idempotency_key: crypto.randomUUID(), reason: "Salah catat" }, SYSTEM_ACTOR)).issue;
        expect(await lotState(lot.lotSlug)).toMatchObject({ loan: 0 });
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
        const loan = (await issueService.create(issueInput(lot, { type: "LOAN", qty: 10 }), SYSTEM_ACTOR)).issue;
        const returned = (await issueService.recordReturns(loan.slug, {
            expected_version: 1, idempotency_key: crypto.randomUUID(),
            event_items: [{ issue_item_slug: loan.items![0]!.slug, qty: 5, expected_lot_version: 3 }],
        }, SYSTEM_ACTOR)).issue;
        // The returned HOLD is decided GOOD, so it is not free any more.
        const detail = await incomingService.detail(lot.incoming.slug, SYSTEM_ACTOR);
        const counted = detail.items![0]!.lots[0]!;
        await incomingService.recordDecisions(lot.incoming.slug, {
            expected_version: detail.version, idempotency_key: crypto.randomUUID(),
            decision_items: [{ lot_slug: counted.slug, expected_lot_version: counted.version, good_qty: 5, reject_qty: 0 }],
        }, SYSTEM_ACTOR);
        await expect(issueService.reverseReturn(loan.slug, returned.items![0]!.returns[0]!.slug, { expected_version: returned.version, idempotency_key: crypto.randomUUID(), reason: "Salah" }, SYSTEM_ACTOR))
            .rejects.toMatchObject({ code: "STOCK_INSUFFICIENT" });

        const settled = (await issueService.recordSettlements(loan.slug, {
            expected_version: returned.version, idempotency_key: crypto.randomUUID(), reason: "Hilang",
            event_items: [{ issue_item_slug: loan.items![0]!.slug, qty: 5, expected_lot_version: (await lotState(lot.lotSlug)).version }],
        }, SYSTEM_ACTOR)).issue;
        const holdBefore = await holdOf(lot);
        const reopened = (await issueService.reverseSettlement(loan.slug, settled.items![0]!.settlements[0]!.slug, {
            expected_version: settled.version, idempotency_key: crypto.randomUUID(), reason: "Ternyata ada",
        }, SYSTEM_ACTOR)).issue;
        expect(reopened.status).toBe("PARTIALLY_RETURNED");
        expect(reopened.items?.[0]).toMatchObject({ settled_qty: 0, outstanding_qty: 5 });
        expect(await lotState(lot.lotSlug)).toMatchObject({ loan: 5, issued: 0 });
        expect(await holdOf(lot)).toBe(holdBefore);
    });

    test("(Q12R CR-4) a reversal into an archived QC warehouse is refused with 409 and changes nothing", async () => {
        const lot = await seedCountedLot({ qty: 10 });
        const consumed = (await issueService.create(issueInput(lot, { type: "CONSUMPTION", qty: 10 }), SYSTEM_ACTOR)).issue;
        // The archive guard allows it: the lot has no balance and no open loan.
        await warehouseService.softDelete(lot.ctx.qcWarehouse.slug, "admin@test.local", { all: true });
        const before = { lot: await lotState(lot.lotSlug), hold: await holdOf(lot), status: (await issueService.detail(consumed.slug, SYSTEM_ACTOR)).status };
        await expect(issueService.reverse(consumed.slug, { expected_version: consumed.version, idempotency_key: crypto.randomUUID(), reason: "Salah catat" }, SYSTEM_ACTOR))
            .rejects.toMatchObject({ code: "WAREHOUSE_ARCHIVED", statusCode: 409 });
        expect({ lot: await lotState(lot.lotSlug), hold: await holdOf(lot), status: (await issueService.detail(consumed.slug, SYSTEM_ACTOR)).status }).toEqual(before);
        expect(before.status).toBe("POSTED");
    });
});

describe("Goods Issue with two conditions of one lot (Q12R code review)", () => {
    const ledger = (lot: CountedLot, condition: "GOOD" | "HOLD") => balanceOf(lot.ctx.po.rm_ids[0]!, lot.ctx.qcWarehouse.id, condition, jakartaPeriod());
    const twoConditions = async (lot: CountedLot, type: "CONSUMPTION" | "LOAN", good: number, hold: number) => {
        const version = (await lotState(lot.lotSlug)).version;
        const input = issueInput(lot, { type, qty: good, condition: "GOOD", version });
        return { ...input, items: [...input.items, { lot_slug: lot.lotSlug, expected_lot_version: version, source_condition: "HOLD" as const, qty: hold }] };
    };

    test("a loan, its returns, and a consumption reversal keep the lot balances equal to the ledger", async () => {
        const lot = await seedCountedLot({ qty: 10, good: 4 });
        const loan = (await issueService.create(await twoConditions(lot, "LOAN", 2, 3), SYSTEM_ACTOR)).issue;
        expect(await lotState(lot.lotSlug)).toMatchObject({ good: 2, hold: 3, loan: 5 });
        expect([await ledger(lot, "GOOD"), await ledger(lot, "HOLD")]).toEqual([2, 3]);

        const version = (await lotState(lot.lotSlug)).version;
        await issueService.recordReturns(loan.slug, {
            expected_version: loan.version, idempotency_key: crypto.randomUUID(),
            event_items: loan.items!.map((item) => ({ issue_item_slug: item.slug, qty: item.issued_qty, expected_lot_version: version })),
        }, SYSTEM_ACTOR);
        // Returns go to HOLD (spec A6).
        expect(await lotState(lot.lotSlug)).toMatchObject({ good: 2, hold: 8, loan: 0 });
        expect([await ledger(lot, "GOOD"), await ledger(lot, "HOLD")]).toEqual([2, 8]);

        const consumption = (await issueService.create(await twoConditions(lot, "CONSUMPTION", 1, 2), SYSTEM_ACTOR)).issue;
        expect(await lotState(lot.lotSlug)).toMatchObject({ good: 1, hold: 6, issued: 3 });
        await issueService.reverse(consumption.slug, { expected_version: consumption.version, idempotency_key: crypto.randomUUID(), reason: "Salah catat" }, SYSTEM_ACTOR);
        expect(await lotState(lot.lotSlug)).toMatchObject({ good: 2, hold: 8, issued: 0 });
        expect([await ledger(lot, "GOOD"), await ledger(lot, "HOLD")]).toEqual([2, 8]);
    });
});

describe("Goods Issue idempotency and access", () => {
    test("a retry after the actor lost the category key is refused, not replayed (SEC-QC-02)", async () => {
        const lot = await seedCountedLot({ qty: 10 });
        const keys = [PERMISSIONS.qc.issueRead, PERMISSIONS.qc.issueWrite];
        const input = issueInput(lot, { type: "CONSUMPTION", qty: 1 });
        const first = await issueService.create(input, staffActor([...keys, ...LOCAL_PURCHASE_KEYS]));
        await expect(issueService.create(input, staffActor(keys))).rejects.toMatchObject({ statusCode: 403 });
        const retry = await issueService.create(input, staffActor([...keys, ...LOCAL_PURCHASE_KEYS]));
        expect(retry).toMatchObject({ replayed: true, issue: { slug: first.issue.slug } });
    });

    test("a retry after a reversal returns the first result, not the current aggregate (F4)", async () => {
        const lot = await seedCountedLot({ qty: 10 });
        const input = issueInput(lot, { type: "CONSUMPTION", qty: 1 });
        const first = await issueService.create(input, SYSTEM_ACTOR);
        await issueService.reverse(first.issue.slug, { expected_version: first.issue.version, idempotency_key: crypto.randomUUID(), reason: "Salah catat" }, SYSTEM_ACTOR);
        const retry = await issueService.create(input, SYSTEM_ACTOR);
        expect(retry.replayed).toBe(true);
        expect(retry.issue).toEqual(first.issue);
        expect(retry.issue.status).toBe("POSTED");
    });

    test("an identical retry replays; key reuse is a conflict; the PO category read key is required", async () => {
        const lot = await seedCountedLot({ qty: 10, category: "IMPORT" });
        const input = issueInput(lot, { type: "CONSUMPTION", qty: 1 });
        const first = await issueService.create(input, SYSTEM_ACTOR);
        const retry = await issueService.create(input, SYSTEM_ACTOR);
        expect(retry.replayed).toBe(true);
        expect(retry.issue.slug).toBe(first.issue.slug);
        expect(await prisma.qCIssue.count()).toBe(1);
        await expect(issueService.create({ ...input, recipient_name: "Orang lain" }, SYSTEM_ACTOR)).rejects.toMatchObject({ code: "IDEMPOTENCY_CONFLICT" });

        const localUser = staffActor([PERMISSIONS.qc.issueRead, PERMISSIONS.qc.issueWrite, ...LOCAL_PURCHASE_KEYS]);
        await expect(issueService.create(issueInput(lot, { type: "CONSUMPTION", qty: 1, version: 3 }), localUser)).rejects.toMatchObject({ statusCode: 403 });
        await expect(issueService.detail(first.issue.slug, localUser)).rejects.toMatchObject({ statusCode: 403 });
        const list = await issueService.list({ page: 1, take: 25, sortBy: "created_at", sortOrder: "desc" }, localUser);
        expect(list.items).toHaveLength(0);
        const importUser = staffActor([PERMISSIONS.qc.issueRead, "purchase:po:import:read"]);
        const visible = await issueService.list({ page: 1, take: 25, sortBy: "created_at", sortOrder: "desc", lot_slug: lot.lotSlug }, importUser);
        expect(visible.items.map((item) => item.slug)).toEqual([first.issue.slug]);
        expect(visible.items[0]?.items).toBeUndefined();
    });
});

describe("Goods Issue list rows (ADR 0026 §3: the list read stays equal to the detail read)", () => {
    test("every list aggregate matches the exact quantities and the detail summary, across status and type cases", async () => {
        const lot = await seedCountedLot({ qty: 100, good: 40 });
        const version = async () => (await lotState(lot.lotSlug)).version;
        const lotItem = async (condition: "GOOD" | "HOLD", qty: number) => ({ lot_slug: lot.lotSlug, expected_lot_version: await version(), source_condition: condition, qty });
        const base = (type: "CONSUMPTION" | "LOAN") => ({
            type, purpose: "SAMPLING" as const, occurred_on: jakartaDate(), recipient_name: "Lab QC", idempotency_key: crypto.randomUUID(),
            ...(type === "CONSUMPTION" ? { reason: "Sampel uji" } : { custodian_location: "Lab R&D", due_date: jakartaDate(7) }),
        });
        const eventItem = async (itemSlug: string, qty: number) => ({ issue_item_slug: itemSlug, qty, expected_lot_version: await version() });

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
        const reversedReturnB = (await issueService.reverseReturn(loanB.slug, returnedB.items![0]!.returns[0]!.slug, {
            expected_version: returnedB.version, idempotency_key: crypto.randomUUID(), reason: "Salah",
        }, SYSTEM_ACTOR)).issue;
        // C: a CONSUMPTION never has an outstanding quantity.
        const consumptionC = (await issueService.create({ ...base("CONSUMPTION"), items: [await lotItem("HOLD", 5)] }, SYSTEM_ACTOR)).issue;
        // D: a reversed LOAN keeps issued as history and shows outstanding 0.
        const loanD = (await issueService.create({ ...base("LOAN"), items: [await lotItem("HOLD", 2)] }, SYSTEM_ACTOR)).issue;
        const reversedD = (await issueService.reverse(loanD.slug, { expected_version: loanD.version, idempotency_key: crypto.randomUUID(), reason: "Salah catat" }, SYSTEM_ACTOR)).issue;

        expect(settledA.status).toBe("PARTIALLY_RETURNED");
        expect(reversedReturnB.status).toBe("POSTED");
        const expected = new Map([
            [createdA.slug, { issued_qty: 10, returned_qty: 0, settled_qty: 0, outstanding_qty: 10, item_count: 1 }],
            [loanA.slug, { issued_qty: 10, returned_qty: 4, settled_qty: 1, outstanding_qty: 5, item_count: 2 }],
            [loanB.slug, { issued_qty: 6, returned_qty: 0, settled_qty: 0, outstanding_qty: 6, item_count: 1 }],
            [consumptionC.slug, { issued_qty: 5, returned_qty: 0, settled_qty: 0, outstanding_qty: 0, item_count: 1 }],
            [reversedD.slug, { issued_qty: 2, returned_qty: 0, settled_qty: 0, outstanding_qty: 0, item_count: 1 }],
        ]);

        const list = await issueService.list(QueryQCIssueSchema.parse({ lot_slug: lot.lotSlug, take: 500 }), SYSTEM_ACTOR);
        expect(list.total).toBe(5);
        expect(list.take).toBe(500);
        expect(list.items.map((row) => row.slug).sort()).toEqual([...expected.keys()].sort());
        for (const row of list.items) {
            expect(row.summary).toEqual(expected.get(row.slug)!);
            // The list row is the detail without the detail-only fields.
            const { items, corrections, timeline, attachments, ...rest } = await issueService.detail(row.slug, SYSTEM_ACTOR);
            expect([items, corrections, timeline, attachments].every((part) => part !== undefined)).toBe(true);
            expect(row).toEqual(rest);
            expect(row).not.toHaveProperty("items");
        }
        expect(list.items.find((row) => row.slug === reversedD.slug)?.status).toBe("REVERSED");
    });
});

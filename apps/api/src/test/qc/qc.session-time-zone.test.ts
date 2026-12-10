import { afterAll, afterEach, beforeEach, describe, expect, spyOn, test } from "bun:test";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import { Prisma } from "@prisma/client";
import prisma from "../../config/prisma.js";
import * as s3Lib from "../../lib/s3.js";
import * as attachmentService from "../../modules/application/qc/attachment/attachment.service.js";
import * as handoverService from "../../modules/application/qc/handover/handover.service.js";
import * as incomingService from "../../modules/application/qc/incoming/incoming.service.js";
import * as issueService from "../../modules/application/qc/issue/issue.service.js";
import { TEST_STAFF_ID } from "../setup.js";
import { cleanupQcIncoming, createInput, jakartaDate, LOCAL_PURCHASE_KEYS, seedQcContext, staffActor, SYSTEM_ACTOR } from "./incoming/incoming.fixture.js";
import { seedCountedLot, type CountedLot } from "./qc-flow.fixture.js";
import { attachSjFile } from "./qc.fixture.js";

// UIT D1: every QC raw write must store UTC in the timestamp columns that Prisma reads as UTC, whatever the session time zone is.
// Each service transaction starts with SET LOCAL TIME ZONE 'Asia/Jakarta', so the result does not depend on the server default.
// PrismaClient 7 is a proxy: spyOn does not intercept $transaction, so the test replaces the property and restores it.
// The QC flows use only interactive transactions, so the batch form fails the test instead of running outside the time zone.
type TxOptions = { isolationLevel?: Prisma.TransactionIsolationLevel; maxWait?: number; timeout?: number };
const original = prisma.$transaction.bind(prisma);
function inJakarta<P extends Prisma.PrismaPromise<unknown>[]>(batch: [...P], options?: TxOptions): Promise<never>;
function inJakarta<R>(run: (tx: Prisma.TransactionClient) => Promise<R>, options?: TxOptions): Promise<R>;
function inJakarta<R>(run: Prisma.PrismaPromise<unknown>[] | ((tx: Prisma.TransactionClient) => Promise<R>), options?: TxOptions): Promise<R> {
    if (Array.isArray(run)) return Promise.reject(new Error("Batch $transaction is not expected in the QC time zone test"));
    return original(async (tx) => {
        await tx.$executeRaw`SET LOCAL TIME ZONE 'Asia/Jakarta'`;
        return run(tx);
    }, options);
}

const putSpy = spyOn(s3Lib, "putObject").mockImplementation(async () => {});
afterAll(() => putSpy.mockRestore());
beforeEach(async () => {
    await cleanupQcIncoming();
    prisma.$transaction = inJakarta;
});
afterEach(async () => {
    prisma.$transaction = original;
    await cleanupQcIncoming();
});

const KEYS = [
    PERMISSIONS.qc.handoverRead, PERMISSIONS.qc.handoverWrite, PERMISSIONS.qc.handoverSubmit, PERMISSIONS.qc.handoverApproveQc,
    PERMISSIONS.qc.handoverApproveRm, PERMISSIONS.qc.handoverReceive, PERMISSIONS.qc.handoverReverse, ...LOCAL_PURCHASE_KEYS,
];
const maker = staffActor(KEYS, "33333333-0000-0000-0000-000000000001", "maker@test.local");
const qcHead = staffActor(KEYS, "33333333-0000-0000-0000-000000000002", "qc-head@test.local");
const rmHead = staffActor(KEYS, "33333333-0000-0000-0000-000000000003", "rm-head@test.local");
const rmClerk = staffActor(KEYS, "33333333-0000-0000-0000-000000000004", "rm-clerk@test.local");

/** The value is the real UTC time of the write: a session-local value is 7 hours late in Asia/Jakarta. */
const expectUtcSince = (value: Date | null, startedAt: number) => {
    expect(value).not.toBeNull();
    expect(value!.getTime()).toBeGreaterThanOrEqual(startedAt - 5_000);
    expect(value!.getTime()).toBeLessThanOrEqual(Date.now() + 5_000);
};
const lotTimes = (slug: string) => prisma.qCLot.findUniqueOrThrow({ where: { slug }, select: { counted_at: true, updated_at: true } });

const handoverDraft = async (lot: CountedLot, qty: number) => (await handoverService.create({
    source_warehouse_slug: lot.ctx.qcWarehouse.slug, destination_warehouse_slug: lot.ctx.destination.slug, occurred_on: jakartaDate(),
    idempotency_key: crypto.randomUUID(), items: [{ lot_slug: lot.lotSlug, expected_lot_version: 3, qty }],
}, maker)).handover;
const receivedHandover = async (lot: CountedLot, qty: number) => {
    const draft = await handoverDraft(lot, qty);
    const pending = (await handoverService.submit(draft.slug, { expected_version: 1, idempotency_key: crypto.randomUUID() }, maker)).handover;
    const qc = (await handoverService.approveQc(draft.slug, { expected_version: pending.version, expected_revision: 1, idempotency_key: crypto.randomUUID() }, qcHead)).handover;
    const rm = (await handoverService.approveRm(draft.slug, { expected_version: qc.version, expected_revision: 1, idempotency_key: crypto.randomUUID() }, rmHead)).handover;
    return (await handoverService.receive(draft.slug, {
        expected_version: rm.version, expected_revision: rm.revision, idempotency_key: crypto.randomUUID(), surrendered_by_user_slug: TEST_STAFF_ID,
    }, rmClerk)).handover;
};
const loanIssue = async (lot: CountedLot) => (await issueService.create({
    type: "LOAN", purpose: "SAMPLING", occurred_on: jakartaDate(), recipient_name: "Lab QC", custodian_location: "Lab R&D", due_date: jakartaDate(7),
    idempotency_key: crypto.randomUUID(), items: [{ lot_slug: lot.lotSlug, expected_lot_version: 3, source_condition: "GOOD", qty: 4 }],
}, SYSTEM_ACTOR)).issue;
const issueItemTimes = (slug: string) => prisma.qCIssueItem.findUniqueOrThrow({ where: { slug }, select: { updated_at: true } });

describe("QC raw writes in a non-UTC session time zone (UIT D1)", () => {
    test("Incoming receive stores UTC in qc_incoming_items.updated_at", async () => {
        const ctx = await seedQcContext({ ordered: [10] });
        const { incoming } = await incomingService.create(createInput(ctx, { items: [{ po_item_slug: ctx.po.po_item_slugs[0]!, sj_qty: 10 }] }), SYSTEM_ACTOR);
        await attachSjFile(incoming.slug);
        const startedAt = Date.now();
        await incomingService.receive(incoming.slug, {
            expected_version: 1, expected_po_version: 1, idempotency_key: crypto.randomUUID(), received_on: jakartaDate(),
            items: [{ po_item_slug: ctx.po.po_item_slugs[0]!, received_qty: 10 }],
        }, SYSTEM_ACTOR);
        const item = await prisma.qCIncomingItem.findFirstOrThrow({ where: { incoming: { slug: incoming.slug } }, select: { updated_at: true } });
        expectUtcSince(item.updated_at, startedAt);
    });

    test("a count stores UTC in qc_lots.counted_at and qc_lots.updated_at", async () => {
        const startedAt = Date.now();
        const lot = await seedCountedLot({ qty: 10 });
        const times = await lotTimes(lot.lotSlug);
        expectUtcSince(times.counted_at, startedAt);
        expectUtcSince(times.updated_at, startedAt);
    });

    test("a decision stores UTC in qc_lots.updated_at", async () => {
        const lot = await seedCountedLot({ qty: 10 });
        const startedAt = Date.now();
        await incomingService.recordDecisions(lot.incoming.slug, {
            expected_version: lot.incoming.version, idempotency_key: crypto.randomUUID(),
            decision_items: [{ lot_slug: lot.lotSlug, expected_lot_version: 2, good_qty: 5, reject_qty: 0 }],
        }, SYSTEM_ACTOR);
        expectUtcSince((await lotTimes(lot.lotSlug)).updated_at, startedAt);
    });

    test("a Goods Issue stores UTC in qc_lots.updated_at", async () => {
        const lot = await seedCountedLot({ qty: 10, good: 10 });
        const startedAt = Date.now();
        await loanIssue(lot);
        expectUtcSince((await lotTimes(lot.lotSlug)).updated_at, startedAt);
    });

    test("a loan return and a loan settlement store UTC in qc_issue_items.updated_at", async () => {
        const lot = await seedCountedLot({ qty: 10, good: 10 });
        const issue = await loanIssue(lot);
        const itemSlug = issue.items![0]!.slug;
        const returnedAt = Date.now();
        const returned = (await issueService.recordReturns(issue.slug, {
            expected_version: 1, idempotency_key: crypto.randomUUID(), event_items: [{ issue_item_slug: itemSlug, qty: 1, expected_lot_version: 4 }],
        }, SYSTEM_ACTOR)).issue;
        expectUtcSince((await issueItemTimes(itemSlug)).updated_at, returnedAt);
        const settledAt = Date.now();
        await issueService.recordSettlements(issue.slug, {
            expected_version: returned.version, idempotency_key: crypto.randomUUID(), reason: "Habis dipakai",
            event_items: [{ issue_item_slug: itemSlug, qty: 3, expected_lot_version: 5 }],
        }, SYSTEM_ACTOR);
        expectUtcSince((await issueItemTimes(itemSlug)).updated_at, settledAt);
    });

    test("a handover draft stores UTC in qc_lots.updated_at when it allocates GOOD", async () => {
        const lot = await seedCountedLot({ qty: 10, good: 10 });
        const startedAt = Date.now();
        await handoverDraft(lot, 5);
        expectUtcSince((await lotTimes(lot.lotSlug)).updated_at, startedAt);
    });

    test("a handover receive and reverse store UTC in qc_lots.updated_at", async () => {
        const lot = await seedCountedLot({ qty: 10, good: 10 });
        const receivedAt = Date.now();
        const received = await receivedHandover(lot, 10);
        expectUtcSince((await lotTimes(lot.lotSlug)).updated_at, receivedAt);
        const reversedAt = Date.now();
        await handoverService.reverse(received.slug, {
            expected_version: received.version, idempotency_key: crypto.randomUUID(), reason: "Salah kirim", physical_return_confirmed: true,
        }, rmHead);
        expectUtcSince((await lotTimes(lot.lotSlug)).updated_at, reversedAt);
    });

    test("an attachment upload stores UTC in the owner updated_at", async () => {
        const lot = await seedCountedLot({ qty: 10 });
        const { version } = await prisma.qCIncoming.findUniqueOrThrow({ where: { slug: lot.incoming.slug }, select: { version: true } });
        const startedAt = Date.now();
        const pdf = new File([new Uint8Array(Buffer.from("%PDF-1.7\n1 0 obj\n<<>>\nendobj\n"))], "sj.pdf", { type: "application/pdf" });
        await attachmentService.upload("INCOMING", lot.incoming.slug, { document_type: "OTHER", title: "Foto SJ", expected_version: version, idempotency_key: crypto.randomUUID() }, pdf, SYSTEM_ACTOR);
        const owner = await prisma.qCIncoming.findUniqueOrThrow({ where: { slug: lot.incoming.slug }, select: { updated_at: true } });
        expectUtcSince(owner.updated_at, startedAt);
    });
});

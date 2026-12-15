import { afterAll, afterEach, beforeEach, describe, expect, spyOn, test } from "bun:test";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import { Prisma } from "@prisma/client";
import prisma from "../../config/prisma.js";
import * as s3Lib from "../../lib/s3.js";
import * as attachmentService from "../../modules/application/qc/attachment/attachment.service.js";
import * as incomingService from "../../modules/application/qc/incoming/incoming.service.js";
import * as issueService from "../../modules/application/qc/issue/issue.service.js";
import { jakartaDate, SYSTEM_ACTOR } from "./incoming/incoming.fixture.js";
import { cleanupDirectScenario } from "./incoming/incoming.direct.fixture.js";
import { countAllLots, receiveAtQc, seedCountedItemLot, seedItemQcContext, shipToQc, type CountedItemLot } from "./qc-item.fixture.js";

// UIT D1: every QC raw write must store UTC in the timestamp columns that Prisma reads as UTC, whatever the session time zone is.
// Each service transaction starts with SET LOCAL TIME ZONE 'Asia/Jakarta', so the result does not depend on the server default.
// PrismaClient 7 is a proxy: spyOn does not intercept $transaction, so the test replaces the property and restores it.
// The QC flows use only interactive transactions, so the batch form fails the test instead of running outside the time zone.
// S4-2b T15: the lots are item lots at the QC Warehouse Q. The fixtures (shipment save, set-up steps) run before `inJakartaZone()`;
// only the write under test runs inside the replaced `$transaction`. The assertions stay.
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
/** Switches every later service transaction of the test to the Asia/Jakarta session; `afterEach` restores it. */
const inJakartaZone = () => { prisma.$transaction = inJakarta; };
beforeEach(async () => {
    prisma.$transaction = original;
    await cleanupDirectScenario();
});
afterEach(async () => {
    prisma.$transaction = original;
    await cleanupDirectScenario();
});

/** The value is the real UTC time of the write: a session-local value is 7 hours late in Asia/Jakarta. */
const expectUtcSince = (value: Date | null, startedAt: number) => {
    expect(value).not.toBeNull();
    expect(value!.getTime()).toBeGreaterThanOrEqual(startedAt - 5_000);
    expect(value!.getTime()).toBeLessThanOrEqual(Date.now() + 5_000);
};
const lotTimes = (slug: string) => prisma.qCLot.findUniqueOrThrow({ where: { slug }, select: { counted_at: true, updated_at: true } });

const loanIssue = async (lot: CountedItemLot) => (await issueService.create({
    type: "LOAN", purpose: "SAMPLING", occurred_on: jakartaDate(), recipient_name: "Lab QC", custodian_location: "Lab R&D", due_date: jakartaDate(7),
    idempotency_key: crypto.randomUUID(), items: [{ lot_slug: lot.lotSlug, expected_lot_version: 3, source_condition: "GOOD", qty: 4 }],
}, SYSTEM_ACTOR)).issue;
const issueItemTimes = (slug: string) => prisma.qCIssueItem.findUniqueOrThrow({ where: { slug }, select: { updated_at: true } });

describe("QC raw writes in a non-UTC session time zone (UIT D1)", () => {
    test("Incoming receive stores UTC in qc_incoming_items.updated_at", async () => {
        const ctx = await seedItemQcContext({ ordered: [10] });
        const incoming = await shipToQc(ctx, 10);
        inJakartaZone();
        const startedAt = Date.now();
        await receiveAtQc(ctx, incoming.slug, [{ qty: 10 }]);
        const item = await prisma.qCIncomingItem.findFirstOrThrow({ where: { incoming: { slug: incoming.slug } }, select: { updated_at: true } });
        expectUtcSince(item.updated_at, startedAt);
    });

    test("a count stores UTC in qc_lots.counted_at and qc_lots.updated_at", async () => {
        const ctx = await seedItemQcContext({ ordered: [10] });
        const created = await shipToQc(ctx, 10);
        const received = await receiveAtQc(ctx, created.slug, [{ qty: 10 }]);
        inJakartaZone();
        const startedAt = Date.now();
        await countAllLots(created.slug);
        const times = await lotTimes(received.items![0]!.lots[0]!.slug);
        expectUtcSince(times.counted_at, startedAt);
        expectUtcSince(times.updated_at, startedAt);
    });

    test("a decision stores UTC in qc_lots.updated_at", async () => {
        const lot = await seedCountedItemLot({ qty: 10 });
        inJakartaZone();
        const startedAt = Date.now();
        await incomingService.recordDecisions(lot.incoming.slug, {
            expected_version: lot.incoming.version, idempotency_key: crypto.randomUUID(),
            decision_items: [{ lot_slug: lot.lotSlug, expected_lot_version: 2, good_qty: 5, reject_qty: 0 }],
        }, SYSTEM_ACTOR);
        expectUtcSince((await lotTimes(lot.lotSlug)).updated_at, startedAt);
    });

    test("a Goods Issue stores UTC in qc_lots.updated_at", async () => {
        const lot = await seedCountedItemLot({ qty: 10, good: 10 });
        inJakartaZone();
        const startedAt = Date.now();
        await loanIssue(lot);
        expectUtcSince((await lotTimes(lot.lotSlug)).updated_at, startedAt);
    });

    test("a loan return and a loan settlement store UTC in qc_issue_items.updated_at", async () => {
        const lot = await seedCountedItemLot({ qty: 10, good: 10 });
        inJakartaZone();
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

    test("an attachment upload stores UTC in the owner updated_at", async () => {
        const lot = await seedCountedItemLot({ qty: 10 });
        const { version } = await prisma.qCIncoming.findUniqueOrThrow({ where: { slug: lot.incoming.slug }, select: { version: true } });
        inJakartaZone();
        const startedAt = Date.now();
        const pdf = new File([new Uint8Array(Buffer.from("%PDF-1.7\n1 0 obj\n<<>>\nendobj\n"))], "sj.pdf", { type: "application/pdf" });
        await attachmentService.upload("INCOMING", lot.incoming.slug, { document_type: "OTHER", title: "Foto SJ", expected_version: version, idempotency_key: crypto.randomUUID() }, pdf, SYSTEM_ACTOR);
        const owner = await prisma.qCIncoming.findUniqueOrThrow({ where: { slug: lot.incoming.slug }, select: { updated_at: true } });
        expectUtcSince(owner.updated_at, startedAt);
    });
});

import { afterAll, afterEach, beforeEach, describe, expect, spyOn, test } from "bun:test";
import { Prisma } from "@prisma/client";
import prisma from "../../config/prisma.js";
import * as s3Lib from "../../lib/s3.js";
import * as attachmentService from "../../modules/application/qc/attachment/attachment.service.js";
import { receive } from "../../modules/application/qc/incoming/incoming.receive.service.js";
import * as issueService from "../../modules/application/qc/issue/issue.service.js";
import { recordSplit, splitBody } from "./incoming/incoming.split-decision.fixture.js";
import { cleanupIssueLots, issueInput, lotVersion, seedCountedLot, SYSTEM_ACTOR, type IssueLot } from "./issue/issue.item.fixture.js";
import { receiveBody, RECEIVE_ACTOR, seedAwaitingReceive } from "./incoming/incoming.receive-item.fixture.js";

// UIT D1, ported to items (back-merge T6f): every QC raw write must store UTC in the timestamp columns that Prisma reads as UTC, whatever
// the session time zone is. Each service transaction starts with SET LOCAL TIME ZONE 'Asia/Jakarta', so the result does not depend on the
// server default. PrismaClient 7 is a proxy: spyOn does not intercept $transaction, so the test replaces the property and restores it.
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
    await cleanupIssueLots();
    prisma.$transaction = inJakarta;
});
afterEach(async () => {
    prisma.$transaction = original;
    await cleanupIssueLots();
});

/** The value is the real UTC time of the write: a session-local value is 7 hours late in Asia/Jakarta. */
const expectUtcSince = (value: Date | null, startedAt: number) => {
    expect(value).not.toBeNull();
    expect(value!.getTime()).toBeGreaterThanOrEqual(startedAt - 5_000);
    expect(value!.getTime()).toBeLessThanOrEqual(Date.now() + 5_000);
};
const lotTimes = (slug: string) => prisma.qCLot.findUniqueOrThrow({ where: { slug }, select: { counted_at: true, updated_at: true } });
const issueItemTimes = (slug: string) => prisma.qCIssueItem.findUniqueOrThrow({ where: { slug }, select: { updated_at: true } });

const loanIssue = async (lot: IssueLot) => (await issueService.create(await issueInput(lot, { type: "LOAN", qty: 4, condition: "GOOD" }), SYSTEM_ACTOR)).issue;

describe("QC raw writes in a non-UTC session time zone (UIT D1)", () => {
    test("Incoming receive stores UTC in qc_incoming_items.updated_at", async () => {
        const ctx = await seedAwaitingReceive({ qty: 10 });
        const startedAt = Date.now();
        await receive(ctx.incoming_slug, receiveBody(ctx, [{ qty: 10 }]), RECEIVE_ACTOR);
        const item = await prisma.qCIncomingItem.findFirstOrThrow({ where: { incoming: { slug: ctx.incoming_slug } }, select: { updated_at: true } });
        expectUtcSince(item.updated_at, startedAt);
    });

    test("a count stores UTC in qc_lots.counted_at and qc_lots.updated_at", async () => {
        const startedAt = Date.now();
        const lot = await seedCountedLot({ qty: 10 });
        const times = await lotTimes(lot.lot_slug);
        expectUtcSince(times.counted_at, startedAt);
        expectUtcSince(times.updated_at, startedAt);
    });

    test("a decision stores UTC in qc_lots.updated_at", async () => {
        const lot = await seedCountedLot({ qty: 10 });
        const incoming = await prisma.qCIncoming.findUniqueOrThrow({ where: { slug: lot.incoming_slug }, select: { version: true } });
        const startedAt = Date.now();
        await recordSplit(lot.incoming_slug, splitBody(incoming, { slug: lot.lot_slug, version: await lotVersion(lot) }, { good: 5, reject: 0 }), SYSTEM_ACTOR);
        expectUtcSince((await lotTimes(lot.lot_slug)).updated_at, startedAt);
    });

    test("a Goods Issue stores UTC in qc_lots.updated_at", async () => {
        const lot = await seedCountedLot({ qty: 10, good: 10 });
        const startedAt = Date.now();
        await loanIssue(lot);
        expectUtcSince((await lotTimes(lot.lot_slug)).updated_at, startedAt);
    });

    test("a loan return and a loan settlement store UTC in qc_issue_items.updated_at", async () => {
        const lot = await seedCountedLot({ qty: 10, good: 10 });
        const issue = await loanIssue(lot);
        const itemSlug = issue.items![0]!.slug;
        const returnedAt = Date.now();
        const returned = (await issueService.recordReturns(issue.slug, {
            expected_version: 1, idempotency_key: crypto.randomUUID(), event_items: [{ issue_item_slug: itemSlug, qty: 1, expected_lot_version: await lotVersion(lot) }],
        }, SYSTEM_ACTOR)).issue;
        expectUtcSince((await issueItemTimes(itemSlug)).updated_at, returnedAt);
        const settledAt = Date.now();
        await issueService.recordSettlements(issue.slug, {
            expected_version: returned.version, idempotency_key: crypto.randomUUID(), reason: "Habis dipakai",
            event_items: [{ issue_item_slug: itemSlug, qty: 3, expected_lot_version: await lotVersion(lot) }],
        }, SYSTEM_ACTOR);
        expectUtcSince((await issueItemTimes(itemSlug)).updated_at, settledAt);
    });

    test("an attachment upload stores UTC in the owner updated_at", async () => {
        const lot = await seedCountedLot({ qty: 10 });
        const { version } = await prisma.qCIncoming.findUniqueOrThrow({ where: { slug: lot.incoming_slug }, select: { version: true } });
        const startedAt = Date.now();
        const pdf = new File([new Uint8Array(Buffer.from("%PDF-1.7\n1 0 obj\n<<>>\nendobj\n"))], "sj.pdf", { type: "application/pdf" });
        await attachmentService.upload("INCOMING", lot.incoming_slug, { document_type: "OTHER", title: "Foto SJ", expected_version: version, idempotency_key: crypto.randomUUID() }, pdf, SYSTEM_ACTOR);
        const owner = await prisma.qCIncoming.findUniqueOrThrow({ where: { slug: lot.incoming_slug }, select: { updated_at: true } });
        expectUtcSince(owner.updated_at, startedAt);
    });
});

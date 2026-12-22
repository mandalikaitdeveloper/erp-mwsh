import { afterEach, beforeEach, describe, expect, setSystemTime, test } from "bun:test";
import { ResponseQCInternalBatchSuggestionSchema } from "@erp/shared/qc/incoming/incoming.schema";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import app from "../../../app.js";
import prisma from "../../../config/prisma.js";
import * as incomingService from "../../../modules/application/qc/incoming/incoming.service.js";
import { seedItemQcContext, shipToQc, type ItemQcContext as QcContext } from "../qc-item.fixture.js";
import { jakartaDate, SYSTEM_ACTOR } from "./incoming.fixture.js";
import { cleanupItemIncoming } from "./incoming.item-cleanup.fixture.js";
import { auth, BASE, send, token } from "./incoming.routes.fixture.js";

// bun run --cwd apps/api test src/test/qc/incoming/incoming.internal-batch-suggestion.routes.test.ts
// GET /qc/incoming/:slug/internal-batch-suggestion (final-decision BR58, AC78, AC79, AC81, AB30; api.md → Internal batch number;
// flow.md → Internal batch number, "Suggestion"; plan T10, N5). The read reserves nothing (W17).
// Back-merge T6: the Incomings come from the shipment save of an item PO (`shipToQc`); the LEGACY create service is gone on staging.
beforeEach(cleanupItemIncoming);
afterEach(cleanupItemIncoming);

/** The keys of Terima Fisik for a PO of each supplier source (BR46, AB30). */
const IMPORT_RECEIVER = [PERMISSIONS.qc.incomingReceive, PERMISSIONS.qc.categoryImportRead, PERMISSIONS.purchase.importReceive];
const LOCAL_RECEIVER = [PERMISSIONS.qc.incomingReceive, PERMISSIONS.qc.categoryLocalRead, PERMISSIONS.purchase.localReceive];

type Category = "IMPORT" | "LOCAL";
type Suggestion = { number: string | null; stored: boolean };

const receiverOf = (category: Category) => token(category === "IMPORT" ? IMPORT_RECEIVER : LOCAL_RECEIVER);

/** An Incoming of 10 on the first PO item from the shipment save, waiting for Terima Fisik, with its Packing List and Surat Jalan files. */
const awaitingIncoming = (ctx: QcContext, sjDate?: string) => shipToQc(ctx, 10, sjDate === undefined ? {} : { delivery_note_date: sjDate });

/** Other Incomings of the PO that store these internal numbers, as a receive stores them (I18, I19: NULL to a value). */
const storeNumbers = async (ctx: QcContext, numbers: readonly string[]): Promise<void> => {
    for (const number of numbers) {
        const incoming = await awaitingIncoming(ctx);
        await prisma.qCIncoming.update({ where: { slug: incoming.slug }, data: { internal_batch_number: number } });
    }
};

/** Terima Fisik of 10 through the service: a marked row with the number, or a row without a batch. */
const receive = async (
    incoming: { slug: string; version: number; po: { version: number } }, ctx: QcContext, internalBatchNumber?: string, receivedOn = jakartaDate(),
) => {
    const { incoming: received } = await incomingService.receive(incoming.slug, {
        expected_version: incoming.version,
        expected_po_version: incoming.po.version,
        idempotency_key: crypto.randomUUID(),
        received_on: receivedOn,
        ...(internalBatchNumber !== undefined && { internal_batch_number: internalBatchNumber }),
        items: [{ po_item_slug: ctx.po.po_item_slugs[0]!, received_qty: 10, ...(internalBatchNumber !== undefined && { supplier_batch_absent: true as const }) }],
    }, SYSTEM_ACTOR);
    return received;
};

const pathOf = (slug: string, receivedOn?: string) =>
    `${BASE}/${slug}/internal-batch-suggestion${receivedOn === undefined ? "" : `?received_on=${receivedOn}`}`;

/** Sends the read and returns the status with the parsed body. */
const ask = async (t: string, slug: string, receivedOn?: string) => {
    const res = await app.request(pathOf(slug, receivedOn), { headers: auth(t) });
    return { status: res.status, body: (await res.json()) as { data?: Suggestion; code?: string; details?: unknown } };
};

/** A 200 answer that matches the shared response schema; returns its data. */
const suggestionOf = async (t: string, slug: string, receivedOn?: string): Promise<Suggestion> => {
    const { status, body } = await ask(t, slug, receivedOn);
    expect(status).toBe(200);
    const parsed = ResponseQCInternalBatchSuggestionSchema.safeParse(body.data);
    expect(parsed.success).toBe(true);
    return body.data!;
};

const HEAD = "SJ-2612-IMP-";

/** A PO of 1.000 on one item, so that one PO carries every Incoming of a test. */
const seedPo = (category: Category, base?: QcContext) => seedItemQcContext({ ordered: [1000], category, ...(base && { base }) });

describe("GET /qc/incoming/:slug/internal-batch-suggestion: access (S01, S05, AB30)", () => {
    test("401 without a token and with a malformed Bearer token", async () => {
        const ctx = await seedPo("IMPORT");
        const incoming = await awaitingIncoming(ctx);

        const anonymous = await app.request(pathOf(incoming.slug, "2026-12-21"));
        const malformed = await app.request(pathOf(incoming.slug, "2026-12-21"), { headers: auth("not-a-token") });

        expect([anonymous.status, malformed.status]).toEqual([401, 401]);
    });

    test("AB30: 403 without qc:incoming:receive, without the PO category read key, without its receive key, or with the keys of another category; no number", async () => {
        const ctx = await seedPo("IMPORT");
        const incoming = await awaitingIncoming(ctx);
        const tokens = [
            await token([PERMISSIONS.qc.incomingRead, PERMISSIONS.qc.incomingCreate, PERMISSIONS.qc.categoryImportRead, PERMISSIONS.purchase.importReceive]),
            await token([PERMISSIONS.qc.incomingReceive, PERMISSIONS.purchase.importReceive]),
            await token([PERMISSIONS.qc.incomingReceive, PERMISSIONS.qc.categoryImportRead, PERMISSIONS.purchase.importReverse]),
            await token(LOCAL_RECEIVER),
        ];

        const answers = [];
        for (const t of tokens) {
            const { status, body } = await ask(t, incoming.slug, "2026-12-21");
            answers.push([status, body.code, body.data]);
        }

        expect(answers).toEqual([[403, "FORBIDDEN", undefined], [403, "FORBIDDEN", undefined], [403, "FORBIDDEN", undefined], [403, "FORBIDDEN", undefined]]);
    });

    test("404 QC_DOCUMENT_NOT_FOUND for an unknown slug", async () => {
        const { status, body } = await ask(await receiverOf("IMPORT"), "qci-unknown-slug", "2026-12-21");

        expect([status, body.code]).toEqual([404, "QC_DOCUMENT_NOT_FOUND"]);
    });

    test("422 at received_on without received_on before the receipt, and for a date that is not a calendar date", async () => {
        const ctx = await seedPo("IMPORT");
        const incoming = await awaitingIncoming(ctx);
        const receiver = await receiverOf("IMPORT");

        const missing = await ask(receiver, incoming.slug);
        const invalid = await ask(receiver, incoming.slug, "2026-02-30");

        expect(missing.status).toBe(422);
        expect(missing.body.code).toBe("VALIDATION_ERROR");
        expect(missing.body.details).toEqual([expect.objectContaining({ path: ["received_on"] })]);
        expect(invalid.status).toBe(422);
    });
});

describe("the suggested number (BR58, AC78, AC79)", () => {
    test("AC78: no stored number of SJ-2612-IMP- gives SJ-2612-IMP-001, not stored, for a non-system account with exactly the keys", async () => {
        const ctx = await seedPo("IMPORT");
        const incoming = await awaitingIncoming(ctx);

        const suggestion = await suggestionOf(await receiverOf("IMPORT"), incoming.slug, "2026-12-21");

        expect(suggestion).toEqual({ number: "SJ-2612-IMP-001", stored: false });
        expect((await prisma.qCIncoming.findUniqueOrThrow({ where: { slug: incoming.slug }, select: { internal_batch_number: true } })).internal_batch_number).toBeNull();
    });

    test("AC79: a LOCAL PO gets SJ-2612-LCL-005 after -004, and SJ-2701-LCL-001 for 02/01/2027; other months and sources do not count", async () => {
        const ctx = await seedPo("LOCAL");
        await storeNumbers(ctx, ["SJ-2612-LCL-001", "SJ-2612-LCL-004", "SJ-2612-IMP-009", "SJ-2611-LCL-020"]);
        const incoming = await awaitingIncoming(ctx);
        const receiver = await receiverOf("LOCAL");

        const december = await suggestionOf(receiver, incoming.slug, "2026-12-21");
        const january = await suggestionOf(receiver, incoming.slug, "2027-01-02");

        expect(december).toEqual({ number: "SJ-2612-LCL-005", stored: false });
        expect(january).toEqual({ number: "SJ-2701-LCL-001", stored: false });
    });

    test("a received Incoming without a number, read without received_on, uses the month of its stored receipt date", async () => {
        const ctx = await seedPo("LOCAL");
        const incoming = await awaitingIncoming(ctx);
        await receive(incoming, ctx);
        const { received_on: receivedOn } = await prisma.qCIncoming.findUniqueOrThrow({ where: { slug: incoming.slug }, select: { received_on: true } });
        const yymm = receivedOn!.toISOString().slice(2, 4) + receivedOn!.toISOString().slice(5, 7);
        await storeNumbers(ctx, [`SJ-${yymm}-LCL-007`]);

        const suggestion = await suggestionOf(await receiverOf("LOCAL"), incoming.slug);

        expect(suggestion).toEqual({ number: `SJ-${yymm}-LCL-008`, stored: false });
    });

    test("AC84, BR58: an IMPORT Incoming with SJ date 17/11/2026, received on 18/12/2026, read in January 2027 without received_on, gets SJ-2612-IMP-002 after SJ-2612-IMP-001; Ubah Terima Fisik saves it with the mark and the history - → SJ-2612-IMP-002", async () => {
        // Back-merge T6: every Incoming on staging comes from a shipment save, and a receipt date before the ship date is refused.
        // The shipment is saved on the SJ date 17/11/2026, so the receipt of 18/12/2026 is after it.
        setSystemTime(new Date("2026-11-17T03:00:00Z"));
        try {
            const ctx = await seedPo("IMPORT");
            const incoming = await awaitingIncoming(ctx, "2026-11-17");
            // Today is 15/01/2027 (WIB): the receipt stays inside the correction window of the receive (STOCK_DATE_INVALID).
            setSystemTime(new Date("2027-01-15T03:00:00Z"));
            const today = jakartaDate();
            const currentHead = `SJ-${today.slice(2, 4)}${today.slice(5, 7)}-IMP-`;
            // The SJ month, the receipt month, and the current month differ, so only the receipt month can pass.
            expect(currentHead).toBe("SJ-2701-IMP-");
            await receive(incoming, ctx, undefined, "2026-12-18");
            const { id: incomingId } = await prisma.qCIncoming.findUniqueOrThrow({ where: { slug: incoming.slug }, select: { id: true } });
            await storeNumbers(ctx, ["SJ-2612-IMP-001", `${currentHead}004`]);
            const receiver = await receiverOf("IMPORT");
            const [lot] = await prisma.qCLot.findMany({ where: { incoming_id: incomingId }, select: { id: true, slug: true, supplier_batch: true, supplier_batch_internal: true } });

            const suggestion = await suggestionOf(receiver, incoming.slug);
            const res = await send(receiver, "PATCH", `${BASE}/${incoming.slug}/supplier-batches`, {
                idempotency_key: crypto.randomUUID(), internal_batch_number: suggestion.number,
                lots: [{ lot_slug: lot!.slug, expected_supplier_batch: null, supplier_batch_absent: true }],
            });

            expect(lot).toMatchObject({ supplier_batch: null, supplier_batch_internal: false });
            expect(suggestion).toEqual({ number: "SJ-2612-IMP-002", stored: false });
            expect(res.status).toBe(200);
            expect((await prisma.qCIncoming.findUniqueOrThrow({ where: { slug: incoming.slug }, select: { internal_batch_number: true } })).internal_batch_number).toBe("SJ-2612-IMP-002");
            expect(await prisma.qCLot.findUniqueOrThrow({ where: { id: lot!.id }, select: { supplier_batch: true, supplier_batch_internal: true } }))
                .toEqual({ supplier_batch: "SJ-2612-IMP-002", supplier_batch_internal: true });
            expect((await prisma.qCLotBatchChange.findMany({ where: { lot_id: lot!.id } })).map((row) => [row.old_value, row.old_internal, row.new_value, row.new_internal]))
                .toEqual([[null, false, "SJ-2612-IMP-002", true]]);
            expect(await suggestionOf(receiver, incoming.slug)).toEqual({ number: "SJ-2612-IMP-002", stored: true });
        } finally {
            setSystemTime();
        }
    });

    test("an Incoming with a stored number answers that number with stored true; received_on is ignored", async () => {
        const ctx = await seedPo("IMPORT");
        await storeNumbers(ctx, [`${HEAD}009`]);
        const incoming = await awaitingIncoming(ctx);
        await receive(incoming, ctx, `${HEAD}003`);

        const suggestion = await suggestionOf(await receiverOf("IMPORT"), incoming.slug, "2027-01-02");

        expect(suggestion).toEqual({ number: `${HEAD}003`, stored: true });
    });

    test("a typed SJ-2612-IMP-050 makes SJ-2612-IMP-051", async () => {
        const ctx = await seedPo("IMPORT");
        await storeNumbers(ctx, [`${HEAD}003`, `${HEAD}050`]);
        const incoming = await awaitingIncoming(ctx);

        expect(await suggestionOf(await receiverOf("IMPORT"), incoming.slug, "2026-12-21")).toEqual({ number: `${HEAD}051`, stored: false });
    });

    test("a suffix with other characters does not count: SJ-2612-IMP-GDG1, -7A, and another head give SJ-2612-IMP-001", async () => {
        const ctx = await seedPo("IMPORT");
        await storeNumbers(ctx, [`${HEAD}GDG1`, `${HEAD}7A`, "SJ-2612-IMPX-040", "XSJ-2612-IMP-030", `${HEAD}-5`]);
        const incoming = await awaitingIncoming(ctx);

        expect(await suggestionOf(await receiverOf("IMPORT"), incoming.slug, "2026-12-21")).toEqual({ number: `${HEAD}001`, stored: false });
    });

    test("SJ-2612-IMP-0009 counts as 9 beside SJ-2612-IMP-009: the next is SJ-2612-IMP-010", async () => {
        const ctx = await seedPo("IMPORT");
        await storeNumbers(ctx, [`${HEAD}009`, `${HEAD}0009`]);
        const incoming = await awaitingIncoming(ctx);

        expect(await suggestionOf(await receiverOf("IMPORT"), incoming.slug, "2026-12-21")).toEqual({ number: `${HEAD}010`, stored: false });
    });

    test("two saves across a 16-digit suffix count as exact numbers (PostgreSQL numeric)", async () => {
        const ctx = await seedPo("IMPORT");
        const receiver = await receiverOf("IMPORT");
        const first = await awaitingIncoming(ctx);
        await receive(first, ctx, `${HEAD}9999999999999999`);
        const second = await awaitingIncoming(ctx);

        const afterFirst = await suggestionOf(receiver, second.slug, "2026-12-21");
        await receive(second, ctx, afterFirst.number!);
        const third = await awaitingIncoming(ctx);
        const afterSecond = await suggestionOf(receiver, third.slug, "2026-12-21");

        expect(afterFirst).toEqual({ number: `${HEAD}10000000000000000`, stored: false });
        expect(afterSecond).toEqual({ number: `${HEAD}10000000000000001`, stored: false });
    });

    test("number is null when the next number would pass 100 characters; a next number of exactly 100 characters is given", async () => {
        const ctx = await seedPo("IMPORT");
        const full = `${HEAD}${"9".repeat(100 - HEAD.length)}`;
        const fits = `SJ-2611-IMP-1${"0".repeat(100 - HEAD.length - 1)}`;
        await storeNumbers(ctx, [full, fits]);
        const incoming = await awaitingIncoming(ctx);
        const receiver = await receiverOf("IMPORT");

        const overflow = await suggestionOf(receiver, incoming.slug, "2026-12-21");
        const boundary = await suggestionOf(receiver, incoming.slug, "2026-11-21");

        expect(full).toHaveLength(100);
        expect(overflow).toEqual({ number: null, stored: false });
        expect(boundary).toEqual({ number: `SJ-2611-IMP-1${"0".repeat(100 - HEAD.length - 2)}1`, stored: false });
        expect(boundary.number).toHaveLength(100);
    });
});

describe("the suggestion after a lost race (BR59, AC81)", () => {
    test("AC81: after two receives of two IMPORT POs with SJ-2612-IMP-001 in parallel, the losing Incoming reads SJ-2612-IMP-002", async () => {
        const first = await seedPo("IMPORT");
        const contexts = [first, await seedPo("IMPORT", first)];
        const incomings = [await awaitingIncoming(contexts[0]!), await awaitingIncoming(contexts[1]!)];
        const receiver = await receiverOf("IMPORT");
        expect(await suggestionOf(receiver, incomings[0]!.slug, "2026-12-21")).toEqual({ number: `${HEAD}001`, stored: false });
        expect(await suggestionOf(receiver, incomings[1]!.slug, "2026-12-21")).toEqual({ number: `${HEAD}001`, stored: false });

        const results = await Promise.allSettled(incomings.map((incoming, index) => receive(incoming, contexts[index]!, `${HEAD}001`)));
        const loserIndex = results.findIndex((result) => result.status === "rejected");

        expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
        expect((results[loserIndex] as PromiseRejectedResult).reason).toMatchObject({ statusCode: 400, code: "QC_INTERNAL_BATCH_TAKEN" });
        expect(await suggestionOf(receiver, incomings[loserIndex]!.slug, "2026-12-21")).toEqual({ number: `${HEAD}002`, stored: false });
        expect(await suggestionOf(receiver, incomings[1 - loserIndex]!.slug, "2026-12-21")).toEqual({ number: `${HEAD}001`, stored: true });
    });
});

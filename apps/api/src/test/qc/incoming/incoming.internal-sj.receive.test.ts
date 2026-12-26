import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import {
    QC_INCOMING_RECEIVE_PACKING_LIST_FILES_FIELD,
    QC_INCOMING_RECEIVE_PAYLOAD_FIELD,
    QC_INCOMING_RECEIVE_SJ_FILES_FIELD,
    QC_INTERNAL_BATCH_REQUIRED_MESSAGE,
    QC_SJ_DATE_WITH_ABSENT_MESSAGE,
    QC_SJ_OR_ABSENT_MESSAGE,
    ResponseQCIncomingSchema,
} from "@erp/shared/qc/incoming/incoming.schema";
import app from "../../../app.js";
import prisma from "../../../config/prisma.js";
import { auditIdentityOf, logActivityFor } from "../../../lib/activity-logger.js";
import { receiveActivity } from "../../../modules/application/qc/incoming/incoming.controller.js";
import * as incomingService from "../../../modules/application/qc/incoming/incoming.service.js";
import { changeSupplierBatches } from "../../../modules/application/qc/incoming/incoming.supplier-batch.service.js";
import { internalBatchHead } from "../../../modules/application/qc/incoming/internal/incoming-internal-batch.shared.js";
import { waitForLockWaiters, waitUntil } from "../../fixtures/race.js";
import type { RequestUser } from "../../../types/index.js";
import { TEST_SUPERADMIN_ID } from "../../setup.js";
import { fakeS3Storage, jakartaDate, pdfFile, SYSTEM_ACTOR } from "./incoming.fixture.js";
import { qcQty, seedItemQcContext, type ItemQcContext } from "../qc-item.fixture.js";
import { settleUnderHeldLock, takeNumberLock, waitersOn } from "./incoming.internal-batch.fixture.js";
import { arrivalWithoutSj, receiveBody, storedSjOf, type ReceiveExtra, type ReceiveRow, type ReceiveVersions } from "./incoming.internal-sj.fixture.js";
import { auth, BASE, routeTokens } from "./incoming.routes.fixture.js";
import { cleanupItemAndPlanIncoming } from "./incoming.item-cleanup.fixture.js";

// Terima Fisik with "Tidak ada nomor SJ" (final-decision BR63–BR67, api.md → Goods without an SJ number, flow.md → SJ number of goods
// without a Surat Jalan, plan T7 and N2). AC89–AC94, AB32, AB33.
beforeEach(cleanupItemAndPlanIncoming);
afterEach(cleanupItemAndPlanIncoming);

const HEAD = internalBatchHead("IMPORT", jakartaDate());
const NUMBER = `${HEAD}005`;

/** The marked receive of AC89: one line with the supplier batch B-2411 and "Tidak ada nomor SJ" with the internal number. */
const markedBody = (ctx: ItemQcContext, incoming: ReceiveVersions, extra: ReceiveExtra = {}) =>
    receiveBody(ctx, incoming, [{ qty: 100, batch: "B-2411" }], { delivery_note_number_absent: true, internal_batch_number: NUMBER, ...extra });

const storedOf = storedSjOf;

/** The AC89 line as the form sends it: the supplier batch B-2411 and box lines that total the received 100 (3 × 25 + 1 × 25). */
const BOXED_ROW: ReceiveRow = { qty: 100, batch: "B-2411", boxes: [[3, 25], [1, 25]] };
const BOXED_LINES = [{ box_count: 3, box_content_qty: 25 }, { box_count: 1, box_content_qty: 25 }];

/** The box lines that each lot of the Incoming stores, in lot order. */
const packingLinesOf = async (slug: string) => (await incomingService.detail(slug, SYSTEM_ACTOR)).items!.flatMap((item) => item.lots)
    .map((lot) => (lot.packing_lines ?? []).map((line) => ({ box_count: Number(line.box_count), box_content_qty: Number(line.box_content_qty) })));

/** The suggestion of Terima Fisik for a waiting Incoming (BR58), as the form reads it. */
const suggestionOf = async (slug: string) => (await incomingService.internalBatchSuggestion(slug, { received_on: jakartaDate() }, SYSTEM_ACTOR)).number;

/** Nothing of a refused receive exists: no lot, receipt, HOLD stock, or number; the Incoming still waits with its stored SJ data. */
const expectNothingReceived = async (ctx: ItemQcContext, slug: string, sj: { delivery_note_number: string | null; delivery_note_date: string | null } = { delivery_note_number: null, delivery_note_date: null }) => {
    expect(await storedOf(slug)).toEqual({ status: "AWAITING_RECEIPT", ...sj, delivery_note_number_internal: false, internal_batch_number: null, lots: [] });
    expect(await prisma.purchaseReceipt.count({ where: { po_id: ctx.po.po_id } })).toBe(0);
    expect(await qcQty(ctx, 0, "HOLD")).toBe(0);
};

const takenError = { statusCode: 400, code: "QC_INTERNAL_BATCH_TAKEN", details: [{ path: ["internal_batch_number"], message: `Nomor ${NUMBER} sudah dipakai` }] };

describe("Terima Fisik with Tidak ada nomor SJ (BR63–BR66)", () => {
    test("AC89: with a stored SJ file, the Incoming gets the internal number as SJ number and Tanggal terima as SJ date; the lot B-2411 is HOLD in Gudang QC", async () => {
        const ctx = await seedItemQcContext({ ordered: [100], category: "IMPORT" });
        const incoming = await arrivalWithoutSj(ctx, [100]);

        const { incoming: received } = await incomingService.receive(incoming.slug,
            receiveBody(ctx, incoming, [BOXED_ROW], { delivery_note_number_absent: true, internal_batch_number: NUMBER }), SYSTEM_ACTOR);

        expect(received).toMatchObject({ status: "QUANTITY_CHECK", delivery_note_number: NUMBER, delivery_note_date: jakartaDate(), delivery_note_number_internal: true });
        expect(ResponseQCIncomingSchema.safeParse(received).success).toBe(true);
        expect(await storedOf(incoming.slug)).toEqual({
            status: "QUANTITY_CHECK", delivery_note_number: NUMBER, delivery_note_date: jakartaDate(), delivery_note_number_internal: true, internal_batch_number: NUMBER,
            lots: [{ supplier_batch: "B-2411", supplier_batch_internal: false }],
        });
        expect(await packingLinesOf(incoming.slug)).toEqual([BOXED_LINES]);
        expect(await qcQty(ctx, 0, "HOLD")).toBe(100);
        expect(await prisma.qCAttachment.count({ where: { incoming: { slug: incoming.slug }, document_type: "DELIVERY_NOTE" } })).toBe(1);
    });

    test("AC90: after a stored 004, the suggested 005 saves with both marks as the SJ number and the lot batch; another waiting Incoming gets 006", async () => {
        const owner = await seedItemQcContext({ ordered: [100], category: "IMPORT" });
        const ownerIncoming = await arrivalWithoutSj(owner, [100]);
        await incomingService.receive(ownerIncoming.slug, markedBody(owner, ownerIncoming, { internal_batch_number: `${HEAD}004` }), SYSTEM_ACTOR);
        const ctx = await seedItemQcContext({ ordered: [100, 50], category: "IMPORT" });
        const incoming = await arrivalWithoutSj(ctx, [100, 50]);
        const other = await arrivalWithoutSj(await seedItemQcContext({ ordered: [100], category: "IMPORT" }), [100]);

        const suggested = await suggestionOf(incoming.slug);
        expect(suggested).toBe(NUMBER);
        await incomingService.receive(incoming.slug, receiveBody(ctx, incoming, [
            { index: 0, qty: 100, batch: "B-2411" },
            { index: 1, qty: 50, absent: true },
        ], { delivery_note_number_absent: true, internal_batch_number: suggested! }), SYSTEM_ACTOR);

        expect(await storedOf(incoming.slug)).toMatchObject({
            delivery_note_number: NUMBER, delivery_note_number_internal: true, internal_batch_number: NUMBER,
            lots: [{ supplier_batch: "B-2411", supplier_batch_internal: false }, { supplier_batch: NUMBER, supplier_batch_internal: true }],
        });
        expect(await suggestionOf(other.slug)).toBe(`${HEAD}006`);
    });

    test("AC91: without a Packing List file the receive answers 400 QC_PACKING_LIST_REQUIRED, and nothing is saved", async () => {
        const ctx = await seedItemQcContext({ ordered: [100], category: "IMPORT" });
        const incoming = await arrivalWithoutSj(ctx, [100], { kinds: [] });

        await expect(incomingService.receive(incoming.slug, markedBody(ctx, incoming), SYSTEM_ACTOR)).rejects.toMatchObject({
            statusCode: 400, code: "QC_PACKING_LIST_REQUIRED", details: [{ path: ["packing_list_files"], message: "File Packing List wajib dilampirkan" }],
        });

        await expectNothingReceived(ctx, incoming.slug);
    });

    test("AC93: the number 004 that another Incoming stores answers 400 QC_INTERNAL_BATCH_TAKEN at the field; nothing is saved; the fresh suggestion is 005", async () => {
        const taken = `${HEAD}004`;
        const owner = await seedItemQcContext({ ordered: [100], category: "IMPORT" });
        const ownerIncoming = await arrivalWithoutSj(owner, [100]);
        await incomingService.receive(ownerIncoming.slug, markedBody(owner, ownerIncoming, { internal_batch_number: taken }), SYSTEM_ACTOR);
        const ctx = await seedItemQcContext({ ordered: [100], category: "IMPORT" });
        const incoming = await arrivalWithoutSj(ctx, [100]);

        await expect(incomingService.receive(incoming.slug, markedBody(ctx, incoming, { internal_batch_number: taken }), SYSTEM_ACTOR)).rejects.toMatchObject({
            ...takenError, details: [{ path: ["internal_batch_number"], message: `Nomor ${taken} sudah dipakai` }],
        });

        await expectNothingReceived(ctx, incoming.slug);
        expect(await suggestionOf(incoming.slug)).toBe(NUMBER);
    });

    test("AC94: a stored SJ date stays; a receive date before it is still refused with STOCK_DATE_INVALID", async () => {
        const ctx = await seedItemQcContext({ ordered: [100], category: "IMPORT" });
        const incoming = await arrivalWithoutSj(ctx, [100], { delivery_note_date: jakartaDate(-2) });

        await expect(incomingService.receive(incoming.slug, markedBody(ctx, incoming, { received_on: jakartaDate(-3) }), SYSTEM_ACTOR))
            .rejects.toMatchObject({ statusCode: 400, code: "STOCK_DATE_INVALID" });
        await expectNothingReceived(ctx, incoming.slug, { delivery_note_number: null, delivery_note_date: jakartaDate(-2) });
        await incomingService.receive(incoming.slug, markedBody(ctx, incoming), SYSTEM_ACTOR);

        expect(await storedOf(incoming.slug)).toMatchObject({ delivery_note_number: NUMBER, delivery_note_date: jakartaDate(-2), delivery_note_number_internal: true });
    });

    test("I22: a typed SJ number equal to the internal number without the mark stores no mark", async () => {
        const ctx = await seedItemQcContext({ ordered: [100], category: "IMPORT" });
        const incoming = await arrivalWithoutSj(ctx, [100], { kinds: ["PACKING_LIST", "DELIVERY_NOTE"] });

        const { incoming: received } = await incomingService.receive(incoming.slug, receiveBody(ctx, incoming, [{ qty: 100, absent: true }], {
            internal_batch_number: NUMBER, delivery_note_number: NUMBER, delivery_note_date: jakartaDate(),
        }), SYSTEM_ACTOR);

        expect(received).toMatchObject({ delivery_note_number: NUMBER, delivery_note_number_internal: false });
        expect(await storedOf(incoming.slug)).toMatchObject({ delivery_note_number: NUMBER, delivery_note_number_internal: false, internal_batch_number: NUMBER });
    });

    test("BR66: with the mark the Surat Jalan file is required too: 400 QC_SJ_REQUIRED at sj_files, and nothing is saved", async () => {
        const ctx = await seedItemQcContext({ ordered: [100], category: "IMPORT" });
        const incoming = await arrivalWithoutSj(ctx, [100], { kinds: ["PACKING_LIST"] });

        await expect(incomingService.receive(incoming.slug, markedBody(ctx, incoming), SYSTEM_ACTOR)).rejects.toMatchObject({
            statusCode: 400, code: "QC_SJ_REQUIRED", details: [{ path: ["sj_files"], message: "File Surat Jalan wajib dilampirkan" }],
        });

        await expectNothingReceived(ctx, incoming.slug);
    });

    test("BR24: without the mark the Surat Jalan file stays required", async () => {
        const ctx = await seedItemQcContext({ ordered: [100], category: "IMPORT" });
        const incoming = await arrivalWithoutSj(ctx, [100], { kinds: ["PACKING_LIST"] });

        await expect(incomingService.receive(incoming.slug, receiveBody(ctx, incoming, [{ qty: 100 }], { delivery_note_number: "SJ-01", delivery_note_date: jakartaDate() }), SYSTEM_ACTOR))
            .rejects.toMatchObject({ statusCode: 400, code: "QC_SJ_REQUIRED", details: [{ path: ["sj_files"] }] });

        await expectNothingReceived(ctx, incoming.slug);
    });

    test("api.md: a file that a marked receive stores has the Incoming number in its title; an unmarked receive keeps the SJ number", async () => {
        fakeS3Storage();
        const markedCtx = await seedItemQcContext({ ordered: [100], category: "IMPORT" });
        const marked = await arrivalWithoutSj(markedCtx, [100], { kinds: [] });
        const plainCtx = await seedItemQcContext({ ordered: [100], category: "IMPORT" });
        const plain = await arrivalWithoutSj(plainCtx, [100], { kinds: [] });
        const files = { sj_files: [pdfFile("sj.pdf", "t-sj")], packing_list_files: [pdfFile("pl.pdf", "t-pl")] };

        await incomingService.receive(marked.slug, markedBody(markedCtx, marked, files), SYSTEM_ACTOR);
        await incomingService.receive(plain.slug, receiveBody(plainCtx, plain, [{ qty: 100 }], { delivery_note_number: "SJ-01", delivery_note_date: jakartaDate(), ...files }), SYSTEM_ACTOR);

        const titles = (slug: string) => prisma.qCAttachment.findMany({ where: { incoming: { slug } }, select: { title: true }, orderBy: { title: "asc" } });
        expect((await titles(marked.slug)).map((file) => file.title)).toEqual([`Packing List ${marked.incoming_number}`, `Surat Jalan ${marked.incoming_number}`]);
        expect((await titles(plain.slug)).map((file) => file.title)).toEqual(["Packing List SJ-01", "Surat Jalan SJ-01"]);
    });
});

describe("a forged mark is refused (AB32, BR63)", () => {
    test("AB32: an Incoming that stores an SJ number answers 400 QC_STATE_INVALID at delivery_note_number_absent, after the version checks; nothing is saved", async () => {
        const ctx = await seedItemQcContext({ ordered: [100], category: "IMPORT" });
        const incoming = await arrivalWithoutSj(ctx, [100], { delivery_note_date: jakartaDate() });
        await prisma.qCIncoming.update({ where: { slug: incoming.slug }, data: { delivery_note_number: "SJ-01" } });

        await expect(incomingService.receive(incoming.slug, markedBody(ctx, { ...incoming, version: incoming.version - 1 }), SYSTEM_ACTOR))
            .rejects.toMatchObject({ statusCode: 409, code: "STALE_VERSION" });
        await expect(incomingService.receive(incoming.slug, markedBody(ctx, incoming), SYSTEM_ACTOR)).rejects.toMatchObject({
            statusCode: 400, code: "QC_STATE_INVALID", details: [{ path: ["delivery_note_number_absent"], message: "Nomor SJ sudah tersimpan (SJ-01)" }],
        });

        await expectNothingReceived(ctx, incoming.slug, { delivery_note_number: "SJ-01", delivery_note_date: jakartaDate() });
    });

    test.each([
        ["delivery_note_number", { delivery_note_number: "SJ-01" }, QC_SJ_OR_ABSENT_MESSAGE],
        ["delivery_note_date", { delivery_note_date: jakartaDate() }, QC_SJ_DATE_WITH_ABSENT_MESSAGE],
    ] as const)("AB32: a direct service call with the mark and %s answers 422 at the field; nothing is saved", async (field, extra, message) => {
        const ctx = await seedItemQcContext({ ordered: [100], category: "IMPORT" });
        const incoming = await arrivalWithoutSj(ctx, [100]);

        await expect(incomingService.receive(incoming.slug, markedBody(ctx, incoming, extra), SYSTEM_ACTOR))
            .rejects.toMatchObject({ statusCode: 422, details: [{ path: [field], message }] });

        await expectNothingReceived(ctx, incoming.slug);
    });

    test("BR64: a direct service call with the mark and no internal number answers 422 at internal_batch_number; nothing is saved", async () => {
        const ctx = await seedItemQcContext({ ordered: [100], category: "IMPORT" });
        const incoming = await arrivalWithoutSj(ctx, [100]);

        await expect(incomingService.receive(incoming.slug, receiveBody(ctx, incoming, [{ qty: 100 }], { delivery_note_number_absent: true }), SYSTEM_ACTOR))
            .rejects.toMatchObject({ statusCode: 422, details: [{ path: ["internal_batch_number"], message: QC_INTERNAL_BATCH_REQUIRED_MESSAGE }] });

        await expectNothingReceived(ctx, incoming.slug);
    });
});

describe("the number race of a marked receive (AB33, BR59, D14)", () => {
    test("AB33: two Incomings of two POs, one with Tidak ada nomor SJ and one with Tidak ada batch, send one number in parallel: one stores it, the other gets QC_INTERNAL_BATCH_TAKEN", async () => {
        const firstContext = await seedItemQcContext({ ordered: [100], category: "IMPORT" });
        const contexts = [firstContext, await seedItemQcContext({ ordered: [100], category: "IMPORT", base: firstContext })];
        const incomings = [await arrivalWithoutSj(contexts[0]!, [100]), await arrivalWithoutSj(contexts[1]!, [100], { delivery_note_date: jakartaDate() })];
        await prisma.qCIncoming.update({ where: { slug: incomings[1]!.slug }, data: { delivery_note_number: "SJ-02" } });
        const bodies = [
            markedBody(contexts[0]!, incomings[0]!),
            receiveBody(contexts[1]!, incomings[1]!, [{ qty: 100, absent: true }], { internal_batch_number: NUMBER }),
        ];

        const results = await settleUnderHeldLock(
            (tx) => takeNumberLock(tx, NUMBER),
            () => incomings.map((incoming, index) => incomingService.receive(incoming.slug, bodies[index]!, SYSTEM_ACTOR)),
            () => waitUntil(async () => (await waitersOn("advisory")) >= 2, "two receives at the number lock"),
        );

        expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
        const loserIndex = results.findIndex((result) => result.status === "rejected");
        expect((results[loserIndex] as PromiseRejectedResult).reason).toMatchObject(takenError);
        expect((await storedOf(incomings[1 - loserIndex]!.slug)).internal_batch_number).toBe(NUMBER);
        await expectNothingReceived(contexts[loserIndex]!, incomings[loserIndex]!.slug, loserIndex === 0
            ? { delivery_note_number: null, delivery_note_date: null }
            : { delivery_note_number: "SJ-02", delivery_note_date: jakartaDate() });
    });

    test("AB33: two Incomings of one PO: the second gets 409 STALE_VERSION, and QC_INTERNAL_BATCH_TAKEN on a retry with the fresh version", async () => {
        const ctx = await seedItemQcContext({ ordered: [100], category: "IMPORT" });
        const first = await arrivalWithoutSj(ctx, [50], { linked: true });
        const second = await arrivalWithoutSj(ctx, [50], { linked: true });
        const poVersion = (await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: ctx.po.po_id }, select: { version: true } })).version;
        const bodyOf = (incoming: ReceiveVersions, row: ReceiveRow) =>
            receiveBody(ctx, incoming, [row], { delivery_note_number_absent: true, internal_batch_number: NUMBER });

        const results = await settleUnderHeldLock(
            async (tx) => { await tx.$queryRaw`SELECT id FROM purchase_orders WHERE id = ${ctx.po.po_id} FOR UPDATE`; },
            () => [first, second].map((incoming) => incomingService.receive(incoming.slug, bodyOf({ version: incoming.version, po: { version: poVersion } }, { qty: 50 }), SYSTEM_ACTOR)),
            () => waitForLockWaiters(2),
        );

        expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
        const loserIndex = results.findIndex((result) => result.status === "rejected");
        expect((results[loserIndex] as PromiseRejectedResult).reason).toMatchObject({ statusCode: 409, code: "STALE_VERSION" });
        const loser = [first, second][loserIndex]!;
        const freshPo = (await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: ctx.po.po_id }, select: { version: true } })).version;
        await expect(incomingService.receive(loser.slug, bodyOf({ version: loser.version, po: { version: freshPo } }, { qty: 50 }), SYSTEM_ACTOR))
            .rejects.toMatchObject(takenError);
        expect(await storedOf(loser.slug)).toEqual({
            status: "AWAITING_RECEIPT", delivery_note_number: null, delivery_note_date: null, delivery_note_number_internal: false, internal_batch_number: null, lots: [],
        });
        expect(await prisma.purchaseReceipt.count({ where: { po_id: ctx.po.po_id } })).toBe(1);
    });
});

describe("the receive replay with the mark (S11)", () => {
    test("a resend after the replacement of the SJ number replays the stored first answer with the mark; the database keeps the newer SJ; one receipt", async () => {
        const ctx = await seedItemQcContext({ ordered: [100], category: "IMPORT" });
        const incoming = await arrivalWithoutSj(ctx, [100]);
        const body = markedBody(ctx, incoming);
        const first = await incomingService.receive(incoming.slug, body, SYSTEM_ACTOR);
        await changeSupplierBatches(incoming.slug, {
            idempotency_key: crypto.randomUUID(), sj: { expected_delivery_note_number: NUMBER, delivery_note_number: "SJ/XII/778", delivery_note_date: jakartaDate() },
        }, SYSTEM_ACTOR);

        const retry = await incomingService.receive(incoming.slug, body, SYSTEM_ACTOR);

        expect(retry).toEqual({ incoming: first.incoming, replayed: true });
        expect(retry.incoming).toMatchObject({ delivery_note_number: NUMBER, delivery_note_number_internal: true });
        expect(await storedOf(incoming.slug)).toMatchObject({ delivery_note_number: "SJ/XII/778", delivery_note_number_internal: false });
        expect(await prisma.purchaseReceipt.count({ where: { po_id: ctx.po.po_id } })).toBe(1);
    });

    test("one key with a body that differs only in delivery_note_number_absent answers 409 IDEMPOTENCY_CONFLICT, without a second effect", async () => {
        const ctx = await seedItemQcContext({ ordered: [100], category: "IMPORT" });
        const incoming = await arrivalWithoutSj(ctx, [100]);
        const key = crypto.randomUUID();
        const marked = receiveBody(ctx, incoming, [{ qty: 100, absent: true }], { delivery_note_number_absent: true, internal_batch_number: NUMBER, idempotency_key: key });
        await incomingService.receive(incoming.slug, marked, SYSTEM_ACTOR);
        const { delivery_note_number_absent: _mark, ...unmarked } = marked;

        await expect(incomingService.receive(incoming.slug, unmarked, SYSTEM_ACTOR)).rejects.toMatchObject({ statusCode: 409, code: "IDEMPOTENCY_CONFLICT" });

        expect(await prisma.purchaseReceipt.count({ where: { po_id: ctx.po.po_id } })).toBe(1);
        expect(await storedOf(incoming.slug)).toMatchObject({ delivery_note_number: NUMBER, delivery_note_number_internal: true });
    });
});

describe("POST /qc/incoming/:slug/receive with Tidak ada nomor SJ (multipart)", () => {
    /** The multipart form of the receive: the payload part as sent, a Packing List file, and a Surat Jalan file (BR66). */
    const sendMarked = (t: string, slug: string, payload: Record<string, unknown>) => {
        fakeS3Storage();
        const form = new FormData();
        form.append(QC_INCOMING_RECEIVE_PAYLOAD_FIELD, JSON.stringify(payload));
        form.append(QC_INCOMING_RECEIVE_PACKING_LIST_FILES_FIELD, pdfFile("pl.pdf", "route"));
        form.append(QC_INCOMING_RECEIVE_SJ_FILES_FIELD, pdfFile("sj.pdf", "route-sj"));
        return app.request(`${BASE}/${slug}/receive`, { method: "POST", headers: auth(t), body: form });
    };
    const detailsOf = async (response: Response) => ((await response.json()) as { details: Array<{ path: unknown[]; message: string }> }).details;

    test("201 for a valid marked receipt; the answer has the mark", async () => {
        const ctx = await seedItemQcContext({ ordered: [100] });
        const tokens = await routeTokens();
        const incoming = await arrivalWithoutSj(ctx, [100], { kinds: [] });

        const response = await sendMarked(tokens.local, incoming.slug,
            receiveBody(ctx, incoming, [BOXED_ROW], { delivery_note_number_absent: true, internal_batch_number: NUMBER }));

        expect(response.status).toBe(201);
        const parsed = ResponseQCIncomingSchema.safeParse(((await response.json()) as { data: unknown }).data);
        expect(parsed.success).toBe(true);
        expect(parsed.data).toMatchObject({ delivery_note_number: NUMBER, delivery_note_date: jakartaDate(), delivery_note_number_internal: true });
        expect(await prisma.qCAttachment.findMany({ where: { incoming: { slug: incoming.slug } }, select: { document_type: true }, orderBy: { document_type: "asc" } }))
            .toEqual([{ document_type: "DELIVERY_NOTE" }, { document_type: "PACKING_LIST" }]);
        expect((await storedOf(incoming.slug)).lots).toEqual([{ supplier_batch: "B-2411", supplier_batch_internal: false }]);
        expect(await packingLinesOf(incoming.slug)).toEqual([BOXED_LINES]);
        expect(await qcQty(ctx, 0, "HOLD")).toBe(100);
    });

    test.each([
        ["delivery_note_number", { delivery_note_number: "SJ-01" }, QC_SJ_OR_ABSENT_MESSAGE],
        ["delivery_note_date", { delivery_note_date: jakartaDate() }, QC_SJ_DATE_WITH_ABSENT_MESSAGE],
        ["internal_batch_number", { internal_batch_number: undefined }, QC_INTERNAL_BATCH_REQUIRED_MESSAGE],
    ] as const)("422 at %s for a forged mark; nothing is written", async (field, extra, message) => {
        const ctx = await seedItemQcContext({ ordered: [100] });
        const tokens = await routeTokens();
        const incoming = await arrivalWithoutSj(ctx, [100], { kinds: [] });

        const response = await sendMarked(tokens.local, incoming.slug, { ...markedBody(ctx, incoming), ...extra });

        expect(response.status).toBe(422);
        expect(await detailsOf(response)).toEqual([expect.objectContaining({ path: [field], message })]);
        await expectNothingReceived(ctx, incoming.slug);
        expect(await prisma.qCAttachment.count({ where: { incoming: { slug: incoming.slug } } })).toBe(0);
    });

    test("BR67: the activity log labels a marked SJ number as Nomor internal; an unmarked receipt with the same text has no label", async () => {
        const tokens = await routeTokens();
        const markedCtx = await seedItemQcContext({ ordered: [100] });
        const marked = await arrivalWithoutSj(markedCtx, [100], { kinds: [] });
        const plainCtx = await seedItemQcContext({ ordered: [100] });
        const plain = await arrivalWithoutSj(plainCtx, [100], { kinds: [] });
        const plainForm = new FormData();
        plainForm.append(QC_INCOMING_RECEIVE_PAYLOAD_FIELD, JSON.stringify(receiveBody(plainCtx, plain, [{ qty: 100, batch: "B-2411" }], { delivery_note_number: NUMBER, delivery_note_date: jakartaDate() })));
        plainForm.append(QC_INCOMING_RECEIVE_SJ_FILES_FIELD, pdfFile("sj.pdf", "plain-sj"));
        plainForm.append(QC_INCOMING_RECEIVE_PACKING_LIST_FILES_FIELD, pdfFile("pl.pdf", "plain-pl"));

        expect((await sendMarked(tokens.local, marked.slug, markedBody(markedCtx, marked))).status).toBe(201);
        expect((await app.request(`${BASE}/${plain.slug}/receive`, { method: "POST", headers: auth(tokens.local), body: plainForm })).status).toBe(201);

        const logOf = async (slug: string) => (await prisma.loggingActivity.findMany({ where: { description: { contains: slug } }, select: { description: true } }))
            .map((row) => row.description);
        expect(await logOf(marked.slug)).toEqual([expect.stringMatching(new RegExp(`, SJ \\(nomor internal\\) ${NUMBER}$`))]);
        expect(await logOf(plain.slug)).toEqual([expect.stringMatching(new RegExp(`, SJ ${NUMBER}$`))]);
    });

    test("BR67, S02: in act-as with an SJ number of 100 characters, both logs keep the full number; only the marked one has the label", async () => {
        fakeS3Storage();
        const long = NUMBER.padEnd(100, "9");
        const target = "warehouse.team@test.local";
        const actor: RequestUser = { ...SYSTEM_ACTOR, email: target, act: { id: TEST_SUPERADMIN_ID, email: "qc-admin@test.local", sid: crypto.randomUUID() } };
        const markedCtx = await seedItemQcContext({ ordered: [100], category: "IMPORT" });
        const marked = await arrivalWithoutSj(markedCtx, [100]);
        const plainCtx = await seedItemQcContext({ ordered: [100], category: "IMPORT" });
        const plain = await arrivalWithoutSj(plainCtx, [100], { kinds: [] });
        const files = { sj_files: [pdfFile("sj.pdf", "long-sj")], packing_list_files: [pdfFile("pl.pdf", "long-pl")] };
        const received = [
            (await incomingService.receive(marked.slug, markedBody(markedCtx, marked, { internal_batch_number: long }), SYSTEM_ACTOR)).incoming,
            (await incomingService.receive(plain.slug, receiveBody(plainCtx, plain, [{ qty: 100 }], { delivery_note_number: long, delivery_note_date: jakartaDate(), ...files }), SYSTEM_ACTOR)).incoming,
        ];

        for (const incoming of received) await logActivityFor(auditIdentityOf(actor), "CREATE", receiveActivity(incoming, actor));

        const logOf = async (incomingNumber: string) => (await prisma.loggingActivity.findMany({
            where: { email: "qc-admin@test.local", description: { contains: incomingNumber } }, select: { description: true },
        })).map((row) => row.description);
        const [markedLogs, plainLogs] = [await logOf(marked.incoming_number), await logOf(plain.incoming_number)];
        expect(markedLogs).toHaveLength(1);
        expect(plainLogs).toHaveLength(1);
        for (const description of [...markedLogs, ...plainLogs]) {
            expect(description.startsWith(`[act-as ${target}] Received QC Incoming `)).toBe(true);
            expect(description.length).toBeLessThanOrEqual(255);
        }
        expect(markedLogs[0]!.endsWith(`, SJ (nomor internal) ${long}`)).toBe(true);
        expect(plainLogs[0]!.endsWith(`, SJ ${long}`)).toBe(true);
        expect(plainLogs[0]).not.toContain("nomor internal");
    });

    test("BR67, S02: in act-as as a target of 100 characters, both logs keep the Incoming number and the full SJ number; nothing is cut", async () => {
        fakeS3Storage();
        const long = NUMBER.padEnd(100, "9");
        // Account emails allow 100 characters (user.schema.ts).
        const target = `${"w".repeat(89)}@test.local`;
        const actor: RequestUser = { ...SYSTEM_ACTOR, email: target, act: { id: TEST_SUPERADMIN_ID, email: "qc-admin@test.local", sid: crypto.randomUUID() } };
        const markedCtx = await seedItemQcContext({ ordered: [100], category: "IMPORT" });
        const marked = await arrivalWithoutSj(markedCtx, [100]);
        const plainCtx = await seedItemQcContext({ ordered: [100], category: "IMPORT" });
        const plain = await arrivalWithoutSj(plainCtx, [100], { kinds: [] });
        const files = { sj_files: [pdfFile("sj.pdf", "max-sj")], packing_list_files: [pdfFile("pl.pdf", "max-pl")] };
        const received = [
            (await incomingService.receive(marked.slug, markedBody(markedCtx, marked, { internal_batch_number: long }), SYSTEM_ACTOR)).incoming,
            (await incomingService.receive(plain.slug, receiveBody(plainCtx, plain, [{ qty: 100 }], { delivery_note_number: long, delivery_note_date: jakartaDate(), ...files }), SYSTEM_ACTOR)).incoming,
        ];

        for (const incoming of received) await logActivityFor(auditIdentityOf(actor), "CREATE", receiveActivity(incoming, actor));

        const logOf = async (incomingNumber: string) => (await prisma.loggingActivity.findMany({
            where: { email: "qc-admin@test.local", description: { contains: incomingNumber } }, select: { description: true },
        })).map((row) => row.description);
        expect(target).toHaveLength(100);
        expect(await logOf(marked.incoming_number)).toEqual([`[act-as ${target}] ${marked.incoming_number} SJ (nomor internal) ${long}`]);
        expect(await logOf(plain.incoming_number)).toEqual([`[act-as ${target}] ${plain.incoming_number} SJ ${long}`]);
        for (const description of [...await logOf(marked.incoming_number), ...await logOf(plain.incoming_number)]) {
            expect(description.length).toBeLessThanOrEqual(255);
            expect(description.endsWith("...")).toBe(false);
        }
    });

    test("400 QC_STATE_INVALID for an Incoming that stores an SJ number; nothing is written", async () => {
        const ctx = await seedItemQcContext({ ordered: [100] });
        const tokens = await routeTokens();
        const incoming = await arrivalWithoutSj(ctx, [100], { delivery_note_date: jakartaDate(), kinds: [] });
        await prisma.qCIncoming.update({ where: { slug: incoming.slug }, data: { delivery_note_number: "SJ-01" } });

        const response = await sendMarked(tokens.local, incoming.slug, markedBody(ctx, incoming));

        expect(response.status).toBe(400);
        const body = (await response.json()) as { code: string; details: unknown };
        expect(body).toMatchObject({ code: "QC_STATE_INVALID", details: [{ path: ["delivery_note_number_absent"], message: "Nomor SJ sudah tersimpan (SJ-01)" }] });
        await expectNothingReceived(ctx, incoming.slug, { delivery_note_number: "SJ-01", delivery_note_date: jakartaDate() });
        expect(await prisma.qCAttachment.count({ where: { incoming: { slug: incoming.slug } } })).toBe(0);
    });
});

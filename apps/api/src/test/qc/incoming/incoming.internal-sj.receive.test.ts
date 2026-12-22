import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import {
    QC_INCOMING_RECEIVE_PACKING_LIST_FILES_FIELD,
    QC_INCOMING_RECEIVE_PAYLOAD_FIELD,
    QC_INTERNAL_BATCH_REQUIRED_MESSAGE,
    QC_SJ_DATE_WITH_ABSENT_MESSAGE,
    QC_SJ_OR_ABSENT_MESSAGE,
    ResponseQCIncomingSchema,
} from "@erp/shared/qc/incoming/incoming.schema";
import app from "../../../app.js";
import prisma from "../../../config/prisma.js";
import * as incomingService from "../../../modules/application/qc/incoming/incoming.service.js";
import { internalBatchHead, suggestInternalBatch } from "../../../modules/application/qc/incoming/internal/incoming-internal-batch.shared.js";
import { waitForLockWaiters, waitUntil } from "../../fixtures/race.js";
import { attachReceiveDocuments } from "../qc.fixture.js";
import {
    balanceOf,
    cleanupQcIncoming,
    createInput,
    fakeS3Storage,
    jakartaDate,
    jakartaPeriod,
    pdfFile,
    seedQcContext,
    SYSTEM_ACTOR,
    type QcContext,
} from "./incoming.fixture.js";
import { settleUnderHeldLock, takeNumberLock, waitersOn } from "./incoming.internal-batch.fixture.js";
import { auth, BASE, routeTokens } from "./incoming.routes.fixture.js";

// Terima Fisik with "Tidak ada nomor SJ" (final-decision BR63–BR67, api.md → Goods without an SJ number, flow.md → SJ number of goods
// without a Surat Jalan, plan T7 and N2). AC89–AC94, AB32, AB33.
beforeEach(cleanupQcIncoming);
afterEach(cleanupQcIncoming);

const HEAD = internalBatchHead("IMPORT", jakartaDate());
const NUMBER = `${HEAD}005`;

type Row = { index?: number; qty: number; batch?: string; absent?: true };
type Versions = { version: number; po: { version: number } };
type Extra = {
    sj_number_absent?: true; internal_batch_number?: string; sj_number?: string; sj_date?: string; idempotency_key?: string;
    received_on?: string; sj_files?: File[]; packing_list_files?: File[];
};

/**
 * A LEGACY arrival (no shipment) of one PO without an SJ number. It keeps the stored SJ date, when given, and has the files of `kinds`:
 * a Packing List by default, no Surat Jalan file (BR66).
 */
const arrivalWithoutSj = async (
    ctx: QcContext, sjQty: number[], over: { sj_date?: string | null; kinds?: Array<"PACKING_LIST" | "SURAT_JALAN"> } = {},
) => {
    const { incoming } = await incomingService.create(createInput(ctx, {
        expected_po_version: (await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: ctx.po.po_id }, select: { version: true } })).version,
        items: sjQty.map((qty, index) => ({ po_item_slug: ctx.po.po_item_slugs[index]!, sj_qty: qty })),
    }), SYSTEM_ACTOR);
    // Before the receipt the SJ data can change (data.md I23).
    const sjDate = over.sj_date ?? null;
    await prisma.qCIncoming.update({
        where: { slug: incoming.slug },
        data: { sj_number: null, sj_date: sjDate === null ? null : new Date(`${sjDate}T00:00:00.000Z`) },
    });
    const kinds = over.kinds ?? ["PACKING_LIST"];
    if (kinds.length > 0) await attachReceiveDocuments(incoming.slug, kinds);
    return incoming;
};

const receiveBody = (ctx: QcContext, incoming: Versions, rows: Row[], extra: Extra = {}) => {
    const { idempotency_key, received_on, ...rest } = extra;
    return {
        expected_version: incoming.version,
        expected_po_version: incoming.po.version,
        idempotency_key: idempotency_key ?? crypto.randomUUID(),
        received_on: received_on ?? jakartaDate(),
        ...rest,
        items: rows.map((row) => ({
            po_item_slug: ctx.po.po_item_slugs[row.index ?? 0]!,
            received_qty: row.qty,
            ...(row.batch !== undefined && { supplier_batch: row.batch }),
            ...(row.absent && { supplier_batch_absent: true as const }),
        })),
    };
};

/** The marked receive of AC89: one line with the supplier batch B-2411 and "Tidak ada nomor SJ" with the internal number. */
const markedBody = (ctx: QcContext, incoming: Versions, extra: Extra = {}) =>
    receiveBody(ctx, incoming, [{ qty: 100, batch: "B-2411" }], { sj_number_absent: true, internal_batch_number: NUMBER, ...extra });

/** The SJ data, the number, and the lots of an Incoming, in lot code order. */
const storedOf = async (slug: string) => {
    const row = await prisma.qCIncoming.findUniqueOrThrow({
        where: { slug },
        select: {
            status: true, sj_number: true, sj_date: true, sj_number_internal: true, internal_batch_number: true,
            lots: { select: { supplier_batch: true, supplier_batch_internal: true }, orderBy: { lot_code: "asc" } },
        },
    });
    return { ...row, sj_date: row.sj_date ? row.sj_date.toISOString().slice(0, 10) : null };
};

/** Nothing of a refused receive exists: no lot, receipt, HOLD stock, or number; the Incoming still waits with its stored SJ data. */
const expectNothingReceived = async (ctx: QcContext, slug: string, sj: { sj_number: string | null; sj_date: string | null } = { sj_number: null, sj_date: null }) => {
    expect(await storedOf(slug)).toEqual({ status: "AWAITING_RECEIPT", ...sj, sj_number_internal: false, internal_batch_number: null, lots: [] });
    expect(await prisma.purchaseReceipt.count({ where: { po_id: ctx.po.po_id } })).toBe(0);
    expect(await balanceOf(ctx.po.rm_ids[0]!, ctx.qcWarehouse.id, "HOLD", jakartaPeriod())).toBeNull();
};

const takenError = { statusCode: 400, code: "QC_INTERNAL_BATCH_TAKEN", details: [{ path: ["internal_batch_number"], message: `Nomor ${NUMBER} sudah dipakai` }] };

describe("Terima Fisik with Tidak ada nomor SJ (BR63–BR66)", () => {
    test("AC89: without an SJ file, the Incoming gets the internal number as SJ number and Tanggal terima as SJ date; the lot B-2411 is HOLD in Gudang QC", async () => {
        const ctx = await seedQcContext({ ordered: [100], category: "IMPORT" });
        const incoming = await arrivalWithoutSj(ctx, [100]);

        const { incoming: received } = await incomingService.receive(incoming.slug, markedBody(ctx, incoming), SYSTEM_ACTOR);

        expect(received).toMatchObject({ status: "QUANTITY_CHECK", sj_number: NUMBER, sj_date: jakartaDate(), sj_number_internal: true });
        expect(ResponseQCIncomingSchema.safeParse(received).success).toBe(true);
        expect(await storedOf(incoming.slug)).toEqual({
            status: "QUANTITY_CHECK", sj_number: NUMBER, sj_date: jakartaDate(), sj_number_internal: true, internal_batch_number: NUMBER,
            lots: [{ supplier_batch: "B-2411", supplier_batch_internal: false }],
        });
        expect(await balanceOf(ctx.po.rm_ids[0]!, ctx.qcWarehouse.id, "HOLD", jakartaPeriod())).toBe(100);
        expect(await prisma.qCAttachment.count({ where: { incoming: { slug: incoming.slug }, document_type: "SURAT_JALAN" } })).toBe(0);
    });

    test("AC90: with a Tidak ada batch line, the SJ number and the lot batch are both the internal number; the next suggestion of the head is 006", async () => {
        const ctx = await seedQcContext({ ordered: [100, 50], category: "IMPORT" });
        const incoming = await arrivalWithoutSj(ctx, [100, 50]);

        await incomingService.receive(incoming.slug, receiveBody(ctx, incoming, [
            { index: 0, qty: 100, batch: "B-2411" },
            { index: 1, qty: 50, absent: true },
        ], { sj_number_absent: true, internal_batch_number: NUMBER }), SYSTEM_ACTOR);

        expect(await storedOf(incoming.slug)).toMatchObject({
            sj_number: NUMBER, sj_number_internal: true, internal_batch_number: NUMBER,
            lots: [{ supplier_batch: "B-2411", supplier_batch_internal: false }, { supplier_batch: NUMBER, supplier_batch_internal: true }],
        });
        expect(await suggestInternalBatch(prisma, HEAD)).toBe(`${HEAD}006`);
    });

    test("AC91: without a Packing List file the receive answers 400 QC_PACKING_LIST_REQUIRED, and nothing is saved", async () => {
        const ctx = await seedQcContext({ ordered: [100], category: "IMPORT" });
        const incoming = await arrivalWithoutSj(ctx, [100], { kinds: [] });

        await expect(incomingService.receive(incoming.slug, markedBody(ctx, incoming), SYSTEM_ACTOR)).rejects.toMatchObject({
            statusCode: 400, code: "QC_PACKING_LIST_REQUIRED", details: [{ path: ["packing_list_files"], message: "File Packing List wajib dilampirkan" }],
        });

        await expectNothingReceived(ctx, incoming.slug);
    });

    test("AC93: a number that another Incoming stores answers 400 QC_INTERNAL_BATCH_TAKEN at the field, and nothing is saved", async () => {
        const owner = await seedQcContext({ ordered: [100], category: "IMPORT" });
        const ownerIncoming = await arrivalWithoutSj(owner, [100]);
        await incomingService.receive(ownerIncoming.slug, markedBody(owner, ownerIncoming), SYSTEM_ACTOR);
        const ctx = await seedQcContext({ ordered: [100], category: "IMPORT" });
        const incoming = await arrivalWithoutSj(ctx, [100]);

        await expect(incomingService.receive(incoming.slug, markedBody(ctx, incoming), SYSTEM_ACTOR)).rejects.toMatchObject(takenError);

        await expectNothingReceived(ctx, incoming.slug);
    });

    test("AC94: a stored SJ date stays; a receive date before it is still refused with STOCK_DATE_INVALID", async () => {
        const ctx = await seedQcContext({ ordered: [100], category: "IMPORT" });
        const incoming = await arrivalWithoutSj(ctx, [100], { sj_date: jakartaDate(-2) });

        await expect(incomingService.receive(incoming.slug, markedBody(ctx, incoming, { received_on: jakartaDate(-3) }), SYSTEM_ACTOR))
            .rejects.toMatchObject({ statusCode: 400, code: "STOCK_DATE_INVALID" });
        await expectNothingReceived(ctx, incoming.slug, { sj_number: null, sj_date: jakartaDate(-2) });
        await incomingService.receive(incoming.slug, markedBody(ctx, incoming), SYSTEM_ACTOR);

        expect(await storedOf(incoming.slug)).toMatchObject({ sj_number: NUMBER, sj_date: jakartaDate(-2), sj_number_internal: true });
    });

    test("I22: a typed SJ number equal to the internal number without the mark stores no mark", async () => {
        const ctx = await seedQcContext({ ordered: [100], category: "IMPORT" });
        const incoming = await arrivalWithoutSj(ctx, [100], { kinds: ["PACKING_LIST", "SURAT_JALAN"] });

        const { incoming: received } = await incomingService.receive(incoming.slug, receiveBody(ctx, incoming, [{ qty: 100, absent: true }], {
            internal_batch_number: NUMBER, sj_number: NUMBER, sj_date: jakartaDate(),
        }), SYSTEM_ACTOR);

        expect(received).toMatchObject({ sj_number: NUMBER, sj_number_internal: false });
        expect(await storedOf(incoming.slug)).toMatchObject({ sj_number: NUMBER, sj_number_internal: false, internal_batch_number: NUMBER });
    });

    test("BR66: without the mark the Surat Jalan file stays required", async () => {
        const ctx = await seedQcContext({ ordered: [100], category: "IMPORT" });
        const incoming = await arrivalWithoutSj(ctx, [100]);

        await expect(incomingService.receive(incoming.slug, receiveBody(ctx, incoming, [{ qty: 100 }], { sj_number: "SJ-01", sj_date: jakartaDate() }), SYSTEM_ACTOR))
            .rejects.toMatchObject({ statusCode: 400, code: "QC_SJ_REQUIRED", details: [{ path: ["sj_files"] }] });

        await expectNothingReceived(ctx, incoming.slug);
    });

    test("api.md: a file that a marked receive stores has the Incoming number in its title; an unmarked receive keeps the SJ number", async () => {
        fakeS3Storage();
        const markedCtx = await seedQcContext({ ordered: [100], category: "IMPORT" });
        const marked = await arrivalWithoutSj(markedCtx, [100], { kinds: [] });
        const plainCtx = await seedQcContext({ ordered: [100], category: "IMPORT" });
        const plain = await arrivalWithoutSj(plainCtx, [100], { kinds: [] });
        const files = { sj_files: [pdfFile("sj.pdf", "t-sj")], packing_list_files: [pdfFile("pl.pdf", "t-pl")] };

        await incomingService.receive(marked.slug, markedBody(markedCtx, marked, files), SYSTEM_ACTOR);
        await incomingService.receive(plain.slug, receiveBody(plainCtx, plain, [{ qty: 100 }], { sj_number: "SJ-01", sj_date: jakartaDate(), ...files }), SYSTEM_ACTOR);

        const titles = (slug: string) => prisma.qCAttachment.findMany({ where: { incoming: { slug } }, select: { title: true }, orderBy: { title: "asc" } });
        expect((await titles(marked.slug)).map((file) => file.title)).toEqual([`Packing List ${marked.incoming_number}`, `Surat Jalan ${marked.incoming_number}`]);
        expect((await titles(plain.slug)).map((file) => file.title)).toEqual(["Packing List SJ-01", "Surat Jalan SJ-01"]);
    });
});

describe("a forged mark is refused (AB32, BR63)", () => {
    test("AB32: an Incoming that stores an SJ number answers 400 QC_STATE_INVALID at sj_number_absent, after the version checks; nothing is saved", async () => {
        const ctx = await seedQcContext({ ordered: [100], category: "IMPORT" });
        const incoming = await arrivalWithoutSj(ctx, [100], { sj_date: jakartaDate() });
        await prisma.qCIncoming.update({ where: { slug: incoming.slug }, data: { sj_number: "SJ-01" } });

        await expect(incomingService.receive(incoming.slug, markedBody(ctx, { ...incoming, version: incoming.version - 1 }), SYSTEM_ACTOR))
            .rejects.toMatchObject({ statusCode: 409, code: "STALE_VERSION" });
        await expect(incomingService.receive(incoming.slug, markedBody(ctx, incoming), SYSTEM_ACTOR)).rejects.toMatchObject({
            statusCode: 400, code: "QC_STATE_INVALID", details: [{ path: ["sj_number_absent"], message: "Nomor SJ sudah tersimpan (SJ-01)" }],
        });

        await expectNothingReceived(ctx, incoming.slug, { sj_number: "SJ-01", sj_date: jakartaDate() });
    });

    test.each([
        ["sj_number", { sj_number: "SJ-01" }, QC_SJ_OR_ABSENT_MESSAGE],
        ["sj_date", { sj_date: jakartaDate() }, QC_SJ_DATE_WITH_ABSENT_MESSAGE],
    ] as const)("AB32: a direct service call with the mark and %s answers 422 at the field; nothing is saved", async (field, extra, message) => {
        const ctx = await seedQcContext({ ordered: [100], category: "IMPORT" });
        const incoming = await arrivalWithoutSj(ctx, [100]);

        await expect(incomingService.receive(incoming.slug, markedBody(ctx, incoming, extra), SYSTEM_ACTOR))
            .rejects.toMatchObject({ statusCode: 422, details: [{ path: [field], message }] });

        await expectNothingReceived(ctx, incoming.slug);
    });

    test("BR64: a direct service call with the mark and no internal number answers 422 at internal_batch_number; nothing is saved", async () => {
        const ctx = await seedQcContext({ ordered: [100], category: "IMPORT" });
        const incoming = await arrivalWithoutSj(ctx, [100]);

        await expect(incomingService.receive(incoming.slug, receiveBody(ctx, incoming, [{ qty: 100 }], { sj_number_absent: true }), SYSTEM_ACTOR))
            .rejects.toMatchObject({ statusCode: 422, details: [{ path: ["internal_batch_number"], message: QC_INTERNAL_BATCH_REQUIRED_MESSAGE }] });

        await expectNothingReceived(ctx, incoming.slug);
    });
});

describe("the number race of a marked receive (AB33, BR59, D14)", () => {
    test("AB33: two Incomings of two POs, one with Tidak ada nomor SJ and one with Tidak ada batch, send one number in parallel: one stores it, the other gets QC_INTERNAL_BATCH_TAKEN", async () => {
        const contexts = [await seedQcContext({ ordered: [100], category: "IMPORT" }), await seedQcContext({ ordered: [100], category: "IMPORT" })];
        const incomings = [await arrivalWithoutSj(contexts[0]!, [100]), await arrivalWithoutSj(contexts[1]!, [100], { sj_date: jakartaDate() })];
        await prisma.qCIncoming.update({ where: { slug: incomings[1]!.slug }, data: { sj_number: "SJ-02" } });
        await attachReceiveDocuments(incomings[1]!.slug, ["SURAT_JALAN"]);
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
            ? { sj_number: null, sj_date: null }
            : { sj_number: "SJ-02", sj_date: jakartaDate() });
    });

    test("AB33: two Incomings of one PO: the second gets 409 STALE_VERSION, and QC_INTERNAL_BATCH_TAKEN on a retry with the fresh version", async () => {
        const ctx = await seedQcContext({ ordered: [100], category: "IMPORT" });
        const first = await arrivalWithoutSj(ctx, [50]);
        const second = await arrivalWithoutSj(ctx, [50]);
        const poVersion = (await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: ctx.po.po_id }, select: { version: true } })).version;
        const bodyOf = (incoming: Versions, row: Row) =>
            receiveBody(ctx, incoming, [row], { sj_number_absent: true, internal_batch_number: NUMBER });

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
            status: "AWAITING_RECEIPT", sj_number: null, sj_date: null, sj_number_internal: false, internal_batch_number: null, lots: [],
        });
        expect(await prisma.purchaseReceipt.count({ where: { po_id: ctx.po.po_id } })).toBe(1);
    });
});

describe("the receive replay with the mark (S11)", () => {
    test("a resend replays the stored first answer with the mark; one receipt", async () => {
        const ctx = await seedQcContext({ ordered: [100], category: "IMPORT" });
        const incoming = await arrivalWithoutSj(ctx, [100]);
        const body = markedBody(ctx, incoming);
        const first = await incomingService.receive(incoming.slug, body, SYSTEM_ACTOR);

        const retry = await incomingService.receive(incoming.slug, body, SYSTEM_ACTOR);

        expect(retry).toEqual({ incoming: first.incoming, replayed: true });
        expect(retry.incoming.sj_number_internal).toBe(true);
        expect(await prisma.purchaseReceipt.count({ where: { po_id: ctx.po.po_id } })).toBe(1);
    });

    test("one key with a body that differs only in sj_number_absent answers 409 IDEMPOTENCY_CONFLICT, without a second effect", async () => {
        const ctx = await seedQcContext({ ordered: [100], category: "IMPORT" });
        const incoming = await arrivalWithoutSj(ctx, [100]);
        const key = crypto.randomUUID();
        const marked = receiveBody(ctx, incoming, [{ qty: 100, absent: true }], { sj_number_absent: true, internal_batch_number: NUMBER, idempotency_key: key });
        await incomingService.receive(incoming.slug, marked, SYSTEM_ACTOR);
        const { sj_number_absent: _mark, ...unmarked } = marked;

        await expect(incomingService.receive(incoming.slug, unmarked, SYSTEM_ACTOR)).rejects.toMatchObject({ statusCode: 409, code: "IDEMPOTENCY_CONFLICT" });

        expect(await prisma.purchaseReceipt.count({ where: { po_id: ctx.po.po_id } })).toBe(1);
        expect(await storedOf(incoming.slug)).toMatchObject({ sj_number: NUMBER, sj_number_internal: true });
    });
});

describe("POST /qc/incoming/:slug/receive with Tidak ada nomor SJ (multipart)", () => {
    /** The multipart form of the receive: the payload part as sent, a Packing List file, and no Surat Jalan file (BR66). */
    const sendMarked = (t: string, slug: string, payload: Record<string, unknown>) => {
        fakeS3Storage();
        const form = new FormData();
        form.append(QC_INCOMING_RECEIVE_PAYLOAD_FIELD, JSON.stringify(payload));
        form.append(QC_INCOMING_RECEIVE_PACKING_LIST_FILES_FIELD, pdfFile("pl.pdf", "route"));
        return app.request(`${BASE}/${slug}/receive`, { method: "POST", headers: auth(t), body: form });
    };
    const detailsOf = async (response: Response) => ((await response.json()) as { details: Array<{ path: unknown[]; message: string }> }).details;

    test("201 for a valid marked receipt; the answer has the mark", async () => {
        const ctx = await seedQcContext({ ordered: [100] });
        const tokens = await routeTokens();
        const incoming = await arrivalWithoutSj(ctx, [100], { kinds: [] });

        const response = await sendMarked(tokens.local, incoming.slug, markedBody(ctx, incoming));

        expect(response.status).toBe(201);
        const parsed = ResponseQCIncomingSchema.safeParse(((await response.json()) as { data: unknown }).data);
        expect(parsed.success).toBe(true);
        expect(parsed.data).toMatchObject({ sj_number: NUMBER, sj_date: jakartaDate(), sj_number_internal: true });
        expect(await prisma.qCAttachment.findMany({ where: { incoming: { slug: incoming.slug } }, select: { document_type: true } }))
            .toEqual([{ document_type: "PACKING_LIST" }]);
    });

    test.each([
        ["sj_number", { sj_number: "SJ-01" }, QC_SJ_OR_ABSENT_MESSAGE],
        ["sj_date", { sj_date: jakartaDate() }, QC_SJ_DATE_WITH_ABSENT_MESSAGE],
        ["internal_batch_number", { internal_batch_number: undefined }, QC_INTERNAL_BATCH_REQUIRED_MESSAGE],
    ] as const)("422 at %s for a forged mark; nothing is written", async (field, extra, message) => {
        const ctx = await seedQcContext({ ordered: [100] });
        const tokens = await routeTokens();
        const incoming = await arrivalWithoutSj(ctx, [100], { kinds: [] });

        const response = await sendMarked(tokens.local, incoming.slug, { ...markedBody(ctx, incoming), ...extra });

        expect(response.status).toBe(422);
        expect(await detailsOf(response)).toEqual([expect.objectContaining({ path: [field], message })]);
        await expectNothingReceived(ctx, incoming.slug);
        expect(await prisma.qCAttachment.count({ where: { incoming: { slug: incoming.slug } } })).toBe(0);
    });

    test("400 QC_STATE_INVALID for an Incoming that stores an SJ number; nothing is written", async () => {
        const ctx = await seedQcContext({ ordered: [100] });
        const tokens = await routeTokens();
        const incoming = await arrivalWithoutSj(ctx, [100], { sj_date: jakartaDate(), kinds: [] });
        await prisma.qCIncoming.update({ where: { slug: incoming.slug }, data: { sj_number: "SJ-01" } });

        const response = await sendMarked(tokens.local, incoming.slug, markedBody(ctx, incoming));

        expect(response.status).toBe(400);
        const body = (await response.json()) as { code: string; details: unknown };
        expect(body).toMatchObject({ code: "QC_STATE_INVALID", details: [{ path: ["sj_number_absent"], message: "Nomor SJ sudah tersimpan (SJ-01)" }] });
        await expectNothingReceived(ctx, incoming.slug, { sj_number: "SJ-01", sj_date: jakartaDate() });
        expect(await prisma.qCAttachment.count({ where: { incoming: { slug: incoming.slug } } })).toBe(0);
    });
});

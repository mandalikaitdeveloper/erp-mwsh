import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeEach, describe, expect, mock, setSystemTime, spyOn, test } from "bun:test";
import { ResponseItemStockConditionAttachmentUploadSchema } from "@erp/shared/warehouse/item-stock/condition/condition-attachment.schema";
import prisma from "../../../../config/prisma.js";
import { DOCUMENT_FILE_MAX_BYTES } from "../../../../lib/document-file.js";
import * as s3Lib from "../../../../lib/s3.js";
import { create, uploadAttachment } from "../../../../modules/application/warehouse/item-stock/condition/condition.service.js";
import {
    GFG_SLUG,
    PDF_BYTES,
    PNG_BYTES,
    REJECT_ACTOR,
    attachmentFile,
    attachmentRowData,
    attachmentsOf,
    balanceQty,
    cleanupRejects,
    documentIdOf,
    movementsOf,
    newRejectFixture,
    rejectBody,
    seedAttachmentRows,
    settle,
    waitUntilLockWaiters,
    type RejectFixture,
} from "./condition.fixture.js";

// Service tests of the FG reject attachment upload (api.md → Behavior rules, Attachments; flow.md → Attachment flow; README AC97,
// AB23). S3 is external IO, so `putObject` and `deleteObject` are spies (never a real bucket). Each assertion reads the
// document, attachment, movement, and balance rows back from the tables (T07).

const SYSTEM_NOW = new Date("2026-12-02T03:00:00Z");
const putSpy = spyOn(s3Lib, "putObject").mockImplementation(async () => {});
const deleteSpy = spyOn(s3Lib, "deleteObject").mockImplementation(async () => {});

let fixture: RejectFixture;
let documentSlug: string;
let documentId: string;

const uploadInput = (over: { title?: string; idempotency_key?: string } = {}) => ({
    title: "Foto kemasan",
    idempotency_key: randomUUID(),
    ...over,
});

beforeEach(async () => {
    setSystemTime(SYSTEM_NOW);
    putSpy.mockClear();
    deleteSpy.mockClear();
    fixture = await newRejectFixture();
    documentSlug = (await create(rejectBody(fixture), REJECT_ACTOR)).document.slug;
    documentId = await documentIdOf(documentSlug);
});

afterEach(() => {
    setSystemTime();
});

afterAll(async () => {
    await cleanupRejects();
    mock.restore();
});

describe("reject attachment upload: storage and rows (AC97, service part)", () => {
    test("AC97: a PDF stores one row, calls putObject once under the document prefix, and returns no file key", async () => {
        const result = await uploadAttachment(documentSlug, uploadInput(), attachmentFile("lampiran-kemasan.pdf", PDF_BYTES), REJECT_ACTOR);

        expect(result.replayed).toBe(false);
        expect(ResponseItemStockConditionAttachmentUploadSchema.safeParse(result).success).toBe(true);
        expect(result.attachment).toMatchObject({
            title: "Foto kemasan",
            original_name: "lampiran-kemasan.pdf",
            mime_type: "application/pdf",
            size_bytes: PDF_BYTES.length,
            uploaded_by: REJECT_ACTOR.email,
        });
        expect(result.attachment).not.toHaveProperty("file_key");
        const rows = await attachmentsOf(documentId);
        expect(rows).toHaveLength(1);
        expect(rows[0]!.file_key).toMatch(new RegExp(`^item-stock/reject/${documentId}/[0-9a-f-]+\\.pdf$`));
        expect(putSpy).toHaveBeenCalledTimes(1);
        expect(putSpy.mock.calls[0]).toEqual([rows[0]!.file_key, expect.any(Buffer), "application/pdf"]);
    });

    test("an upload does not change the document version, the movements, or the balances", async () => {
        await uploadAttachment(documentSlug, uploadInput(), attachmentFile("lampiran.pdf", PDF_BYTES), REJECT_ACTOR);

        const document = await prisma.itemStockConditionDocument.findUniqueOrThrow({ where: { id: documentId }, select: { version: true, status: true } });
        expect(document).toEqual({ version: 1, status: "POSTED" });
        expect(await movementsOf(documentId)).toHaveLength(2);
        expect(await balanceQty(fixture.fgId, GFG_SLUG, "GOOD")).toBe(6);
        expect(await balanceQty(fixture.fgId, GFG_SLUG, "REJECT")).toBe(4);
    });

    test("an unknown document slug answers 404 and calls no S3 function", async () => {
        await expect(uploadAttachment("icd-unknown", uploadInput(), attachmentFile("a.pdf", PDF_BYTES), REJECT_ACTOR)).rejects.toMatchObject({
            statusCode: 404,
            code: "STOCK_DOCUMENT_NOT_FOUND",
        });
        expect(putSpy).not.toHaveBeenCalled();
    });
});

describe("reject attachment upload: file checks before S3 (AB23, AC97)", () => {
    test("PNG bytes sent as a .jpg answer 400 DOCUMENT_FILE_INVALID before S3 (L402)", async () => {
        await expect(uploadAttachment(documentSlug, uploadInput(), attachmentFile("foto.jpg", PNG_BYTES), REJECT_ACTOR)).rejects.toMatchObject({
            statusCode: 400,
            code: "DOCUMENT_FILE_INVALID",
        });
        expect(putSpy).not.toHaveBeenCalled();
        expect(await attachmentsOf(documentId)).toHaveLength(0);
    });

    test("a file with an unknown extension answers 400 DOCUMENT_FILE_INVALID before S3 (L402)", async () => {
        await expect(uploadAttachment(documentSlug, uploadInput(), attachmentFile("lampiran.xyz", PDF_BYTES), REJECT_ACTOR)).rejects.toMatchObject({
            statusCode: 400,
            code: "DOCUMENT_FILE_INVALID",
        });
        expect(putSpy).not.toHaveBeenCalled();
    });

    test("an empty file answers 400 DOCUMENT_FILE_INVALID before S3", async () => {
        await expect(uploadAttachment(documentSlug, uploadInput(), attachmentFile("kosong.pdf", Buffer.alloc(0), "application/pdf"), REJECT_ACTOR)).rejects.toMatchObject({
            statusCode: 400,
            code: "DOCUMENT_FILE_INVALID",
        });
        expect(putSpy).not.toHaveBeenCalled();
    });

    test("a file above 50 MiB answers 413 DOCUMENT_FILE_TOO_LARGE before S3", async () => {
        const tooLarge = attachmentFile("besar.pdf", Buffer.alloc(DOCUMENT_FILE_MAX_BYTES + 1), "application/pdf");

        await expect(uploadAttachment(documentSlug, uploadInput(), tooLarge, REJECT_ACTOR)).rejects.toMatchObject({
            statusCode: 413,
            code: "DOCUMENT_FILE_TOO_LARGE",
        });
        expect(putSpy).not.toHaveBeenCalled();
    });
});

describe("reject attachment upload: idempotency (S11, api.md → Attachments)", () => {
    test("the same key and the same payload return the first row with replayed true and no second putObject", async () => {
        const input = uploadInput();
        const first = await uploadAttachment(documentSlug, input, attachmentFile("a.pdf", PDF_BYTES), REJECT_ACTOR);
        const second = await uploadAttachment(documentSlug, input, attachmentFile("a.pdf", PDF_BYTES), REJECT_ACTOR);

        expect(first.replayed).toBe(false);
        expect(second.replayed).toBe(true);
        expect(second.attachment.slug).toBe(first.attachment.slug);
        expect(putSpy).toHaveBeenCalledTimes(1);
        expect(await attachmentsOf(documentId)).toHaveLength(1);
    });

    test("the same key with another title answers 409 IDEMPOTENCY_CONFLICT and writes nothing", async () => {
        const input = uploadInput();
        await uploadAttachment(documentSlug, input, attachmentFile("a.pdf", PDF_BYTES), REJECT_ACTOR);

        await expect(uploadAttachment(documentSlug, { ...input, title: "Judul lain" }, attachmentFile("a.pdf", PDF_BYTES), REJECT_ACTOR)).rejects.toMatchObject({
            statusCode: 409,
            code: "IDEMPOTENCY_CONFLICT",
        });
        expect(putSpy).toHaveBeenCalledTimes(1);
        expect(await attachmentsOf(documentId)).toHaveLength(1);
    });
});

describe("reject attachment upload: failure after the put (L233)", () => {
    test("a failed row insert deletes the object of this request once and stores no row", async () => {
        // A title of 121 characters passes the service and fails the column limit of 120 in Postgres.
        const longTitle = "x".repeat(121);

        await expect(uploadAttachment(documentSlug, uploadInput({ title: longTitle }), attachmentFile("a.pdf", PDF_BYTES), REJECT_ACTOR)).rejects.toThrow();

        expect(putSpy).toHaveBeenCalledTimes(1);
        expect(deleteSpy).toHaveBeenCalledTimes(1);
        expect(deleteSpy.mock.calls[0]![0]).toBe(putSpy.mock.calls[0]![0]);
        expect(await attachmentsOf(documentId)).toHaveLength(0);
    });
});

describe("reject attachment upload: cap of 30 files (AB23, api.md → Attachments)", () => {
    test("the 31st file answers 400 DOCUMENT_LIMIT_REACHED before S3 when the count is already 30", async () => {
        await seedAttachmentRows(documentId, 30);

        await expect(uploadAttachment(documentSlug, uploadInput(), attachmentFile("a.pdf", PDF_BYTES), REJECT_ACTOR)).rejects.toMatchObject({
            statusCode: 400,
            code: "DOCUMENT_LIMIT_REACHED",
        });
        expect(putSpy).not.toHaveBeenCalled();
        expect(await attachmentsOf(documentId)).toHaveLength(30);
    });

    test("the 31st file: the locked count refuses it and deleteObject removes its object (L381)", async () => {
        await seedAttachmentRows(documentId, 29);
        // The holder inserts the 30th row and holds the document lock. The upload pre-check reads 29 committed rows.
        let release: () => void = () => undefined;
        const released = new Promise<void>((resolve) => {
            release = resolve;
        });
        let inserted: () => void = () => undefined;
        const isInserted = new Promise<void>((resolve) => {
            inserted = resolve;
        });
        const holder = prisma.$transaction(async (tx) => {
            await tx.$queryRaw`SELECT id FROM item_stock_condition_documents WHERE id = ${documentId}::uuid FOR UPDATE`;
            await tx.itemStockDocumentAttachment.create({ data: attachmentRowData(documentId, 29) });
            inserted();
            await released;
        });
        await isInserted;

        const pending = settle(uploadAttachment(documentSlug, uploadInput(), attachmentFile("a.pdf", PDF_BYTES), REJECT_ACTOR));
        try {
            await waitUntilLockWaiters(1);
        } finally {
            release();
            await holder;
        }
        const outcome = await pending;

        expect(outcome).toMatchObject({ ok: false, error: { statusCode: 400, code: "DOCUMENT_LIMIT_REACHED" } });
        expect(putSpy).toHaveBeenCalledTimes(1);
        expect(deleteSpy).toHaveBeenCalledTimes(1);
        expect(deleteSpy.mock.calls[0]![0]).toBe(putSpy.mock.calls[0]![0]);
        expect(await attachmentsOf(documentId)).toHaveLength(30);
    });
});

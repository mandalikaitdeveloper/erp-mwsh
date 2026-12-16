import { afterAll, beforeEach, describe, expect, mock, setSystemTime, spyOn, test } from "bun:test";
import { randomUUID } from "node:crypto";
import prisma from "../../../../config/prisma.js";
import * as s3Lib from "../../../../lib/s3.js";
import { approve, create, getAttachmentDownload, uploadAttachment } from "../../../../modules/application/warehouse/stock/disposal/disposal.service.js";
import { cleanupOpnames } from "../../stock-opname/fixtures.js";
import { PDF_BYTES, attachmentFile } from "../condition/condition.fixture.js";
import { LONG_MANDARIN_FILE_NAME, signWithRealBun } from "../../../fixtures/presign-probe.js";
import { cleanupDisposals, CREATOR, APPROVER, IPM_PREFIX, disposalBody, disposalOf, newDisposalFixture, type DisposalFixture } from "./disposal.fixture.js";

// Service tests of the disposal attachments (README AC135, AC134; api.md → S7e delta, Request rules; flow.md → S7e, Disposal
// lifecycle). Real Postgres. S3 is external IO: the storage calls are spies. An upload changes no version (api.md → Request rules).

const SYSTEM_NOW = new Date("2026-12-02T03:00:00Z");
const putSpy = spyOn(s3Lib, "putObject").mockImplementation(async () => {});
const deleteSpy = spyOn(s3Lib, "deleteObject").mockImplementation(async () => {});
const presignSpy = spyOn(s3Lib, "presignUrl").mockImplementation((key: string) => `https://s3.test/${key}`);

let fixture: DisposalFixture;

beforeEach(async () => {
    setSystemTime(SYSTEM_NOW);
    putSpy.mockClear();
    deleteSpy.mockClear();
    await cleanupOpnames(IPM_PREFIX);
    fixture = await newDisposalFixture();
});

afterAll(async () => {
    setSystemTime();
    await cleanupOpnames(IPM_PREFIX);
    await cleanupDisposals();
    mock.restore();
});

const input = (key: string = randomUUID()) => ({ title: "Berita acara", idempotency_key: key });

describe("disposal attachment: upload while WAITING_APPROVAL (AC134, AC135)", () => {
    test("stores the file on the disposal and keeps the version at 1", async () => {
        const { document } = await create(disposalBody(fixture), CREATOR);

        const result = await uploadAttachment(document.slug, input(), attachmentFile("surat.pdf", PDF_BYTES), CREATOR);

        expect(result.replayed).toBe(false);
        expect(result.attachment).toMatchObject({ title: "Berita acara", mime_type: "application/pdf" });
        expect(putSpy).toHaveBeenCalledTimes(1);
        expect(await disposalOf(document.slug)).toMatchObject({ version: 1, status: "WAITING_APPROVAL" });
        expect(await prisma.itemStockDocumentAttachment.count({ where: { disposal: { slug: document.slug } } })).toBe(1);
    });

    test("an identical retry returns the first attachment and stores no second object (S11)", async () => {
        const { document } = await create(disposalBody(fixture), CREATOR);
        const key = randomUUID();
        const first = await uploadAttachment(document.slug, input(key), attachmentFile("surat.pdf", PDF_BYTES), CREATOR);

        const retry = await uploadAttachment(document.slug, input(key), attachmentFile("surat.pdf", PDF_BYTES), CREATOR);

        expect(retry.replayed).toBe(true);
        expect(retry.attachment.slug).toBe(first.attachment.slug);
        expect(putSpy).toHaveBeenCalledTimes(1);
        expect(await prisma.itemStockDocumentAttachment.count({ where: { disposal: { slug: document.slug } } })).toBe(1);
    });

    test("a file that does not match its type answers 400 and stores no object", async () => {
        const { document } = await create(disposalBody(fixture), CREATOR);

        await expect(uploadAttachment(document.slug, input(), attachmentFile("surat.pdf", Buffer.from("bukan pdf"), "application/pdf"), CREATOR))
            .rejects.toMatchObject({ statusCode: 400 });

        expect(putSpy).not.toHaveBeenCalled();
    });

    test("an unknown disposal answers 404 STOCK_DOCUMENT_NOT_FOUND and stores no object", async () => {
        await expect(uploadAttachment("ipd-tidak-ada", input(), attachmentFile("surat.pdf", PDF_BYTES), CREATOR))
            .rejects.toMatchObject({ statusCode: 404, code: "STOCK_DOCUMENT_NOT_FOUND" });

        expect(putSpy).not.toHaveBeenCalled();
    });
});

describe("disposal attachment: refused when not WAITING_APPROVAL (BR70)", () => {
    test("an approved disposal refuses a new upload with 409 DISPOSAL_STATUS and stores no object", async () => {
        const { document } = await create(disposalBody(fixture), CREATOR);
        await uploadAttachment(document.slug, input(), attachmentFile("surat.pdf", PDF_BYTES), CREATOR);
        await approve(document.slug, { expected_version: 1 }, APPROVER);
        putSpy.mockClear();

        await expect(uploadAttachment(document.slug, input(), attachmentFile("surat.pdf", PDF_BYTES), CREATOR))
            .rejects.toMatchObject({ statusCode: 409, code: "DISPOSAL_STATUS" });

        expect(putSpy).not.toHaveBeenCalled();
        expect(await prisma.itemStockDocumentAttachment.count({ where: { disposal: { slug: document.slug } } })).toBe(1);
    });
});

describe("disposal attachment: download of a long file name", () => {
    test("a long Mandarin file name gets a header that Bun can sign, with the extension kept", async () => {
        const { document } = await create(disposalBody(fixture), CREATOR);
        const { attachment } = await uploadAttachment(document.slug, input(), attachmentFile(LONG_MANDARIN_FILE_NAME, PDF_BYTES), CREATOR);
        presignSpy.mockClear();

        await getAttachmentDownload(document.slug, attachment.slug);

        const header = presignSpy.mock.calls.at(-1)![2]!.contentDisposition as string;
        expect(header).toStartWith("inline; filename*=UTF-8''");
        expect(header).toEndWith(".pdf");
        expect(() => signWithRealBun(header)).not.toThrow();
    });
});

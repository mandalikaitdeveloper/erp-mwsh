import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeEach, describe, expect, mock, setSystemTime, spyOn, test } from "bun:test";
import { ResponseItemStockConditionAttachmentDownloadSchema } from "@erp/shared/warehouse/stock/condition/condition-attachment.schema";
import prisma from "../../../../config/prisma.js";
import * as s3Lib from "../../../../lib/s3.js";
import { LONG_MANDARIN_FILE_NAME, signWithRealBun } from "../../../fixtures/presign-probe.js";
import { create, getAttachmentDownload } from "../../../../modules/application/warehouse/stock/condition/condition.service.js";
import {
    REJECT_ACTOR,
    attachmentRowData,
    cleanupRejects,
    documentIdOf,
    newRejectFixture,
    rejectBody,
    type RejectFixture,
} from "./condition.fixture.js";

// Service tests of the FG reject attachment download (api.md → Response shapes, Attachment download; flow.md → Attachment flow;
// README AB23). `presignUrl` is a spy: the test reads the link it returns and the disposition it passes (never a real bucket).

const SYSTEM_NOW = new Date("2026-12-02T03:00:00Z");
const ORIGINAL_NAME = "Berkas Reject ü.pdf";
const presignSpy = spyOn(s3Lib, "presignUrl").mockImplementation((key: string) => `https://s3.test/${key}`);

let fixture: RejectFixture;
let documentSlug: string;
let documentId: string;
let attachment: { slug: string; file_key: string };

beforeEach(async () => {
    setSystemTime(SYSTEM_NOW);
    presignSpy.mockClear();
    fixture = await newRejectFixture();
    documentSlug = (await create(rejectBody(fixture), REJECT_ACTOR)).document.slug;
    documentId = await documentIdOf(documentSlug);
    const row = await prisma.itemStockDocumentAttachment.create({ data: attachmentRowData(documentId, 0, { original_name: ORIGINAL_NAME }) });
    attachment = { slug: row.slug, file_key: row.file_key };
});

afterEach(() => {
    setSystemTime();
});

afterAll(async () => {
    await cleanupRejects();
    mock.restore();
});

describe("reject attachment download: presigned link (AB23, api.md → Attachment download)", () => {
    test("returns a presigned url and its expiry, built from the stored key with an RFC 5987 file name", async () => {
        const result = await getAttachmentDownload(documentSlug, attachment.slug);

        expect(ResponseItemStockConditionAttachmentDownloadSchema.safeParse(result).success).toBe(true);
        expect(Object.keys(result).sort()).toEqual(["expires_at", "url"]);
        expect(result.url).toBe(`https://s3.test/${attachment.file_key}`);
        expect(result.expires_at.getTime()).toBeGreaterThan(SYSTEM_NOW.getTime());
        expect(presignSpy).toHaveBeenCalledTimes(1);
        const [key, , options] = presignSpy.mock.calls[0]!;
        expect(key).toBe(attachment.file_key);
        expect(options).toEqual({ contentDisposition: `inline; filename*=UTF-8''${encodeURIComponent(ORIGINAL_NAME)}` });
    });

    test("a long Mandarin file name gets a header that Bun can sign, with the extension kept", async () => {
        const row = await prisma.itemStockDocumentAttachment.create({ data: attachmentRowData(documentId, 1, { original_name: LONG_MANDARIN_FILE_NAME }) });

        await getAttachmentDownload(documentSlug, row.slug);

        const header = presignSpy.mock.calls.at(-1)![2]!.contentDisposition as string;
        expect(header).toStartWith("inline; filename*=UTF-8''");
        expect(header).toEndWith(".pdf");
        expect(() => signWithRealBun(header)).not.toThrow();
    });

    test("the response has no storage key field; the presigned url is the only link to the object", async () => {
        const result = await getAttachmentDownload(documentSlug, attachment.slug);

        expect(result).not.toHaveProperty("file_key");
        expect(result.url.startsWith("https://")).toBe(true);
    });

    test("an attachment of another document answers 404 and signs nothing", async () => {
        const otherSlug = (await create(rejectBody(fixture, { idempotency_key: randomUUID() }), REJECT_ACTOR)).document.slug;

        await expect(getAttachmentDownload(otherSlug, attachment.slug)).rejects.toMatchObject({
            statusCode: 404,
            code: "STOCK_DOCUMENT_NOT_FOUND",
        });
        expect(presignSpy).not.toHaveBeenCalled();
    });

    test("an unknown attachment slug answers 404 and signs nothing", async () => {
        await expect(getAttachmentDownload(documentSlug, "isda-unknown")).rejects.toMatchObject({
            statusCode: 404,
            code: "STOCK_DOCUMENT_NOT_FOUND",
        });
        expect(presignSpy).not.toHaveBeenCalled();
    });
});

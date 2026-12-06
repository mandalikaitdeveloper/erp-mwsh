import { afterAll, afterEach, beforeEach, describe, expect, mock, setSystemTime, spyOn, test } from "bun:test";
import { randomUUID } from "node:crypto";
import {
    ResponseItemStockConditionAttachmentDownloadSchema,
    ResponseItemStockConditionAttachmentUploadSchema,
} from "@erp/shared/warehouse/item-stock/condition/condition-attachment.schema";
import app from "../../../../app.js";
import prisma from "../../../../config/prisma.js";
import * as s3Lib from "../../../../lib/s3.js";
import { create } from "../../../../modules/application/warehouse/item-stock/condition/condition.service.js";
import { get, tokenWith } from "../stock.fixture.js";
import {
    GFG_SLUG,
    PDF_BYTES,
    PNG_BYTES,
    REJECT_ACTOR,
    attachmentFile,
    attachmentsOf,
    balanceQty,
    cleanupRejects,
    documentIdOf,
    newRejectFixture,
    rejectBody,
    type RejectFixture,
} from "./condition.fixture.js";

// Route tests of the FG reject attachments (api.md → Endpoints; README AC97, AB23, SOP 37, L402, L404). S3 is external IO:
// `putObject`, `deleteObject`, and `presignUrl` are spies, never a real bucket. The 413 cases send bodies above 51 MiB, so
// the route refuses the body before the handler reads it. The 429 case is QA black box (AC41).

const BASE = "/api/app/warehouse/item-stock/fg/condition";
const READ = "warehouse:item-stock:fg:read";
const REJECT = "warehouse:item-stock:fg:reject";
const RM_WRITE = "warehouse:item-stock:rm:write";
const SYSTEM_NOW = new Date("2026-12-02T03:00:00Z");
const ABOVE_LIMIT_BYTES = 52 * 1024 * 1024;

const putSpy = spyOn(s3Lib, "putObject").mockImplementation(async () => {});
const deleteSpy = spyOn(s3Lib, "deleteObject").mockImplementation(async () => {});
const presignSpy = spyOn(s3Lib, "presignUrl").mockImplementation(() => "https://storage.test/unduh/lampiran");

let fixture: RejectFixture;
let documentSlug: string;
let documentId: string;

beforeEach(async () => {
    setSystemTime(SYSTEM_NOW);
    putSpy.mockClear();
    deleteSpy.mockClear();
    presignSpy.mockClear();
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

// A multipart form with one PDF, the title, and the key. `over` replaces one part.
function uploadForm(over: { file?: File; extraFile?: File; title?: string; key?: string; omitFile?: boolean } = {}): FormData {
    const form = new FormData();
    if (!over.omitFile) form.append("file", over.file ?? attachmentFile("lampiran-kemasan.pdf", PDF_BYTES));
    if (over.extraFile) form.append("file", over.extraFile);
    form.append("title", over.title ?? "Foto kemasan");
    form.append("idempotency_key", over.key ?? randomUUID());
    return form;
}

const uploadPath = (slug: string) => `${BASE}/${slug}/attachments`;

async function upload(slug: string, form: FormData, token?: string): Promise<Response> {
    return app.request(uploadPath(slug), {
        method: "POST",
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        body: form,
    });
}

const activityRows = (prefix: string, slug: string) =>
    prisma.loggingActivity.count({ where: { description: { startsWith: prefix, contains: slug } } });

describe("POST /fg/condition/:slug/attachments: auth and first upload (AC97)", () => {
    test("401 without a token and stores nothing", async () => {
        const res = await upload(documentSlug, uploadForm());

        expect(res.status).toBe(401);
        expect(putSpy).not.toHaveBeenCalled();
        expect(await attachmentsOf(documentId)).toHaveLength(0);
    });

    test("403 with the read key only", async () => {
        const res = await upload(documentSlug, uploadForm(), await tokenWith([READ]));

        expect(res.status).toBe(403);
        expect(putSpy).not.toHaveBeenCalled();
    });

    test("403 for the write key of the other item type", async () => {
        const res = await upload(documentSlug, uploadForm(), await tokenWith([RM_WRITE]));

        expect(res.status).toBe(403);
    });

    test("201 with the reject key: one row, one putObject, no file key in the response, one activity row", async () => {
        const res = await upload(documentSlug, uploadForm(), await tokenWith([REJECT]));

        expect(res.status).toBe(201);
        const body = await res.json();
        expect(ResponseItemStockConditionAttachmentUploadSchema.safeParse(body.data).success).toBe(true);
        expect(body.data.replayed).toBe(false);
        expect(JSON.stringify(body)).not.toContain("file_key");
        const rows = await attachmentsOf(documentId);
        expect(rows).toHaveLength(1);
        expect(putSpy).toHaveBeenCalledTimes(1);
        expect(await activityRows("Lampiran", documentSlug)).toBe(1);
        // The beforeEach reject takes 4 of GOOD 10; an upload moves no stock.
        expect(await balanceQty(fixture.fgId, GFG_SLUG, "GOOD")).toBe(6);
    });

    test("200 replay with the same key: no second putObject, no second row, no second activity row (BR23)", async () => {
        const token = await tokenWith([REJECT]);
        const key = randomUUID();

        const first = await upload(documentSlug, uploadForm({ key }), token);
        const again = await upload(documentSlug, uploadForm({ key }), token);

        expect(first.status).toBe(201);
        expect(again.status).toBe(200);
        expect((await again.json()).data.replayed).toBe(true);
        expect(putSpy).toHaveBeenCalledTimes(1);
        expect(await attachmentsOf(documentId)).toHaveLength(1);
        expect(await activityRows("Lampiran", documentSlug)).toBe(1);
    });
});

describe("POST /fg/condition/:slug/attachments: file and form checks (AB23, AC97)", () => {
    test("400 DOCUMENT_FILE_INVALID for PNG bytes named .jpg, before S3", async () => {
        const res = await upload(documentSlug, uploadForm({ file: attachmentFile("foto.jpg", PNG_BYTES) }), await tokenWith([REJECT]));

        expect(res.status).toBe(400);
        expect((await res.json()).code).toBe("DOCUMENT_FILE_INVALID");
        expect(putSpy).not.toHaveBeenCalled();
    });

    test("422 with the field path for two files in one request", async () => {
        const res = await upload(
            documentSlug,
            uploadForm({ extraFile: attachmentFile("kedua.pdf", PDF_BYTES) }),
            await tokenWith([REJECT]),
        );

        expect(res.status).toBe(422);
        expect(JSON.stringify(await res.json())).toContain('"file"');
        expect(putSpy).not.toHaveBeenCalled();
        expect(await attachmentsOf(documentId)).toHaveLength(0);
    });

    test("422 with the field path when the request has no file", async () => {
        const res = await upload(documentSlug, uploadForm({ omitFile: true }), await tokenWith([REJECT]));

        expect(res.status).toBe(422);
        expect(JSON.stringify(await res.json())).toContain('"file"');
        expect(putSpy).not.toHaveBeenCalled();
    });

    test("404 for an unknown document slug, with no S3 call", async () => {
        const res = await upload("icd-unknown", uploadForm(), await tokenWith([REJECT]));

        expect(res.status).toBe(404);
        expect((await res.json()).code).toBe("STOCK_DOCUMENT_NOT_FOUND");
        expect(putSpy).not.toHaveBeenCalled();
    });
});

describe("POST /fg/condition/:slug/attachments: body limit before the handler (AB23, S06, L404)", () => {
    test("403 comes before 413: a read-only token with an oversized body answers 403 and reads no body", async () => {
        const oversized = uploadForm({ file: attachmentFile("besar.pdf", Buffer.alloc(ABOVE_LIMIT_BYTES)) });

        const res = await upload(documentSlug, oversized, await tokenWith([READ]));

        expect(res.status).toBe(403);
        expect(putSpy).not.toHaveBeenCalled();
    });

    test("413 DOCUMENT_FILE_TOO_LARGE for a declared length above 51 MiB; the service is never called", async () => {
        const oversized = uploadForm({ file: attachmentFile("besar.pdf", Buffer.alloc(ABOVE_LIMIT_BYTES)) });

        const res = await upload(documentSlug, oversized, await tokenWith([REJECT]));

        expect(res.status).toBe(413);
        expect((await res.json()).code).toBe("DOCUMENT_FILE_TOO_LARGE");
        expect(putSpy).not.toHaveBeenCalled();
        expect(await attachmentsOf(documentId)).toHaveLength(0);
    });

    test("413 DOCUMENT_FILE_TOO_LARGE for a chunked body above 51 MiB with no Content-Length; the service is never called", async () => {
        const chunk = new Uint8Array(1024 * 1024);
        let sent = 0;
        const stream = new ReadableStream<Uint8Array>({
            pull(controller) {
                if (sent >= ABOVE_LIMIT_BYTES) {
                    controller.close();
                    return;
                }
                controller.enqueue(chunk);
                sent += chunk.byteLength;
            },
        });

        const res = await app.request(uploadPath(documentSlug), {
            method: "POST",
            headers: {
                Authorization: `Bearer ${await tokenWith([REJECT])}`,
                "Content-Type": "multipart/form-data; boundary=----chunked-test",
            },
            body: stream,
            duplex: "half",
        } as RequestInit);

        expect(res.status).toBe(413);
        expect((await res.json()).code).toBe("DOCUMENT_FILE_TOO_LARGE");
        expect(putSpy).not.toHaveBeenCalled();
        expect(await attachmentsOf(documentId)).toHaveLength(0);
    });
});

describe("GET /fg/condition/:slug/attachments/:attachment_slug/download (AB23)", () => {
    async function uploadOne(): Promise<string> {
        const res = await upload(documentSlug, uploadForm(), await tokenWith([REJECT]));
        return (await res.json()).data.attachment.slug as string;
    }

    test("401 without a token", async () => {
        const attachmentSlug = await uploadOne();

        expect((await get(`${BASE}/${documentSlug}/attachments/${attachmentSlug}/download`)).status).toBe(401);
    });

    test("403 with the read key only and 403 with the reject key only", async () => {
        const attachmentSlug = await uploadOne();
        const path = `${BASE}/${documentSlug}/attachments/${attachmentSlug}/download`;

        expect((await get(path, await tokenWith([READ]))).status).toBe(403);
        expect((await get(path, await tokenWith([REJECT]))).status).toBe(403);
    });

    test("200 with both keys: a presigned url and no file key", async () => {
        const attachmentSlug = await uploadOne();

        const res = await get(`${BASE}/${documentSlug}/attachments/${attachmentSlug}/download`, await tokenWith([READ, REJECT]));

        expect(res.status).toBe(200);
        const body = await res.json();
        expect(ResponseItemStockConditionAttachmentDownloadSchema.safeParse(body.data).success).toBe(true);
        expect(body.data.url).toBe("https://storage.test/unduh/lampiran");
        expect(JSON.stringify(body)).not.toContain("item-stock/reject/");
        expect(presignSpy).toHaveBeenCalledTimes(1);
    });

    test("404 for an attachment of another document (the slug of the other document)", async () => {
        const attachmentSlug = await uploadOne();
        const other = await create(rejectBody(fixture, { qty: 2 }), REJECT_ACTOR);

        const res = await get(`${BASE}/${other.document.slug}/attachments/${attachmentSlug}/download`, await tokenWith([READ, REJECT]));

        expect(res.status).toBe(404);
        expect(presignSpy).not.toHaveBeenCalled();
    });

    test("404 for an unknown attachment slug", async () => {
        const res = await get(`${BASE}/${documentSlug}/attachments/icd-unknown/download`, await tokenWith([READ, REJECT]));

        expect(res.status).toBe(404);
    });
});

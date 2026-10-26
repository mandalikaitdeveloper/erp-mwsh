import { describe, expect, test } from "bun:test";
import {
    DOCUMENT_ATTACHMENT_MAX_ACTIVE,
    DOCUMENT_ATTACHMENT_MAX_BYTES,
    DOCUMENT_ATTACHMENT_MAX_TOTAL,
    DOCUMENT_ATTACHMENT_MIME_TYPES,
    ParamDocumentAttachmentSchema,
    RequestDocumentAttachmentSchema,
    ResponseDocumentAttachmentDownloadSchema,
    ResponseDocumentAttachmentSchema,
} from "./document-attachment.schema.js";

const KEY = "11111111-1111-4111-8111-111111111111";
const ok = (schema: { safeParse: (value: unknown) => { success: boolean } }, value: unknown): boolean =>
    schema.safeParse(value).success;

describe("document attachment limits", () => {
    test("follow the existing term-document limits", () => {
        expect(DOCUMENT_ATTACHMENT_MAX_BYTES).toBe(50 * 1024 * 1024);
        expect(DOCUMENT_ATTACHMENT_MAX_ACTIVE).toBe(30);
        expect([...DOCUMENT_ATTACHMENT_MIME_TYPES]).toEqual(["application/pdf", "image/jpeg", "image/png", "image/webp"]);
    });

    test("cap every row of a document, deleted ones included, at three times the active limit (#136)", () => {
        expect(DOCUMENT_ATTACHMENT_MAX_TOTAL).toBe(90);
        expect(DOCUMENT_ATTACHMENT_MAX_TOTAL).toBe(DOCUMENT_ATTACHMENT_MAX_ACTIVE * 3);
    });
});

describe("RequestDocumentAttachmentSchema", () => {
    test("accepts multipart strings for expected_version and trims the title", () => {
        const parsed = RequestDocumentAttachmentSchema.parse({ title: "  Foto cacat ", expected_version: "3", idempotency_key: KEY });
        expect(parsed).toEqual({ title: "Foto cacat", expected_version: 3, idempotency_key: KEY });
        expect(RequestDocumentAttachmentSchema.parse({ expected_version: 2, idempotency_key: KEY, reason: " Salah file " }))
            .toEqual({ expected_version: 2, idempotency_key: KEY, reason: "Salah file" });
    });

    test("rejects a bad version, a bad key, title bounds, and unknown fields", () => {
        for (const bad of [
            { title: "Foto", expected_version: "0", idempotency_key: KEY },
            { title: "Foto", expected_version: "abc", idempotency_key: KEY },
            { title: "Foto", expected_version: 1.5, idempotency_key: KEY },
            { title: "Foto", expected_version: 1, idempotency_key: "not-a-uuid" },
            { title: "   ", expected_version: 1, idempotency_key: KEY },
            { title: "x".repeat(121), expected_version: 1, idempotency_key: KEY },
            { expected_version: 1, idempotency_key: KEY, reason: "x".repeat(501) },
            { title: "Foto", expected_version: 1, idempotency_key: KEY, uploaded_by: "attacker@test.local" },
        ]) {
            expect(ok(RequestDocumentAttachmentSchema, bad)).toBe(false);
        }
    });
});

const attachment = {
    slug: "att-1",
    title: "Foto cacat",
    original_name: "foto.png",
    mime_type: "image/png",
    size_bytes: 2048,
    uploaded_by: "staff@test.local",
    created_at: "2026-10-16T04:00:00.000Z",
    deleted_at: null,
};

describe("ResponseDocumentAttachmentSchema", () => {
    test("parses metadata and keeps the tombstone nullable", () => {
        expect(ResponseDocumentAttachmentSchema.parse(attachment).created_at).toBeInstanceOf(Date);
        expect(ResponseDocumentAttachmentSchema.parse({ ...attachment, deleted_at: "2026-10-17T04:00:00.000Z" }).deleted_at)
            .toBeInstanceOf(Date);
    });

    test("rejects an unknown MIME type, a size above 50 MiB, and an internal file key", () => {
        expect(ok(ResponseDocumentAttachmentSchema, { ...attachment, mime_type: "text/html" })).toBe(false);
        expect(ok(ResponseDocumentAttachmentSchema, { ...attachment, size_bytes: DOCUMENT_ATTACHMENT_MAX_BYTES + 1 })).toBe(false);
        expect(ok(ResponseDocumentAttachmentSchema, { ...attachment, size_bytes: 0 })).toBe(false);
        expect(ok(ResponseDocumentAttachmentSchema, { ...attachment, file_key: "stock-documents/att-1" })).toBe(false);
    });

    test("download response carries a URL and an expiry time", () => {
        const parsed = ResponseDocumentAttachmentDownloadSchema.parse({ url: "https://s3.test/att-1?sig=1", expires_at: "2026-10-16T04:05:00.000Z" });
        expect(parsed.expires_at).toBeInstanceOf(Date);
        expect(ok(ResponseDocumentAttachmentDownloadSchema, { url: "stock-documents/att-1", expires_at: "2026-10-16T04:05:00.000Z" })).toBe(false);
    });
});

describe("ParamDocumentAttachmentSchema", () => {
    test("requires the owner slug and the attachment slug", () => {
        expect(ParamDocumentAttachmentSchema.parse({ slug: " rej-1 ", attachment_slug: " att-1 " }))
            .toEqual({ slug: "rej-1", attachment_slug: "att-1" });
        expect(ok(ParamDocumentAttachmentSchema, { slug: "rej-1", attachment_slug: " " })).toBe(false);
    });
});

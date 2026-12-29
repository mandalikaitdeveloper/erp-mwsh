import { createHash } from "node:crypto";
import { describe, expect, spyOn, test } from "bun:test";
import prisma from "../../../../config/prisma.js";
import { logger } from "../../../../lib/logger.js";
import { readSignedDocumentPart } from "../../../../modules/application/purchase/po/signed-document/signed-document.upload.shared.js";
import {
    insertSignedDocument, withSignedDocumentObject,
} from "../../../../modules/application/purchase/po/signed-document/signed-document.store.shared.js";
import { signedFile, useSignedDocumentFixture } from "../../../fixtures/signed-document.js";
import { ACTOR, orderedWithTerms as seedOrderedWithTerms } from "../term-document/term-document.fixture.js";

const { putSpy, deleteSpy } = useSignedDocumentFixture();

// The seed approve stores its own signed document (PU3 BR2, T12). These tests start from an Ordered PO with no document row.
const orderedWithTerms = async () => {
    const po = await seedOrderedWithTerms();
    await prisma.purchaseOrderSignedDocument.deleteMany({ where: { po_id: po.id } });
    return po;
};

const sha = (file: File) => file.arrayBuffer().then((buf) => createHash("sha256").update(Buffer.from(buf)).digest("hex"));

describe("readSignedDocumentPart (N5, AB8)", () => {
    test.each([["pdf", "application/pdf", "pdf"], ["jpeg", "image/jpeg", "jpg"], ["png", "image/png", "png"]] as const)(
        "accepts a %s file and sniffs its type from the bytes", async (kind, mime, extension) => {
            const file = signedFile(kind, { size: 200 });
            const parsed = await readSignedDocumentPart({ document: file });
            expect(parsed).toMatchObject({ mime, extension, size_bytes: 200, original_name: file.name });
            expect(parsed.sha256).toBe(await sha(file));
            expect(parsed.sha256).toMatch(/^[0-9a-f]{64}$/);
        });

    test("refuses WebP and a PDF name with other bytes with 422 SIGNED_DOCUMENT_INVALID", async () => {
        const invalid = { statusCode: 422, code: "SIGNED_DOCUMENT_INVALID" };
        await expect(readSignedDocumentPart({ document: signedFile("webp") })).rejects.toMatchObject(invalid);
        // A PDF name and a PDF MIME over PNG bytes.
        await expect(readSignedDocumentPart({ document: signedFile("png", { name: "po.pdf", type: "application/pdf" }) })).rejects.toMatchObject(invalid);
        // A PDF body declared as PNG.
        await expect(readSignedDocumentPart({ document: signedFile("pdf", { type: "image/png" }) })).rejects.toMatchObject(invalid);
    });

    test("an absent, empty, or text part gives 422 SIGNED_DOCUMENT_REQUIRED", async () => {
        const required = { statusCode: 422, code: "SIGNED_DOCUMENT_REQUIRED" };
        await expect(readSignedDocumentPart({})).rejects.toMatchObject(required);
        await expect(readSignedDocumentPart({ document: new File([], "empty.pdf", { type: "application/pdf" }) })).rejects.toMatchObject(required);
        await expect(readSignedDocumentPart({ document: "not a file" })).rejects.toMatchObject(required);
    });

    test("two document parts give 422 SIGNED_DOCUMENT_INVALID", async () => {
        await expect(readSignedDocumentPart({ document: [signedFile("pdf"), signedFile("pdf")] }))
            .rejects.toMatchObject({ statusCode: 422, code: "SIGNED_DOCUMENT_INVALID" });
    });

    test("reads the part named by the caller (document_b)", async () => {
        const parsed = await readSignedDocumentPart({ document: signedFile("pdf"), document_b: signedFile("png") }, "document_b");
        expect(parsed.mime).toBe("image/png");
        await expect(readSignedDocumentPart({ document: signedFile("pdf") }, "document_b")).rejects.toMatchObject({ code: "SIGNED_DOCUMENT_REQUIRED" });
    });

    test("one file above 52428800 bytes gives 413 FILE_TOO_LARGE", async () => {
        const big = signedFile("pdf", { size: 52428800 + 1 });
        await expect(readSignedDocumentPart({ document: big })).rejects.toMatchObject({ statusCode: 413, code: "FILE_TOO_LARGE" });
        expect((await readSignedDocumentPart({ document: signedFile("pdf", { size: 52428800 }) })).size_bytes).toBe(52428800);
    });

    test("original_name is cut to 255 characters and loses control characters", async () => {
        const name = `a\u0000b\u001f${"x".repeat(300)}\u007f.pdf`;
        const parsed = await readSignedDocumentPart({ document: signedFile("pdf", { name }) });
        expect(parsed.original_name).toHaveLength(255);
        expect(parsed.original_name).not.toMatch(/[\u0000-\u001f\u007f]/);
        expect(parsed.original_name.startsWith("abxxx")).toBe(true);
    });
});

describe("withSignedDocumentObject and insertSignedDocument (N5)", () => {
    const store = async (poId: string, fileName = "../../etc/passwd.pdf") => {
        const parsed = await readSignedDocumentPart({ document: signedFile("pdf", { name: fileName }) });
        return { parsed };
    };

    test("puts the object under a server key, then the insert keeps one active row per PO", async () => {
        const po = await orderedWithTerms();
        const { parsed } = await store(po.id, "Surat Jalan Rahasia.pdf");
        const first = await withSignedDocumentObject(po.id, parsed, async (key) => ({
            keep: true,
            result: await prisma.$transaction((tx) => insertSignedDocument(tx, { po_id: po.id, key, parsed, source: "APPROVE", revision_no: 0, uploaded_by: ACTOR })),
        }));
        expect(putSpy).toHaveBeenCalledTimes(1);
        const [key, , contentType] = putSpy.mock.calls[0]!;
        expect(key).toMatch(new RegExp(`^purchase-signed-documents/${po.id}/[0-9a-f-]{36}\\.pdf$`));
        expect(key).not.toContain("Rahasia");
        expect(contentType).toBe("application/pdf");
        expect(first).toMatchObject({ po_id: po.id, file_key: key, mime_type: "application/pdf", sha256: parsed.sha256, is_active: true, deactivated_at: null, source: "APPROVE", revision_no: 0, uploaded_by: ACTOR });
        expect(deleteSpy).not.toHaveBeenCalled();

        const second = await withSignedDocumentObject(po.id, parsed, async (key2) => ({
            keep: true,
            result: await prisma.$transaction((tx) => insertSignedDocument(tx, { po_id: po.id, key: key2, parsed, source: "PUBLISH", revision_no: 0, uploaded_by: ACTOR })),
        }));
        const rows = await prisma.purchaseOrderSignedDocument.findMany({ where: { po_id: po.id }, orderBy: { uploaded_at: "asc" } });
        expect(rows).toHaveLength(2);
        expect(rows.filter((r) => r.is_active).map((r) => r.id)).toEqual([second.id]);
        const old = rows.find((r) => r.id === first.id)!;
        expect(old.is_active).toBe(false);
        expect(old.deactivated_at).toBeInstanceOf(Date);
        expect(rows.map((r) => r.slug)).toEqual([first.slug, second.slug]);
    });

    test("deletes the object once for a refusal after the put and rethrows the same error", async () => {
        const po = await orderedWithTerms();
        const { parsed } = await store(po.id);
        const refusal = new Error("refused");
        await expect(withSignedDocumentObject(po.id, parsed, async () => { throw refusal; })).rejects.toBe(refusal);
        expect(putSpy).toHaveBeenCalledTimes(1);
        expect(deleteSpy).toHaveBeenCalledTimes(1);
        expect(deleteSpy.mock.calls[0]![0]).toBe(putSpy.mock.calls[0]![0]);
    });

    test("deletes the object once for a replay found under the lock (keep false)", async () => {
        const po = await orderedWithTerms();
        const { parsed } = await store(po.id);
        const result = await withSignedDocumentObject(po.id, parsed, async () => ({ keep: false, result: "stored detail" }));
        expect(result).toBe("stored detail");
        expect(deleteSpy).toHaveBeenCalledTimes(1);
        expect(await prisma.purchaseOrderSignedDocument.count({ where: { po_id: po.id } })).toBe(0);
    });

    test("deletes the object once for a transaction error after the put and leaves no row", async () => {
        const po = await orderedWithTerms();
        const { parsed } = await store(po.id);
        await expect(withSignedDocumentObject(po.id, parsed, async (key) => ({
            keep: true,
            result: await prisma.$transaction(async (tx) => {
                await insertSignedDocument(tx, { po_id: po.id, key, parsed, source: "APPROVE", revision_no: 0, uploaded_by: ACTOR });
                throw new Error("decision row failed");
            }),
        }))).rejects.toThrow("decision row failed");
        expect(deleteSpy).toHaveBeenCalledTimes(1);
        expect(await prisma.purchaseOrderSignedDocument.count({ where: { po_id: po.id } })).toBe(0);
    });

    test("a failed delete logs the key with logger.warn and does not hide the first error", async () => {
        const po = await orderedWithTerms();
        const { parsed } = await store(po.id);
        const warn = spyOn(logger, "warn").mockImplementation((() => logger) as never);
        deleteSpy.mockImplementationOnce(async () => { throw new Error("S3 down"); });
        const first = new Error("first error");
        try {
            await expect(withSignedDocumentObject(po.id, parsed, async () => { throw first; })).rejects.toBe(first);
            const key = putSpy.mock.calls[0]![0];
            expect(warn).toHaveBeenCalledTimes(1);
            expect(JSON.stringify(warn.mock.calls[0])).toContain(key);
        } finally {
            warn.mockRestore();
        }
    });

    test("a failed put gives the storage error and nothing to delete", async () => {
        const po = await orderedWithTerms();
        const { parsed } = await store(po.id);
        putSpy.mockImplementationOnce(async () => { throw new Error("S3 put down"); });
        await expect(withSignedDocumentObject(po.id, parsed, async () => ({ keep: true, result: 1 }))).rejects.toThrow("S3 put down");
        expect(deleteSpy).not.toHaveBeenCalled();
    });
});

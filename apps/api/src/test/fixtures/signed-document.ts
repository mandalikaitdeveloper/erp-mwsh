import { afterEach } from "bun:test";
import prisma from "../../config/prisma.js";
import { useTermDocumentFixture } from "../purchase/po/term-document/term-document.fixture.js";

// Valid file heads of the three allowed types (AB8). The tests build files from bytes, never from real documents.
const PDF_HEAD = Buffer.from("%PDF-1.7\n");
const PNG_HEAD = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const JPEG_HEAD = Buffer.from([0xff, 0xd8, 0xff, 0xe0]);
const WEBP_HEAD = Buffer.concat([Buffer.from("RIFF"), Buffer.alloc(4), Buffer.from("WEBP")]);

export type SignedFixtureKind = "pdf" | "jpeg" | "png" | "webp";
const HEADS: Record<SignedFixtureKind, { head: Buffer; type: string; name: string }> = {
    pdf: { head: PDF_HEAD, type: "application/pdf", name: "po.pdf" },
    jpeg: { head: JPEG_HEAD, type: "image/jpeg", name: "po.jpg" },
    png: { head: PNG_HEAD, type: "image/png", name: "po.png" },
    webp: { head: WEBP_HEAD, type: "image/webp", name: "po.webp" },
};

/** A multipart `File` with a valid head of `kind`, padded to `size` bytes. `name` and `type` can be forged (AB8). */
export function signedFile(kind: SignedFixtureKind = "pdf", opts: { name?: string; type?: string; size?: number } = {}): File {
    const { head, type, name } = HEADS[kind];
    const size = Math.max(opts.size ?? 64, head.length);
    return new File([Buffer.concat([head, Buffer.alloc(size - head.length, 0x61)])], opts.name ?? name, { type: opts.type ?? type });
}

/**
 * The ordered PO world and the S3 spies (put, delete, presign; L666) of the signed document tests.
 * It wraps the term document fixture: one set of S3 spies per test file. The signed document rows
 * of a test go before the PO rows, because the PO delete is restricted by them (D11).
 */
export function useSignedDocumentFixture() {
    // Registered before the term fixture's own afterEach, so it runs first.
    afterEach(async () => {
        await prisma.purchaseOrderSignedDocument.deleteMany();
    });
    return useTermDocumentFixture();
}

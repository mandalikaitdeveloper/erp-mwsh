import { describe, expect, test } from "vitest";
import { termDocumentPayloadId } from "@/features/purchase/po/use-payload-idempotency-key";

// Same name, size, type, and lastModified; only the bytes differ.
const sameMetadata = (content: string): File => new File([content], "inv.pdf", { type: "application/pdf", lastModified: 1_700_000_000_000 });
const body = { document_type: "OTHER", title: "x" } as const;

describe("termDocumentPayloadId (FS10)", () => {
    test("a second selection with other contents but the same metadata is another payload", () => {
        expect(termDocumentPayloadId("pot-1", sameMetadata("aaaa"), body)).not.toBe(termDocumentPayloadId("pot-1", sameMetadata("bbbb"), body));
    });

    test("a resend of the very same File object and fields is the same payload", () => {
        const file = sameMetadata("aaaa");
        expect(termDocumentPayloadId("pot-1", file, body)).toBe(termDocumentPayloadId("pot-1", file, { ...body }));
    });

    test("another term or another body is another payload for the same File", () => {
        const file = sameMetadata("aaaa");
        expect(termDocumentPayloadId("pot-2", file, body)).not.toBe(termDocumentPayloadId("pot-1", file, body));
        expect(termDocumentPayloadId("pot-1", file, { ...body, title: "y" })).not.toBe(termDocumentPayloadId("pot-1", file, body));
    });
});

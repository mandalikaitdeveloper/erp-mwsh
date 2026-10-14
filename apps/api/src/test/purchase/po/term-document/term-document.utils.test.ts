import { describe, expect, test } from "bun:test";
import { detectTermDocumentFile, toTermDocumentDTO } from "../../../../modules/application/purchase/po/term-document/term-document.utils.js";

const bytes = (...values: number[]) => Buffer.from(values);
const PDF = Buffer.concat([Buffer.from("%PDF-1.7\n"), Buffer.alloc(8)]);
const PNG = bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0);
const JPEG = bytes(0xff, 0xd8, 0xff, 0xe0, 0, 0);
const WEBP = Buffer.concat([Buffer.from("RIFF"), bytes(0, 0, 0, 0), Buffer.from("WEBPVP8 ")]);

describe("detectTermDocumentFile", () => {
  test.each([
    [PDF, "application/pdf", "pdf"], [PNG, "image/png", "png"], [JPEG, "image/jpeg", "jpg"], [WEBP, "image/webp", "webp"],
  ] as const)("accepts matching content and MIME (%#)", (buffer, mime, extension) => {
    expect(detectTermDocumentFile(buffer, mime)).toEqual({ mime, extension });
  });

  test("rejects content that does not match the declared MIME", () => {
    expect(detectTermDocumentFile(PNG, "application/pdf")).toBeNull();
  });

  test("rejects unsupported content and MIME", () => {
    expect(detectTermDocumentFile(Buffer.from("PK\u0003\u0004zip"), "application/zip")).toBeNull();
    expect(detectTermDocumentFile(Buffer.from("hello"), "text/plain")).toBeNull();
    expect(detectTermDocumentFile(Buffer.alloc(0), "application/pdf")).toBeNull();
  });
});

describe("toTermDocumentDTO", () => {
  test("maps a row without leaking file_key or delete fields", () => {
    const created_at = new Date("2026-10-14T03:00:00.000Z");
    expect(toTermDocumentDTO({
      slug: "potd-1", term_slug: "pot-1", document_type: "PAYMENT_PROOF", title: "Bukti", original_name: "b.pdf",
      mime_type: "application/pdf", size_bytes: 10, uploaded_by: "u", created_at,
    })).toEqual({ slug: "potd-1", term_slug: "pot-1", document_type: "PAYMENT_PROOF", title: "Bukti", original_name: "b.pdf", mime_type: "application/pdf", size_bytes: 10, uploaded_by: "u", created_at });
  });
});

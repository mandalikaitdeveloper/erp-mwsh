import { describe, expect, test } from "bun:test";
import {
  PURCHASE_TERM_DOCUMENT_MAX_ACTIVE,
  PURCHASE_TERM_DOCUMENT_MAX_BYTES,
  PURCHASE_TERM_DOCUMENT_MIME_TYPES,
  ParamPurchaseOrderTermDocumentSchema,
  RequestPurchaseOrderTermDocumentDeleteSchema,
  RequestPurchaseOrderTermDocumentSchema,
  ResponsePurchaseOrderTermDocumentDownloadSchema,
  ResponsePurchaseOrderTermDocumentSchema,
} from "./term-document.schema.js";

describe("term document contract", () => {
  test("constants", () => {
    expect(PURCHASE_TERM_DOCUMENT_MAX_BYTES).toBe(50 * 1024 * 1024);
    expect(PURCHASE_TERM_DOCUMENT_MAX_ACTIVE).toBe(30);
    expect([...PURCHASE_TERM_DOCUMENT_MIME_TYPES]).toEqual(["application/pdf", "image/jpeg", "image/png", "image/webp"]);
  });

  test("request requires a known type and a trimmed 1–120 char title", () => {
    expect(RequestPurchaseOrderTermDocumentSchema.parse({ document_type: "SUPPLIER_INVOICE", title: "  INV-001  " }))
      .toEqual({ document_type: "SUPPLIER_INVOICE", title: "INV-001" });
    for (const bad of [{ document_type: "RECEIPT", title: "x" }, { document_type: "OTHER", title: "   " }, { document_type: "OTHER", title: "x".repeat(121) }]) {
      expect(RequestPurchaseOrderTermDocumentSchema.safeParse(bad).success).toBe(false);
    }
    expect(RequestPurchaseOrderTermDocumentSchema.safeParse({ document_type: "OTHER", title: "x", extra: 1 }).success).toBe(false);
  });

  test("delete requires a 1–500 char reason", () => {
    expect(RequestPurchaseOrderTermDocumentDeleteSchema.safeParse({ reason: "Salah unggah" }).success).toBe(true);
    expect(RequestPurchaseOrderTermDocumentDeleteSchema.safeParse({ reason: " " }).success).toBe(false);
    expect(RequestPurchaseOrderTermDocumentDeleteSchema.safeParse({ reason: "x".repeat(501) }).success).toBe(false);
  });

  test("params", () => {
    expect(ParamPurchaseOrderTermDocumentSchema.safeParse({ slug: "po-1", term_slug: "pot-1" }).success).toBe(true);
    expect(ParamPurchaseOrderTermDocumentSchema.safeParse({ slug: "po-1", term_slug: "pot-1", document_slug: "potd-1" }).success).toBe(true);
    expect(ParamPurchaseOrderTermDocumentSchema.safeParse({ slug: "", term_slug: "pot-1" }).success).toBe(false);
  });

  test("responses parse ISO dates and are strict", () => {
    const row = {
      slug: "potd-1", term_slug: "pot-1", document_type: "PAYMENT_PROOF", title: "Transfer BCA",
      original_name: "bukti.pdf", mime_type: "application/pdf", size_bytes: 1024,
      uploaded_by: "fin@x.id", created_at: "2026-10-14T03:00:00.000Z",
    };
    expect(ResponsePurchaseOrderTermDocumentSchema.parse(row).created_at).toBeInstanceOf(Date);
    expect(ResponsePurchaseOrderTermDocumentSchema.safeParse({ ...row, file_key: "x" }).success).toBe(false);
    expect(ResponsePurchaseOrderTermDocumentDownloadSchema.parse({ url: "https://s3/x", expires_at: "2026-10-14T04:00:00.000Z" }).expires_at).toBeInstanceOf(Date);
  });

  test("no coercion of numbers", () => {
    expect(ResponsePurchaseOrderTermDocumentSchema.safeParse({
      slug: "s", term_slug: "t", document_type: "OTHER", title: "t", original_name: "a", mime_type: "image/png",
      size_bytes: "10", uploaded_by: "u", created_at: "2026-10-14T03:00:00.000Z",
    }).success).toBe(false);
  });
});

const messagesAt = (result: { success: boolean; error?: { issues: { path: PropertyKey[]; message: string }[] } }, path: string): string[] =>
  result.success ? [] : (result.error?.issues.filter((issue) => issue.path.join(".") === path).map((issue) => issue.message) ?? []);

describe("Catatan wording (BR4)", () => {
  test("an empty delete reason says Catatan hapus wajib diisi", () => {
    expect(messagesAt(RequestPurchaseOrderTermDocumentDeleteSchema.safeParse({ reason: " " }), "reason")).toEqual(["Catatan hapus wajib diisi"]);
  });
});

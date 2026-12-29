import { describe, expect, test } from "bun:test";
import { PurchaseOrderSignedDocumentSource } from "../../../enums.js";
import {
  ParamPurchaseOrderSignedDocumentSchema,
  PURCHASE_SIGNED_DOCUMENT_MAX_BYTES,
  PURCHASE_SIGNED_DOCUMENT_MIME_TYPES,
  PURCHASE_SIGNED_DOCUMENT_PART,
  ResponsePurchaseOrderSignedDocumentDownloadSchema,
  ResponsePurchaseOrderSignedDocumentListSchema,
  ResponsePurchaseOrderSignedDocumentSchema,
} from "./signed-document.schema.js";

// transaction-control data.md → purchase_order_signed_documents, api.md → Approve with document, Endpoints (BR2, BR4).
const row = {
  slug: "sd-1", source: "APPROVE", revision_no: 0, original_name: "po-ttd.pdf", mime_type: "application/pdf", size_bytes: 2048,
  uploaded_by: "boss@test.local", uploaded_by_name: "Boss", uploaded_at: "2027-01-05T08:00:00.000Z", is_active: true,
};

describe("signed document constants (BR2, AB8, S19, S22)", () => {
  test("the limit is 50 MB and the types are PDF, JPEG, PNG without WebP", () => {
    expect(PURCHASE_SIGNED_DOCUMENT_MAX_BYTES).toBe(52_428_800);
    expect([...PURCHASE_SIGNED_DOCUMENT_MIME_TYPES]).toEqual(["application/pdf", "image/jpeg", "image/png"]);
  });

  test("the part names of the multipart bodies", () => {
    expect(PURCHASE_SIGNED_DOCUMENT_PART).toEqual({ document: "document", document_b: "document_b" });
  });

  test("the source list equals the Prisma enum (D06)", () => {
    expect([...PurchaseOrderSignedDocumentSource]).toEqual(["APPROVE", "PUBLISH", "REVISION", "SPLIT_ORIGIN", "SPLIT_CHILD"]);
  });
});

describe("signed document response (BR4)", () => {
  test("a row holds the metadata and never the storage key (H04)", () => {
    const parsed = ResponsePurchaseOrderSignedDocumentSchema.parse(row);
    expect(parsed.uploaded_at).toBeInstanceOf(Date);
    expect(parsed.source).toBe("APPROVE");
    expect(ResponsePurchaseOrderSignedDocumentSchema.safeParse({ ...row, file_key: "purchase-signed-documents/po/x.pdf" }).success).toBe(false);
    expect(ResponsePurchaseOrderSignedDocumentSchema.safeParse({ ...row, sha256: "a".repeat(64) }).success).toBe(false);
  });

  test("uploaded_by_name may be null; the size, type, source, and revision number are bounded", () => {
    expect(ResponsePurchaseOrderSignedDocumentSchema.safeParse({ ...row, uploaded_by_name: null }).success).toBe(true);
    for (const bad of [
      { size_bytes: 0 }, { size_bytes: PURCHASE_SIGNED_DOCUMENT_MAX_BYTES + 1 }, { size_bytes: 1.5 },
      { mime_type: "image/webp" }, { mime_type: "text/html" }, { source: "UPLOAD" }, { revision_no: -1 }, { is_active: "yes" },
    ]) expect(ResponsePurchaseOrderSignedDocumentSchema.safeParse({ ...row, ...bad }).success).toBe(false);
    expect(ResponsePurchaseOrderSignedDocumentSchema.safeParse({ ...row, size_bytes: PURCHASE_SIGNED_DOCUMENT_MAX_BYTES }).success).toBe(true);
  });

  test("the list holds the rows newest first and at most one active row", () => {
    const older = { ...row, slug: "sd-0", is_active: false, uploaded_at: "2027-01-01T08:00:00.000Z" };
    expect(ResponsePurchaseOrderSignedDocumentListSchema.parse({ items: [row, older] }).items).toHaveLength(2);
    expect(ResponsePurchaseOrderSignedDocumentListSchema.safeParse({ items: [] }).success).toBe(true);
    expect(ResponsePurchaseOrderSignedDocumentListSchema.safeParse({ items: [row, { ...row, slug: "sd-2" }] }).success).toBe(false);
    expect(ResponsePurchaseOrderSignedDocumentListSchema.safeParse({}).success).toBe(false);
  });

  test("the download holds a presigned URL and its expiry", () => {
    const parsed = ResponsePurchaseOrderSignedDocumentDownloadSchema.parse({ url: "https://s3.example.com/k?sig=1", expires_at: "2027-01-05T08:10:00.000Z" });
    expect(parsed.expires_at).toBeInstanceOf(Date);
    expect(ResponsePurchaseOrderSignedDocumentDownloadSchema.safeParse({ url: "not a url", expires_at: "2027-01-05T08:10:00.000Z" }).success).toBe(false);
    expect(ResponsePurchaseOrderSignedDocumentDownloadSchema.safeParse({ url: "https://s3.example.com/k", expires_at: "2027-01-05T08:10:00.000Z", key: "x" }).success).toBe(false);
  });
});

describe("signed document params", () => {
  test("take the PO slug and the document slug", () => {
    expect(ParamPurchaseOrderSignedDocumentSchema.parse({ slug: "po-1", document_slug: "sd-1" })).toEqual({ slug: "po-1", document_slug: "sd-1" });
    expect(ParamPurchaseOrderSignedDocumentSchema.safeParse({ slug: "po-1" }).success).toBe(false);
    expect(ParamPurchaseOrderSignedDocumentSchema.safeParse({ slug: "", document_slug: "sd-1" }).success).toBe(false);
    expect(ParamPurchaseOrderSignedDocumentSchema.safeParse({ slug: "po-1", document_slug: "x".repeat(256) }).success).toBe(false);
  });
});

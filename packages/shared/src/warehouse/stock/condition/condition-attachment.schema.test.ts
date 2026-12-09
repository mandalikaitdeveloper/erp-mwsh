import { describe, expect, test } from "bun:test";
import {
  ITEM_STOCK_CONDITION_ATTACHMENT_MAX_BYTES,
  ITEM_STOCK_CONDITION_ATTACHMENT_MAX_COUNT,
  ITEM_STOCK_CONDITION_ATTACHMENT_MIME_TYPES,
  ParamItemStockConditionAttachmentSchema,
  RequestItemStockConditionAttachmentSchema,
  ResponseItemStockConditionAttachmentDownloadSchema,
  ResponseItemStockConditionAttachmentSchema,
  ResponseItemStockConditionAttachmentUploadSchema,
} from "./condition-attachment.schema.ts";

const KEY = "4b6c2f0e-6d5c-4f43-9a52-0c2f1f1d9a10";

describe("constants (data.md Data rule 12)", () => {
  test("50 MiB, 30 files, four MIME types", () => {
    expect(ITEM_STOCK_CONDITION_ATTACHMENT_MAX_BYTES).toBe(52_428_800);
    expect(ITEM_STOCK_CONDITION_ATTACHMENT_MAX_COUNT).toBe(30);
    expect([...ITEM_STOCK_CONDITION_ATTACHMENT_MIME_TYPES]).toEqual(["application/pdf", "image/jpeg", "image/png", "image/webp"]);
  });
});

describe("upload fields", () => {
  test("title and idempotency_key", () => {
    expect(RequestItemStockConditionAttachmentSchema.parse({ title: "  Foto  ", idempotency_key: KEY })).toEqual({ title: "Foto", idempotency_key: KEY });
  });
  test("no expected_version: an unknown field is refused", () => {
    expect(RequestItemStockConditionAttachmentSchema.safeParse({ title: "Foto", idempotency_key: KEY, expected_version: 1 }).success).toBe(false);
  });
  test("title is required, 1 to 120 characters", () => {
    expect(RequestItemStockConditionAttachmentSchema.safeParse({ idempotency_key: KEY }).success).toBe(false);
    expect(RequestItemStockConditionAttachmentSchema.safeParse({ title: "   ", idempotency_key: KEY }).success).toBe(false);
    expect(RequestItemStockConditionAttachmentSchema.safeParse({ title: "a".repeat(121), idempotency_key: KEY }).success).toBe(false);
    expect(RequestItemStockConditionAttachmentSchema.safeParse({ title: "a".repeat(120), idempotency_key: KEY }).success).toBe(true);
  });
  test("idempotency_key must be a UUID", () => {
    expect(RequestItemStockConditionAttachmentSchema.safeParse({ title: "Foto", idempotency_key: "x" }).success).toBe(false);
  });
});

describe("responses", () => {
  const attachment = { slug: "a-1", title: "Foto", original_name: "foto.png", mime_type: "image/png" as const, size_bytes: 10 };
  test("the attachment in a document has no key, no deleted_at, and no uploader", () => {
    expect(ResponseItemStockConditionAttachmentSchema.parse(attachment)).toEqual(attachment);
    expect(ResponseItemStockConditionAttachmentSchema.safeParse({ ...attachment, deleted_at: null }).success).toBe(false);
    expect(ResponseItemStockConditionAttachmentSchema.safeParse({ ...attachment, file_key: "k" }).success).toBe(false);
  });
  test("the upload response has uploaded_by, created_at, replayed", () => {
    const upload = { attachment: { ...attachment, uploaded_by: "a@b.c", created_at: "2026-12-02T01:00:00.000Z" }, replayed: false };
    expect(ResponseItemStockConditionAttachmentUploadSchema.parse(upload).replayed).toBe(false);
    expect(ResponseItemStockConditionAttachmentUploadSchema.safeParse({ attachment: { ...attachment, deleted_at: null, uploaded_by: "a", created_at: "2026-12-02T01:00:00.000Z" }, replayed: false }).success).toBe(false);
  });
  test("the download response", () => {
    expect(ResponseItemStockConditionAttachmentDownloadSchema.safeParse({ url: "https://s3.test/x", expires_at: "2026-12-02T01:00:00.000Z" }).success).toBe(true);
    expect(ResponseItemStockConditionAttachmentDownloadSchema.safeParse({ url: "nope", expires_at: "2026-12-02T01:00:00.000Z" }).success).toBe(false);
  });
  test("the attachment param", () => {
    expect(ParamItemStockConditionAttachmentSchema.parse({ slug: " d ", attachment_slug: "a" })).toEqual({ slug: "d", attachment_slug: "a" });
    expect(ParamItemStockConditionAttachmentSchema.safeParse({ slug: "d" }).success).toBe(false);
  });
});

import { describe, expect, test } from "bun:test";
import { RequestGeneralReceiptSchema, RequestReverseGeneralReceiptSchema } from "./general-receipt.schema.js";

const key = "3526dd39-cd21-4b56-b716-6beb3038d6e5";

describe("RequestGeneralReceiptSchema", () => {
  test("accepts lines with a key and no version", () => {
    const parsed = RequestGeneralReceiptSchema.safeParse({ idempotency_key: key, items: [{ po_item_slug: "a", qty: 3 }] });
    expect(parsed.success).toBe(true);
  });

  test("rejects a missing key, a zero quantity, a duplicate line, and extra fields", () => {
    expect(RequestGeneralReceiptSchema.safeParse({ items: [{ po_item_slug: "a", qty: 1 }] }).success).toBe(false);
    expect(RequestGeneralReceiptSchema.safeParse({ idempotency_key: key, items: [{ po_item_slug: "a", qty: 0 }] }).success).toBe(false);
    expect(RequestGeneralReceiptSchema.safeParse({
      idempotency_key: key, items: [{ po_item_slug: "a", qty: 1 }, { po_item_slug: "a", qty: 2 }],
    }).success).toBe(false);
    expect(RequestGeneralReceiptSchema.safeParse({ idempotency_key: key, is_general: true, items: [{ po_item_slug: "a", qty: 1 }] }).success).toBe(false);
    expect(RequestGeneralReceiptSchema.safeParse({ idempotency_key: key, items: [{ po_item_slug: "a", qty: 1, missing_qty: 1 }] }).success).toBe(false);
  });
});

describe("RequestReverseGeneralReceiptSchema", () => {
  test("needs a trimmed non-empty reason and a key", () => {
    expect(RequestReverseGeneralReceiptSchema.safeParse({ idempotency_key: key, reason: "  Salah kirim " }).data?.reason).toBe("Salah kirim");
    expect(RequestReverseGeneralReceiptSchema.safeParse({ idempotency_key: key, reason: "   " }).success).toBe(false);
    expect(RequestReverseGeneralReceiptSchema.safeParse({ reason: "x" }).success).toBe(false);
  });
});

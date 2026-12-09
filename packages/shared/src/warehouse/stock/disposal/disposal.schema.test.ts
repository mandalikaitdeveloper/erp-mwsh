import { describe, expect, test } from "bun:test";
import {
  ITEM_STOCK_DISPOSAL_MAX_BODY_BYTES,
  ParamItemStockDisposalSchema,
  QueryItemStockDisposalSchema,
  RequestItemStockDisposalApproveSchema,
  RequestItemStockDisposalCancelSchema,
  RequestItemStockDisposalSchema,
  RequestItemStockDisposalUpdateSchema,
  ResponseItemStockDisposalSchema,
} from "./disposal.schema.ts";

const KEY = "4b6c2f0e-6d5c-4f43-9a52-0c2f1f1d9a10";
const ITEM = "0b6c2f0e-6d5c-4f43-9a52-0c2f1f1d9a11";
const ITEM_2 = "0b6c2f0e-6d5c-4f43-9a52-0c2f1f1d9a12";
const create = {
  location_slug: "gudang-a",
  occurred_on: "2026-12-01",
  reason: "Rusak",
  lines: [{ item_id: ITEM, qty: 2 }],
  idempotency_key: KEY,
};

describe("constants", () => {
  test("body limit 64 KB", () => {
    expect(ITEM_STOCK_DISPOSAL_MAX_BODY_BYTES).toBe(64 * 1024);
  });
});

describe("create body", () => {
  test("a valid body parses; notes are optional", () => {
    expect(RequestItemStockDisposalSchema.safeParse(create).success).toBe(true);
    expect(RequestItemStockDisposalSchema.safeParse({ ...create, notes: "catatan" }).success).toBe(true);
  });
  test("lines: at least one and at most 100; a duplicate item is refused", () => {
    expect(RequestItemStockDisposalSchema.safeParse({ ...create, lines: [] }).success).toBe(false);
    const lines101 = Array.from({ length: 101 }, (_, i) => ({ item_id: `item-${i}`, qty: 1 }));
    expect(RequestItemStockDisposalSchema.safeParse({ ...create, lines: lines101 }).success).toBe(false);
    const result = RequestItemStockDisposalSchema.safeParse({ ...create, lines: [{ item_id: ITEM, qty: 1 }, { item_id: ITEM, qty: 1 }] });
    expect(result.success).toBe(false);
    if (!result.success) expect(result.error.issues[0]?.path).toEqual(["lines", 1, "item_id"]);
    expect(RequestItemStockDisposalSchema.safeParse({ ...create, lines: [{ item_id: ITEM, qty: 1 }, { item_id: ITEM_2, qty: 1 }] }).success).toBe(true);
  });
  test("qty is a whole number above 0 and no unknown key is accepted", () => {
    expect(RequestItemStockDisposalSchema.safeParse({ ...create, lines: [{ item_id: ITEM, qty: 1.5 }] }).success).toBe(false);
    expect(RequestItemStockDisposalSchema.safeParse({ ...create, status: "APPROVED" }).success).toBe(false);
  });
});

describe("update body", () => {
  const update = { expected_version: 1, occurred_on: "2026-12-01", reason: "Rusak", lines: [{ item_id: ITEM, qty: 2 }] };
  test("expected_version, the document fields, and lines; no idempotency_key", () => {
    expect(RequestItemStockDisposalUpdateSchema.safeParse(update).success).toBe(true);
    expect(RequestItemStockDisposalUpdateSchema.safeParse({ ...update, location_slug: "gudang-b" }).success).toBe(false);
    expect(RequestItemStockDisposalUpdateSchema.safeParse({ ...update, expected_version: 0 }).success).toBe(false);
    expect(RequestItemStockDisposalUpdateSchema.safeParse({ ...update, lines: [{ item_id: ITEM, qty: 1 }, { item_id: ITEM, qty: 1 }] }).success).toBe(false);
  });
});

describe("cancel and approve bodies", () => {
  test("cancel needs expected_version and a reason", () => {
    expect(RequestItemStockDisposalCancelSchema.safeParse({ expected_version: 1, reason: "Salah" }).success).toBe(true);
    expect(RequestItemStockDisposalCancelSchema.safeParse({ expected_version: 1 }).success).toBe(false);
    expect(RequestItemStockDisposalCancelSchema.safeParse({ expected_version: 1, reason: " " }).success).toBe(false);
  });
  test("approve needs expected_version", () => {
    expect(RequestItemStockDisposalApproveSchema.safeParse({ expected_version: 2 }).success).toBe(true);
    expect(RequestItemStockDisposalApproveSchema.safeParse({}).success).toBe(false);
    expect(RequestItemStockDisposalApproveSchema.safeParse({ expected_version: 2, reason: "ok" }).success).toBe(false);
  });
  test("param slug", () => {
    expect(ParamItemStockDisposalSchema.parse({ slug: " d " })).toEqual({ slug: "d" });
  });
});

describe("list query", () => {
  test("status filters the list", () => {
    expect(QueryItemStockDisposalSchema.parse({ status: "WAITING_APPROVAL" }).status).toBe("WAITING_APPROVAL");
    expect(QueryItemStockDisposalSchema.parse({ status: "APPROVED" }).status).toBe("APPROVED");
    expect(QueryItemStockDisposalSchema.parse({ status: "CANCELLED" }).status).toBe("CANCELLED");
    expect(QueryItemStockDisposalSchema.safeParse({ status: "POSTED" }).success).toBe(false);
    expect(QueryItemStockDisposalSchema.parse({})).toEqual({ page: 1, take: 25 });
  });
});

describe("response", () => {
  test("the document has approval and cancel fields", () => {
    const listItem = {
      slug: "dsp-202612-00001", document_number: "DSP-202612-00001", status: "WAITING_APPROVAL", version: 1,
      location: { slug: "gudang-a", name: "Gudang A" }, line_count: 1, total_qty: 2, occurred_on: "2026-12-01",
      reason: "Rusak", notes: null, created_by: "a@b.c", approved_by: null,
    };
    const document = {
      ...listItem,
      approved_at: null, cancelled_by: null, cancelled_at: null, cancel_reason: null,
      lines: [{ item: { id: ITEM, sku: "FR-AAA", name: "Fr Aaa" }, qty: 2, reserved_qty: 0, reject_qty: 5, reject_reserved_qty: 0 }],
      attachments: [],
    };
    expect(ResponseItemStockDisposalSchema.parse({ document, replayed: true }).document.status).toBe("WAITING_APPROVAL");
    expect(ResponseItemStockDisposalSchema.safeParse({ document: { ...document, created_at: "2026-12-02T01:00:00.000Z" } }).success).toBe(false);
  });
});

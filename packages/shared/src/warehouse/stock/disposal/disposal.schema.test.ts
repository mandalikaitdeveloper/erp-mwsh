import { describe, expect, test } from "bun:test";
import {
  ITEM_STOCK_DISPOSAL_MAX_BODY_BYTES,
  ParamItemStockDisposalSchema,
  QueryItemStockDisposalSchema,
  RequestItemStockDisposalApproveSchema,
  RequestItemStockDisposalCancelSchema,
  RequestItemStockDisposalSchema,
  RequestItemStockDisposalUpdateSchema,
  RequestItemStockRmDisposalSchema,
  RequestItemStockRmDisposalUpdateSchema,
  ResponseItemStockDisposalItemOptionSchema,
  ResponseItemStockDisposalListSchema,
  ResponseItemStockDisposalSchema,
  ResponseItemStockRmDisposalItemOptionSchema,
  ResponseItemStockRmDisposalListSchema,
  ResponseItemStockRmDisposalSchema,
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

// S4-2c T4 (BR47, po-qc-items api.md → RM disposal contract): the RM schemas extend the unrefined FG bases (L397) and
// take RM quantities (> 0, at most 2 decimals). The FG schemas do not change.
describe("RM disposal schemas (BR47)", () => {
  const rmCreate = { ...create, location_slug: "gudang-qc", lines: [{ item_id: ITEM, qty: 2.5 }] };

  test("the RM create takes 2 decimals and refuses 3, 0, and a duplicate item", () => {
    expect(RequestItemStockRmDisposalSchema.safeParse(rmCreate).success).toBe(true);
    expect(RequestItemStockRmDisposalSchema.safeParse({ ...rmCreate, lines: [{ item_id: ITEM, qty: 0.01 }] }).success).toBe(true);
    expect(RequestItemStockRmDisposalSchema.safeParse({ ...rmCreate, lines: [{ item_id: ITEM, qty: 2.555 }] }).success).toBe(false);
    expect(RequestItemStockRmDisposalSchema.safeParse({ ...rmCreate, lines: [{ item_id: ITEM, qty: 0 }] }).success).toBe(false);
    const duplicate = RequestItemStockRmDisposalSchema.safeParse({ ...rmCreate, lines: [{ item_id: ITEM, qty: 1 }, { item_id: ITEM, qty: 1.5 }] });
    expect(duplicate.success).toBe(false);
    if (!duplicate.success) expect(duplicate.error.issues[0]?.path).toEqual(["lines", 1, "item_id"]);
    const lines101 = Array.from({ length: 101 }, (_, i) => ({ item_id: `item-${i}`, qty: 1 }));
    expect(RequestItemStockRmDisposalSchema.safeParse({ ...rmCreate, lines: lines101 }).success).toBe(false);
    expect(RequestItemStockRmDisposalSchema.safeParse({ ...rmCreate, status: "APPROVED" }).success).toBe(false);
  });

  test("the RM update takes 2 decimals and refuses 3", () => {
    const update = { expected_version: 1, occurred_on: "2026-12-01", reason: "Rusak", lines: [{ item_id: ITEM, qty: 2.5 }] };
    expect(RequestItemStockRmDisposalUpdateSchema.safeParse(update).success).toBe(true);
    expect(RequestItemStockRmDisposalUpdateSchema.safeParse({ ...update, lines: [{ item_id: ITEM, qty: 2.555 }] }).success).toBe(false);
    expect(RequestItemStockRmDisposalUpdateSchema.safeParse({ ...update, lines: [{ item_id: ITEM, qty: 1 }, { item_id: ITEM, qty: 1 }] }).success).toBe(false);
  });

  test("the FG create and update still refuse 2.5", () => {
    expect(RequestItemStockDisposalSchema.safeParse({ ...create, lines: [{ item_id: ITEM, qty: 2.5 }] }).success).toBe(false);
    const update = { expected_version: 1, occurred_on: "2026-12-01", reason: "Rusak", lines: [{ item_id: ITEM, qty: 2.5 }] };
    expect(RequestItemStockDisposalUpdateSchema.safeParse(update).success).toBe(false);
  });

  const listItem = {
    slug: "dsp-202612-00002", document_number: "DSP-202612-00002", status: "WAITING_APPROVAL", version: 1,
    location: { slug: "gudang-qc", name: "Gudang QC" }, line_count: 1, total_qty: 2.5, occurred_on: "2026-12-01",
    reason: "Rusak", notes: null, created_by: "a@b.c", approved_by: null,
  };
  const document = {
    ...listItem,
    approved_at: null, cancelled_by: null, cancelled_at: null, cancel_reason: null,
    lines: [{ item: { id: ITEM, sku: "RM-AAA", name: "Rm Aaa" }, qty: 2.5, reserved_qty: 2.5, reject_qty: 7.25, reject_reserved_qty: 2.5 }],
    attachments: [],
  };

  test("the RM responses take 2 decimals; the FG responses refuse 2.5", () => {
    expect(ResponseItemStockRmDisposalSchema.parse({ document, replayed: false }).document.total_qty).toBe(2.5);
    expect(ResponseItemStockRmDisposalSchema.safeParse({ document: { ...document, total_qty: 2.555 } }).success).toBe(false);
    expect(ResponseItemStockDisposalSchema.safeParse({ document }).success).toBe(false);
    const page = { items: [listItem], total: 1, page: 1, take: 25 };
    expect(ResponseItemStockRmDisposalListSchema.safeParse(page).success).toBe(true);
    expect(ResponseItemStockDisposalListSchema.safeParse(page).success).toBe(false);
    const option = { item_id: ITEM, sku: "RM-AAA", name: "Rm Aaa", reject_qty: 7.25, reject_reserved_qty: 2.5, reject_available_qty: 4.75 };
    expect(ResponseItemStockRmDisposalItemOptionSchema.safeParse(option).success).toBe(true);
    expect(ResponseItemStockDisposalItemOptionSchema.safeParse(option).success).toBe(false);
    expect(ResponseItemStockRmDisposalItemOptionSchema.safeParse({ ...option, reject_qty: -1 }).success).toBe(false);
  });
});

import { describe, expect, test } from "bun:test";
import {
  QueryPurchaseOrderHistorySchema,
  RequestPurchaseOrderBulkSubmitSchema,
  RequestPurchaseOrderDraftCreateFieldsSchema,
  RequestPurchaseOrderDraftCreateSchema,
  RequestPurchaseOrderDraftReplaceFieldsSchema,
  RequestPurchaseOrderDraftReplaceSchema,
  ResponsePurchaseOrderBulkSubmitSchema,
  ResponsePurchaseOrderHistorySchema,
  PURCHASE_ORDER_BULK_CODE,
  PURCHASE_ORDER_DRAFT_ERROR_CODE,
} from "./po-draft.schema.js";

const KEY = "8b3c1d2e-0f6a-4b7c-9d8e-1a2b3c4d5e6f";
const ITEM = "5f0c2a8e-3b1d-4c6a-9e7f-2a1b3c4d5e6f";
const ok = (schema: { safeParse: (value: unknown) => { success: boolean } }, value: unknown) => schema.safeParse(value).success;

const line = { item_id: ITEM, unit_id: 3, ordered_qty: 10, unit_price: 1500, allocations: [] };
const create = { supplier_slug: "supplier-idr", items: [line], idempotency_key: KEY };
const replace = { supplier_slug: "supplier-idr", items: [line], expected_version: 2 };

describe("draft create and replace requests (api.md → Create and replace)", () => {
  test("a draft with 0 lines is valid (BR8); more than 100 lines is not", () => {
    expect(ok(RequestPurchaseOrderDraftCreateSchema, { ...create, items: [] })).toBe(true);
    const many = Array.from({ length: 101 }, (_, index) => ({ ...line, unit_id: index + 1 }));
    expect(ok(RequestPurchaseOrderDraftCreateSchema, { ...create, items: many })).toBe(false);
  });

  test("a missing, null, or empty supplier is 400 (AC10)", () => {
    for (const supplier_slug of [undefined, null, ""]) {
      expect(ok(RequestPurchaseOrderDraftCreateSchema, { ...create, supplier_slug })).toBe(false);
    }
  });

  test("a line without item or unit is 400 (AC26)", () => {
    expect(ok(RequestPurchaseOrderDraftCreateSchema, { ...create, items: [{ ...line, item_id: null }] })).toBe(false);
    expect(ok(RequestPurchaseOrderDraftCreateSchema, { ...create, items: [{ ...line, unit_id: undefined }] })).toBe(false);
  });

  test("an empty quantity or price is valid (AC25); a sent number keeps its bounds", () => {
    for (const empty of [undefined, null]) {
      expect(ok(RequestPurchaseOrderDraftCreateSchema, { ...create, items: [{ ...line, ordered_qty: empty, unit_price: empty }] })).toBe(true);
    }
    expect(ok(RequestPurchaseOrderDraftCreateSchema, { ...create, items: [{ ...line, ordered_qty: 0 }] })).toBe(false);
    expect(ok(RequestPurchaseOrderDraftCreateSchema, { ...create, items: [{ ...line, ordered_qty: 10.001 }] })).toBe(false);
    expect(ok(RequestPurchaseOrderDraftCreateSchema, { ...create, items: [{ ...line, unit_price: -1 }] })).toBe(false);
  });

  test("sync_master_price with an empty or 0 price is 400 on unit_price", () => {
    for (const unit_price of [undefined, null, 0]) {
      const result = RequestPurchaseOrderDraftCreateSchema.safeParse({ ...create, items: [{ ...line, unit_price, sync_master_price: true }] });
      expect(result.success).toBe(false);
      if (!result.success) expect(result.error.issues.some((issue) => issue.path.join(".") === "items.0.unit_price")).toBe(true);
    }
    expect(ok(RequestPurchaseOrderDraftCreateSchema, { ...create, items: [{ ...line, sync_master_price: true }] })).toBe(true);
  });

  test("priority is optional and nullable; another value is 400", () => {
    for (const priority of [undefined, null, "PRIORITY", "NON_PRIORITY"]) {
      expect(ok(RequestPurchaseOrderDraftCreateSchema, { ...create, items: [{ ...line, priority }] })).toBe(true);
    }
    expect(ok(RequestPurchaseOrderDraftCreateSchema, { ...create, items: [{ ...line, priority: "URGENT" }] })).toBe(false);
  });

  test("one item and unit pair twice is 400 (BR7)", () => {
    expect(ok(RequestPurchaseOrderDraftCreateSchema, { ...create, items: [line, line] })).toBe(false);
  });

  test("the request is strict: source, before, after, type, and an actor are 400 (AB1, AB10)", () => {
    for (const extra of [{ source: "MANUAL" }, { before: {} }, { after: {} }, { type: "DRAFT_UPDATED" }, { created_by: "a@b.c" }]) {
      expect(ok(RequestPurchaseOrderDraftCreateSchema, { ...create, ...extra })).toBe(false);
      expect(ok(RequestPurchaseOrderDraftReplaceSchema, { ...replace, ...extra })).toBe(false);
    }
  });

  test("create needs an idempotency key; replace needs the version", () => {
    expect(ok(RequestPurchaseOrderDraftCreateSchema, { ...create, idempotency_key: undefined })).toBe(false);
    expect(ok(RequestPurchaseOrderDraftReplaceSchema, { ...replace, expected_version: undefined })).toBe(false);
    expect(ok(RequestPurchaseOrderDraftReplaceSchema, replace)).toBe(true);
  });

  test("change_reason: replace only; control text goes; empty is null; over 500 is 400 (AC31, S26)", () => {
    expect(RequestPurchaseOrderDraftReplaceSchema.parse({ ...replace, change_reason: "  Harga baru\u0000\n " }).change_reason).toBe("Harga baru");
    for (const empty of [undefined, null, "", "  ", "\u0000\n"]) {
      const parsed = RequestPurchaseOrderDraftReplaceSchema.parse({ ...replace, change_reason: empty });
      expect(parsed.change_reason ?? null).toBeNull();
    }
    expect(ok(RequestPurchaseOrderDraftReplaceSchema, { ...replace, change_reason: "a".repeat(500) })).toBe(true);
    expect(ok(RequestPurchaseOrderDraftReplaceSchema, { ...replace, change_reason: "a".repeat(501) })).toBe(false);
    expect(ok(RequestPurchaseOrderDraftCreateSchema, { ...create, change_reason: "x" })).toBe(false);
  });

  test("the unrefined bases stay derivable (L397)", () => {
    expect(Object.keys(RequestPurchaseOrderDraftCreateFieldsSchema.shape)).toContain("supplier_slug");
    expect(Object.keys(RequestPurchaseOrderDraftReplaceFieldsSchema.shape)).toContain("change_reason");
    expect(Object.keys(RequestPurchaseOrderDraftCreateFieldsSchema.shape)).not.toContain("change_reason");
  });
});

describe("bulk submit (api.md → Bulk submit)", () => {
  const body = { items: [{ slug: "po-a", expected_version: 1 }, { slug: "po-b", expected_version: 3 }], expected_policy_revision: "persisted:2", idempotency_key: KEY };

  test("1 to 100 unique slugs; 0, 101, or a repeated slug is 400 (AC29, AB7)", () => {
    expect(ok(RequestPurchaseOrderBulkSubmitSchema, body)).toBe(true);
    expect(ok(RequestPurchaseOrderBulkSubmitSchema, { ...body, items: [] })).toBe(false);
    const many = Array.from({ length: 101 }, (_, index) => ({ slug: `po-${index}`, expected_version: 1 }));
    expect(ok(RequestPurchaseOrderBulkSubmitSchema, { ...body, items: many })).toBe(false);
    expect(ok(RequestPurchaseOrderBulkSubmitSchema, { ...body, items: [body.items[0], body.items[0]] })).toBe(false);
    expect(ok(RequestPurchaseOrderBulkSubmitSchema, { ...body, items: many.slice(0, 100) })).toBe(true);
  });

  test("the policy revision and the key are required and strict", () => {
    expect(ok(RequestPurchaseOrderBulkSubmitSchema, { ...body, expected_policy_revision: "x" })).toBe(false);
    expect(ok(RequestPurchaseOrderBulkSubmitSchema, { ...body, expected_policy_revision: undefined })).toBe(false);
    expect(ok(RequestPurchaseOrderBulkSubmitSchema, { ...body, idempotency_key: "nope" })).toBe(false);
    expect(ok(RequestPurchaseOrderBulkSubmitSchema, { ...body, actor: "a@b.c" })).toBe(false);
    expect(ok(RequestPurchaseOrderBulkSubmitSchema, { ...body, items: [{ slug: "po-a", expected_version: 1, status: "DRAFT" }] })).toBe(false);
  });

  test("the response holds one result per draft with its outcome and code", () => {
    const response = {
      results: [
        { slug: "po-a", po_number: null, outcome: "SUBMITTED", status: "PENDING_APPROVAL", code: null, missing: [], message: null },
        { slug: "po-b", po_number: null, outcome: "FAILED", status: "DRAFT", code: "PO_INCOMPLETE", missing: ["items", "payment_terms"], message: null },
        { slug: "po-c", po_number: null, outcome: "FAILED", status: null, code: "NOT_FOUND", missing: [], message: null },
      ],
      submitted_count: 1, published_count: 0, failed_count: 2, replayed: false,
    };
    expect(ok(ResponsePurchaseOrderBulkSubmitSchema, response)).toBe(true);
    expect(ok(ResponsePurchaseOrderBulkSubmitSchema, { ...response, results: [{ ...response.results[0], outcome: "DONE" }] })).toBe(false);
    expect(ok(ResponsePurchaseOrderBulkSubmitSchema, { ...response, results: [{ ...response.results[1], code: "OTHER" }] })).toBe(false);
  });

  test("a refusal outside the closed list is SUBMIT_REJECTED with its message (BR12)", () => {
    const row = { slug: "po-d", po_number: null, outcome: "FAILED", status: "DRAFT", code: "SUBMIT_REJECTED", missing: [], message: "Alokasi WO melebihi batas" };
    const wrap = (r: object) => ({ results: [r], submitted_count: 0, published_count: 0, failed_count: 1, replayed: false });
    expect(ok(ResponsePurchaseOrderBulkSubmitSchema, wrap(row))).toBe(true);
    expect(ok(ResponsePurchaseOrderBulkSubmitSchema, wrap({ ...row, code: "UNKNOWN_CODE" }))).toBe(false);
    const { message: _message, ...withoutMessage } = row;
    expect(ok(ResponsePurchaseOrderBulkSubmitSchema, wrap(withoutMessage))).toBe(false);
  });

  test("a message is a string only on a FAILED row with the code SUBMIT_REJECTED (BR12)", () => {
    const wrap = (r: object) => ({ results: [r], submitted_count: 0, published_count: 0, failed_count: 1, replayed: false });
    const base = { slug: "po-e", po_number: null, missing: [] };
    // Allowed: a message on the rejected row; null on every other row.
    expect(ok(ResponsePurchaseOrderBulkSubmitSchema, wrap({ ...base, outcome: "FAILED", status: "DRAFT", code: "SUBMIT_REJECTED", message: "Total melebihi batas" }))).toBe(true);
    expect(ok(ResponsePurchaseOrderBulkSubmitSchema, wrap({ ...base, outcome: "FAILED", status: "DRAFT", code: "PO_INCOMPLETE", message: null }))).toBe(true);
    // Refused: a message on a SUBMITTED row, a PUBLISHED row, and a FAILED row with another code.
    expect(ok(ResponsePurchaseOrderBulkSubmitSchema, wrap({ ...base, outcome: "SUBMITTED", status: "PENDING_APPROVAL", code: null, message: "unexpected" }))).toBe(false);
    expect(ok(ResponsePurchaseOrderBulkSubmitSchema, wrap({ ...base, outcome: "PUBLISHED", status: "ORDERED", po_number: "POL-1", code: null, message: "unexpected" }))).toBe(false);
    expect(ok(ResponsePurchaseOrderBulkSubmitSchema, wrap({ ...base, outcome: "FAILED", status: "DRAFT", code: "NOT_FOUND", message: "unexpected" }))).toBe(false);
    // A SUBMIT_REJECTED code on a row that is not FAILED never holds a message either.
    expect(ok(ResponsePurchaseOrderBulkSubmitSchema, wrap({ ...base, outcome: "SUBMITTED", status: "PENDING_APPROVAL", code: "SUBMIT_REJECTED", message: "unexpected" }))).toBe(false);
  });

  test("the draft write error code", () => {
    expect(PURCHASE_ORDER_DRAFT_ERROR_CODE.PO_LINE_PRIORITY_LOCKED).toBe("PO_LINE_PRIORITY_LOCKED");
  });

  test("the failure codes list", () => {
    expect([...PURCHASE_ORDER_BULK_CODE]).toEqual([
      "NOT_FOUND", "FORBIDDEN", "STALE_PURCHASE_ORDER_VERSION", "PURCHASE_ORDER_INVALID_STATUS",
      "PO_INCOMPLETE", "STALE_PURCHASE_APPROVAL_POLICY_REVISION", "IDEMPOTENCY_CONFLICT",
      "SUBMIT_REJECTED", "SIGNED_DOCUMENT_REQUIRED",
    ]);
  });

  test("a FAILED row with the code SIGNED_DOCUMENT_REQUIRED parses and holds no message (PU3)", () => {
    const row = { slug: "po-f", po_number: null, outcome: "FAILED", status: "DRAFT", code: "SIGNED_DOCUMENT_REQUIRED", missing: [], message: null };
    const wrap = (r: object) => ({ results: [r], submitted_count: 0, published_count: 0, failed_count: 1, replayed: false });
    expect(ok(ResponsePurchaseOrderBulkSubmitSchema, wrap(row))).toBe(true);
    expect(ok(ResponsePurchaseOrderBulkSubmitSchema, wrap({ ...row, message: "unexpected" }))).toBe(false);
  });
});

describe("history read (api.md → History read)", () => {
  test("page and take: take 1 to 100, default 20; the list window holds", () => {
    expect(QueryPurchaseOrderHistorySchema.parse({})).toEqual({ page: 1, take: 20 });
    expect(QueryPurchaseOrderHistorySchema.parse({ page: "2", take: "100" })).toEqual({ page: 2, take: 100 });
    expect(ok(QueryPurchaseOrderHistorySchema, { take: 101 })).toBe(false);
    expect(ok(QueryPurchaseOrderHistorySchema, { take: 0 })).toBe(false);
    expect(ok(QueryPurchaseOrderHistorySchema, { page: 0 })).toBe(false);
    expect(ok(QueryPurchaseOrderHistorySchema, { page: 101, take: 100 })).toBe(false);
  });

  test("a row holds any change type and the changed fields", () => {
    const row = {
      id: "r1", type: "DRAFT_UPDATED", actor: "a@b.c", actor_name: null, created_at: new Date("2026-12-28T08:00:00.000Z"),
      reason: null, changes: [{ field: "unit_price", line_slug: "po-a-1", before: "1500.0000", after: "1600.0000" }],
    };
    expect(ok(ResponsePurchaseOrderHistorySchema, { items: [row], total: 1, page: 1, take: 20 })).toBe(true);
    expect(ok(ResponsePurchaseOrderHistorySchema, { items: [{ ...row, type: "ORDERED", changes: [] }], total: 1, page: 1, take: 20 })).toBe(true);
    expect(ok(ResponsePurchaseOrderHistorySchema, { items: [{ ...row, type: "DRAFT_GENERATED", unit_label: "FFO Januari 2027", approver_name: "Manager SC" }], total: 1, page: 1, take: 20 })).toBe(true);
    expect(ok(ResponsePurchaseOrderHistorySchema, { items: [{ ...row, type: "NOPE" }], total: 1, page: 1, take: 20 })).toBe(false);
  });
});

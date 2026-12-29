import { describe, expect, test } from "bun:test";
import {
  RequestMergeFieldsSchema,
  RequestMergePreviewFieldsSchema,
  RequestMergePreviewSchema,
  RequestMergeSchema,
  ResponseMergePreviewSchema,
  ResponseMergeSchema,
} from "./merge.schema.js";

const KEY = "0b1f6c0e-6a43-4f2a-9a3c-5d8d9c2f1e10";
const draft = (n: number) => ({ slug: `dpo-${n}`, expected_version: 1 });
const drafts = (n: number) => Array.from({ length: n }, (_, i) => draft(i + 1));
const base = { drafts: drafts(2), main_slug: "dpo-1", idempotency_key: KEY };

describe("merge: request (api.md → Merge)", () => {
  test("a valid request, with and without a reason", () => {
    expect(RequestMergeSchema.safeParse(base).success).toBe(true);
    expect(RequestMergeSchema.safeParse({ ...base, reason: "Satu supplier" }).success).toBe(true);
  });

  test("the request is strict (AB2)", () => {
    expect(RequestMergeSchema.safeParse({ ...base, work_order_priority: "PRIORITY" }).success).toBe(false);
    expect(RequestMergeSchema.safeParse({ ...base, drafts: [{ ...draft(1), extra: 1 }, draft(2)] }).success).toBe(false);
  });

  test("drafts hold 2 to 10 items with unique slugs (S22)", () => {
    expect(RequestMergeSchema.safeParse({ ...base, drafts: [] }).success).toBe(false);
    expect(RequestMergeSchema.safeParse({ ...base, drafts: drafts(1) }).success).toBe(false);
    expect(RequestMergeSchema.safeParse({ ...base, drafts: drafts(10) }).success).toBe(true);
    expect(RequestMergeSchema.safeParse({ ...base, drafts: drafts(11) }).success).toBe(false);
    const duplicate = RequestMergeSchema.safeParse({ ...base, drafts: [draft(1), draft(1)] });
    expect(duplicate.success).toBe(false);
    expect(duplicate.error?.issues[0]?.path).toEqual(["drafts", 1, "slug"]);
  });

  test("main_slug is required and one of the drafts", () => {
    expect(RequestMergeSchema.safeParse({ ...base, main_slug: undefined }).success).toBe(false);
    const other = RequestMergeSchema.safeParse({ ...base, main_slug: "dpo-9" });
    expect(other.success).toBe(false);
    expect(other.error?.issues[0]?.path).toEqual(["main_slug"]);
  });

  test("expected_version is an integer of 1 or more on each draft", () => {
    expect(RequestMergeSchema.safeParse({ ...base, drafts: [{ slug: "dpo-1", expected_version: 0 }, draft(2)] }).success).toBe(false);
  });

  test("the reason is optional: empty, null, and missing become null (BR15); at most 500 characters", () => {
    expect(RequestMergeSchema.parse(base).reason).toBeNull();
    expect(RequestMergeSchema.parse({ ...base, reason: null }).reason).toBeNull();
    expect(RequestMergeSchema.parse({ ...base, reason: "  " }).reason).toBeNull();
    expect(RequestMergeSchema.safeParse({ ...base, reason: "a".repeat(501) }).success).toBe(false);
  });

  test("idempotency_key is a required UUID", () => {
    expect(RequestMergeSchema.safeParse({ ...base, idempotency_key: undefined }).success).toBe(false);
    expect(RequestMergeSchema.safeParse({ ...base, idempotency_key: "x" }).success).toBe(false);
  });

  test("the preview has no reason and no idempotency_key", () => {
    expect(RequestMergePreviewSchema.safeParse({ drafts: drafts(2), main_slug: "dpo-2" }).success).toBe(true);
    expect(RequestMergePreviewSchema.safeParse({ drafts: drafts(2), main_slug: "dpo-2", reason: "x" }).success).toBe(false);
    expect(RequestMergePreviewSchema.safeParse({ drafts: drafts(2), main_slug: "dpo-9" }).success).toBe(false);
  });

  test("the unrefined bases stay extendable for the form (FF02, L397)", () => {
    expect(typeof RequestMergeFieldsSchema.extend).toBe("function");
    expect(typeof RequestMergePreviewFieldsSchema.extend).toBe("function");
    expect(Object.keys(RequestMergeFieldsSchema.shape).sort()).toEqual(["drafts", "idempotency_key", "main_slug", "reason"]);
  });
});

describe("merge: responses", () => {
  test("the preview response", () => {
    const result = {
      lines: [{
        item_name: "Botol 30 ml", unit: "PCS", ordered_qty: 10_000, allocated_qty: 8000, manual_qty: 2000,
        origin_slugs: ["dpo-1", "dpo-2"], work_order_ids: [1, 2], priority: "PRIORITY",
      }],
      total_amount: 14_000_000, supplier_payable_amount: 14_000_000,
      payment_terms: [{ percent_of_total: 100, due_date: "2027-01-31", amount: 14_000_000 }],
      priority_summary: "PRIORITY", periods: [{ year: 2027, month: 1 }],
    };
    const preview = {
      drafts: [{
        slug: "dpo-1", label: "DPO-001", version: 1, priority_summary: "PRIORITY", item_count: 1, total_amount: 7_000_000,
        periods: [{ year: 2027, month: 1 }], work_order_ids: [1],
      }],
      differences: [{ field: "payment_terms", line_slug: null, values: [{ slug: "dpo-1", value: "30 hari" }, { slug: "dpo-2", value: null }], result: "30 hari" }],
      result,
      blockers: [],
    };
    expect(ResponseMergePreviewSchema.safeParse(preview).success).toBe(true);
    expect(ResponseMergePreviewSchema.safeParse({ ...preview, result: null }).success).toBe(true);
    expect(ResponseMergePreviewSchema.safeParse({ ...preview, blockers: undefined }).success).toBe(false);
  });

  test("the write response", () => {
    const main = { slug: "dpo-1", version: 5, line_count: 4 };
    expect(ResponseMergeSchema.safeParse({ main, removed: [{ slug: "dpo-2", po_label: "DPO-002" }], replayed: false }).success).toBe(true);
    expect(ResponseMergeSchema.safeParse({ main, removed: [], replayed: false }).success).toBe(false);
    expect(ResponseMergeSchema.safeParse({ main, removed: [{ slug: "dpo-2", po_label: "DPO-002" }] }).success).toBe(false);
  });
});

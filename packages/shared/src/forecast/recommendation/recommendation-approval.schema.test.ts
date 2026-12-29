import { describe, expect, test } from "bun:test";
import {
  RECOMMENDATION_APPROVE_GROUPING,
  RECOMMENDATION_APPROVE_MODE,
  RequestRecommendationApprovePreviewSchema,
  RequestRecommendationApproveSchema,
  ResponseRecommendationApprovePreviewSchema,
  ResponseRecommendationApproveSchema,
  type ResponseRecommendationApprovePreviewDTO,
} from "./recommendation-approval.schema.ts";

const KEY = "8b3c1d2e-0f6a-4b7c-9d8e-1a2b3c4d5e6f";
const SIGN_OFF = "0f6a5c2e-8b1d-4c3a-9e7f-1a2b3c4d5e6f";
const ITEM = "1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d";
const fingerprint = "b".repeat(64);
const ffo = { kind: "RM_GROUP", key: "FFO", month: 1, year: 2027 } as const;
const signed = { mode: "SIGNED", unit: ffo, fingerprint, maker_sign_off_id: SIGN_OFF } as const;
const empty = { mode: "EMPTY", unit: { ...ffo, key: "TESTER" }, fingerprint, lifecycle_id: null } as const;
const ok = (schema: { safeParse: (value: unknown) => { success: boolean } }, value: unknown) => schema.safeParse(value).success;

describe("approve body (api.md → Approve body, BR8, BR12)", () => {
  test("enum lists", () => {
    expect([...RECOMMENDATION_APPROVE_GROUPING]).toEqual(["MERGE", "SEPARATE"]);
    expect([...RECOMMENDATION_APPROVE_MODE]).toEqual(["SIGNED", "EMPTY"]);
  });

  test("accepts SIGNED and EMPTY entries, grouping optional", () => {
    const body = { idempotency_key: KEY, units: [signed, empty] };
    expect(RequestRecommendationApproveSchema.parse(body)).toEqual(body);
    expect(RequestRecommendationApproveSchema.parse({ ...body, grouping: "SEPARATE" }).grouping).toBe("SEPARATE");
  });

  test("each mode holds only its own id field (discriminated union, strict)", () => {
    for (const broken of [
      { ...signed, maker_sign_off_id: undefined },
      { ...signed, lifecycle_id: null },
      { ...empty, maker_sign_off_id: SIGN_OFF },
      { ...empty, lifecycle_id: undefined },
      { ...signed, mode: "OTHER" },
    ]) expect(ok(RequestRecommendationApproveSchema, { idempotency_key: KEY, units: [broken] })).toBe(false);
  });

  test("refuses a duplicate unit, more than 200 entries, EMPTY entries of two months, no key, and an unknown field", () => {
    const many = Array.from({ length: 201 }, (_, index) => ({ ...signed, unit: { ...ffo, year: 2000 + (index % 100), month: 1 + (index % 12) } }));
    for (const broken of [
      { idempotency_key: KEY, units: [signed, signed] },
      { idempotency_key: KEY, units: [signed, { ...empty, unit: ffo }] },
      { idempotency_key: KEY, units: many },
      { idempotency_key: KEY, units: [empty, { ...empty, unit: { ...empty.unit, key: "FFO", month: 2 } }] },
      { idempotency_key: KEY, units: [] },
      { units: [signed] },
      { idempotency_key: KEY, units: [signed], include_empty: true },
      { idempotency_key: KEY, units: [signed], grouping: "BOTH" },
    ]) expect(ok(RequestRecommendationApproveSchema, broken)).toBe(false);
  });

  test("SIGNED entries of several months are allowed", () => {
    expect(ok(RequestRecommendationApproveSchema, { idempotency_key: KEY, units: [signed, { ...signed, unit: { ...ffo, month: 2 } }] })).toBe(true);
  });

  test("the preview body is the approve body without idempotency_key and grouping", () => {
    expect(ok(RequestRecommendationApprovePreviewSchema, { units: [signed, empty] })).toBe(true);
    expect(ok(RequestRecommendationApprovePreviewSchema, { units: [signed], idempotency_key: KEY })).toBe(false);
    expect(ok(RequestRecommendationApprovePreviewSchema, { units: [signed], grouping: "MERGE" })).toBe(false);
    expect(ok(RequestRecommendationApprovePreviewSchema, { units: [signed, signed] })).toBe(false);
  });
});

describe("approve and preview responses (api.md → Request and response shape)", () => {
  test("the approve response holds per-unit results with draft POs and the counts", () => {
    const parsed = ResponseRecommendationApproveSchema.parse({
      results: [
        { unit: ffo, label: "FFO Januari 2027", result: "APPROVED", cause: null, draft_pos: [{ po_slug: "po-1", po_category: "LOCAL", supplier_name: "Supplier A" }] },
        { unit: { ...ffo, key: "TESTER" }, label: "TESTER Januari 2027", result: "SKIPPED", cause: "SUPPLIER_MISSING", draft_pos: [],
          rows: [{ item_id: ITEM, sku: "RM-5", name: "RM 5", cause: "MULTIPLE_PREFERRED_SUPPLIERS" }] },
      ],
      approved_count: 1, already_approved_count: 0, confirmed_empty_count: 0, draft_po_count: 1, skipped_count: 1, replayed: false,
    });
    expect(parsed.results[0]?.draft_pos[0]?.po_category).toBe("LOCAL");
    expect(parsed.results[1]?.rows?.[0]?.cause).toBe("MULTIPLE_PREFERRED_SUPPLIERS");
  });

  test("PU3: a unit result gains adjusted_draft_pos[] and deleted_draft_po_slugs[] as optional keys (BR16)", () => {
    const result = { unit: ffo, label: "FFO Januari 2027", result: "APPROVED", cause: null, draft_pos: [] };
    const response = (extra: object) => ({
      results: [{ ...result, ...extra }],
      approved_count: 1, already_approved_count: 0, confirmed_empty_count: 0, draft_po_count: 0, skipped_count: 0, replayed: false,
    });
    expect(ok(ResponseRecommendationApproveSchema, response({}))).toBe(true);
    const adjusted = [{ po_slug: "po-1", po_category: "LOCAL" as const, supplier_name: "Supplier A" }];
    const parsed = ResponseRecommendationApproveSchema.parse(response({ adjusted_draft_pos: adjusted, deleted_draft_po_slugs: ["po-2"] }));
    expect(parsed.results[0]?.adjusted_draft_pos).toEqual(adjusted);
    expect(parsed.results[0]?.deleted_draft_po_slugs).toEqual(["po-2"]);
    expect(ok(ResponseRecommendationApproveSchema, response({ adjusted_draft_pos: [{ po_slug: "po-1" }] }))).toBe(false);
    expect(ok(ResponseRecommendationApproveSchema, response({ deleted_draft_po_slugs: [1] }))).toBe(false);
  });

  test("PU3: a unit skipped with DRAFT_ADJUSTMENT_NOT_EXACT is a valid result and a valid preview skip (AC22)", () => {
    const skipped = { unit: ffo, label: "FFO Januari 2027", result: "SKIPPED", cause: "DRAFT_ADJUSTMENT_NOT_EXACT", draft_pos: [] };
    expect(ok(ResponseRecommendationApproveSchema, {
      results: [skipped], approved_count: 0, already_approved_count: 0, confirmed_empty_count: 0, draft_po_count: 0, skipped_count: 1, replayed: false,
    })).toBe(true);
    expect(ok(ResponseRecommendationApprovePreviewSchema, {
      unit_count: 1, work_order_count: 1, merge_po_count: 0, separate_po_count: 0, grouping_required: false, empty_unit_count: 0,
      skipped: [{ unit: ffo, label: "FFO Januari 2027", cause: "DRAFT_ADJUSTMENT_NOT_EXACT" }], min_buy_notes: [],
    })).toBe(true);
  });

  test("the preview response holds the counts, the skipped units, and the min buy notes", () => {
    const parsed = ResponseRecommendationApprovePreviewSchema.parse({
      unit_count: 2, work_order_count: 5, merge_po_count: 1, separate_po_count: 2, grouping_required: true, empty_unit_count: 1,
      skipped: [{ unit: ffo, label: "FFO Januari 2027", cause: "LEGACY" }],
      min_buy_notes: [{ item_id: ITEM, sku: "RM-A", name: "RM A", quantity: 3, min_buy: 10 }],
    });
    expect(parsed.grouping_required).toBe(true);
    expect(parsed.skipped[0]?.cause).toBe("LEGACY");
    expect(ok(ResponseRecommendationApprovePreviewSchema, { ...parsed, unit_count: -1 })).toBe(false);
  });

  test("a preview unit skipped with SUPPLIER_MISSING keeps its item rows and their cause codes (api.md:189-191, AC5)", () => {
    const rows = [{ item_id: ITEM, sku: "RM-5", name: "RM 5", cause: "NO_PREFERRED_SUPPLIER" }] as const;
    const parsed = ResponseRecommendationApprovePreviewSchema.parse({
      unit_count: 1, work_order_count: 1, merge_po_count: 0, separate_po_count: 0, grouping_required: false, empty_unit_count: 0,
      skipped: [{ unit: ffo, label: "FFO Januari 2027", cause: "SUPPLIER_MISSING", rows }],
      min_buy_notes: [],
    });

    expect(parsed.skipped[0]?.rows).toEqual([...rows]);
    expect(ok(ResponseRecommendationApprovePreviewSchema, { ...parsed, skipped: [{ ...parsed.skipped[0], rows: [{ ...rows[0], cause: "UNKNOWN" }] }] })).toBe(false);
  });

  test("a preview unit skipped with SUPPLIER_MISSING needs at least one item row (api.md:189-191, B1-R1-F1)", () => {
    const base = {
      unit_count: 1, work_order_count: 1, merge_po_count: 0, separate_po_count: 0, grouping_required: false, empty_unit_count: 0,
      min_buy_notes: [],
    };
    const row = { item_id: ITEM, sku: "RM-5", name: "RM 5", cause: "NO_PREFERRED_SUPPLIER" } as const;
    const skip = (extra: object) => ({ ...base, skipped: [{ unit: ffo, label: "FFO Januari 2027", cause: "SUPPLIER_MISSING", ...extra }] });

    expect(ok(ResponseRecommendationApprovePreviewSchema, skip({}))).toBe(false);
    expect(ok(ResponseRecommendationApprovePreviewSchema, skip({ rows: [] }))).toBe(false);
    expect(ok(ResponseRecommendationApprovePreviewSchema, skip({ rows: [row] }))).toBe(true);
    // No other cause changes: rows stay optional.
    expect(ok(ResponseRecommendationApprovePreviewSchema, { ...base, skipped: [{ unit: ffo, label: "FFO Januari 2027", cause: "LEGACY" }] })).toBe(true);
  });

  // B1-R2-F2: the inferred DTO type carries the same rule, so a producer cannot build the invalid shape.
  test("the preview DTO type requires rows on a SUPPLIER_MISSING skip and keeps them optional on another cause", () => {
    type Skipped = ResponseRecommendationApprovePreviewDTO["skipped"][number];
    const row = { item_id: ITEM, sku: "RM-5", name: "RM 5", cause: "NO_PREFERRED_SUPPLIER" } as const;
    const valid: Skipped[] = [
      { unit: ffo, label: "FFO", cause: "SUPPLIER_MISSING", rows: [row] },
      { unit: ffo, label: "FFO", cause: "LEGACY" },
      { unit: ffo, label: "FFO", cause: "LEGACY", rows: [] },
    ];
    // @ts-expect-error a SUPPLIER_MISSING skip without rows is not a Skipped value.
    const withoutRows: Skipped = { unit: ffo, label: "FFO", cause: "SUPPLIER_MISSING" };
    // @ts-expect-error an empty tuple of rows is not a non-empty list.
    const emptyRows: Skipped = { unit: ffo, label: "FFO", cause: "SUPPLIER_MISSING", rows: [] };

    expect(valid).toHaveLength(3);
    expect([withoutRows, emptyRows]).toHaveLength(2);
  });
});

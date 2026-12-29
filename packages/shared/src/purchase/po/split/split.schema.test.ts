import { describe, expect, test } from "bun:test";
import {
  PO_SPLIT_KIND,
  RequestSplitFieldsSchema,
  RequestSplitPreviewFieldsSchema,
  RequestSplitPreviewSchema,
  RequestSplitSchema,
  ResponseSplitPreviewSchema,
  ResponseSplitSchema,
} from "./split.schema.js";

const KEY = "0b1f6c0e-6a43-4f2a-9a3c-5d8d9c2f1e10";
const lines = { expected_version: 2, kind: "LINES", parts: [{ lines: [{ line_slug: "l-1", quantity: 4000 }] }], keep: [{ line_slug: "l-1", quantity: 6000 }], idempotency_key: KEY };
const priority = { expected_version: 2, kind: "PRIORITY", idempotency_key: KEY };
const part = (n: number) => ({ lines: [{ line_slug: `l-${n}`, quantity: 1 }] });

describe("split: request (api.md → Split)", () => {
  test("the kinds", () => {
    expect([...PO_SPLIT_KIND]).toEqual(["PRIORITY", "LINES"]);
  });

  test("a valid LINES request and a valid PRIORITY request", () => {
    expect(RequestSplitSchema.safeParse(lines).success).toBe(true);
    expect(RequestSplitSchema.safeParse(priority).success).toBe(true);
    expect(RequestSplitSchema.safeParse({ ...priority, parts: [], keep: [] }).success).toBe(true);
  });

  test("the request is strict (AB2)", () => {
    expect(RequestSplitSchema.safeParse({ ...lines, work_order_priority: "PRIORITY" }).success).toBe(false);
    expect(RequestSplitSchema.safeParse({ ...lines, parts: [{ lines: [{ line_slug: "l-1", quantity: 1, price: 5 }] }] }).success).toBe(false);
  });

  test("kind is required and one of the two values", () => {
    expect(RequestSplitSchema.safeParse({ ...lines, kind: undefined }).success).toBe(false);
    expect(RequestSplitSchema.safeParse({ ...lines, kind: "OTHER" }).success).toBe(false);
  });

  test("kind PRIORITY takes no parts and no keep", () => {
    expect(RequestSplitSchema.safeParse({ ...priority, parts: [part(1)] }).success).toBe(false);
    expect(RequestSplitSchema.safeParse({ ...priority, keep: [{ line_slug: "l-1", quantity: 0 }] }).success).toBe(false);
  });

  test("kind LINES holds 1 to 10 parts (S22)", () => {
    expect(RequestSplitSchema.safeParse({ ...lines, parts: undefined }).success).toBe(false);
    expect(RequestSplitSchema.safeParse({ ...lines, parts: [] }).success).toBe(false);
    const ten = Array.from({ length: 10 }, (_, i) => part(i + 1));
    const keep = ten.map((p) => ({ line_slug: p.lines[0]!.line_slug, quantity: 0 }));
    expect(RequestSplitSchema.safeParse({ ...lines, parts: ten, keep }).success).toBe(true);
    const eleven = Array.from({ length: 11 }, (_, i) => part(i + 1));
    const keep11 = eleven.map((p) => ({ line_slug: p.lines[0]!.line_slug, quantity: 0 }));
    expect(RequestSplitSchema.safeParse({ ...lines, parts: eleven, keep: keep11 }).success).toBe(false);
  });

  test("a part holds 1 to 100 unique lines", () => {
    const many = (n: number) => Array.from({ length: n }, (_, i) => ({ line_slug: `l-${i + 1}`, quantity: 1 }));
    const keepFor = (n: number) => many(n).map((l) => ({ line_slug: l.line_slug, quantity: 0 }));
    expect(RequestSplitSchema.safeParse({ ...lines, parts: [{ lines: many(100) }], keep: keepFor(100) }).success).toBe(true);
    expect(RequestSplitSchema.safeParse({ ...lines, parts: [{ lines: many(101) }], keep: keepFor(101) }).success).toBe(false);
    expect(RequestSplitSchema.safeParse({ ...lines, parts: [{ lines: [] }] }).success).toBe(false);
    const dup = RequestSplitSchema.safeParse({ ...lines, parts: [{ lines: [{ line_slug: "l-1", quantity: 1 }, { line_slug: "l-1", quantity: 2 }] }] });
    expect(dup.success).toBe(false);
    expect(dup.error?.issues[0]?.path).toEqual(["parts", 0, "lines", 1, "line_slug"]);
  });

  test("the same line may sit in two parts", () => {
    const two = { ...lines, parts: [part(1), part(1)], keep: [{ line_slug: "l-1", quantity: 0 }] };
    expect(RequestSplitSchema.safeParse(two).success).toBe(true);
  });

  test("a part quantity is above 0 with 2 decimals at most; the error sits on the cell (AC18)", () => {
    for (const quantity of [0, -1, 0.001, 1.234]) {
      const result = RequestSplitSchema.safeParse({ ...lines, parts: [{ lines: [{ line_slug: "l-1", quantity }] }] });
      expect(result.success).toBe(false);
      expect(result.error?.issues[0]?.path).toEqual(["parts", 0, "lines", 0, "quantity"]);
    }
    expect(RequestSplitSchema.safeParse({ ...lines, parts: [{ lines: [{ line_slug: "l-1", quantity: 12.5 }] }] }).success).toBe(true);
  });

  test("keep has one entry per line a part names, with a quantity of 0 or more", () => {
    expect(RequestSplitSchema.safeParse({ ...lines, keep: undefined }).success).toBe(false);
    expect(RequestSplitSchema.safeParse({ ...lines, keep: [] }).success).toBe(false);
    expect(RequestSplitSchema.safeParse({ ...lines, keep: [{ line_slug: "l-9", quantity: 1 }] }).success).toBe(false);
    expect(RequestSplitSchema.safeParse({ ...lines, keep: [{ line_slug: "l-1", quantity: 1 }, { line_slug: "l-1", quantity: 2 }] }).success).toBe(false);
    expect(RequestSplitSchema.safeParse({ ...lines, keep: [{ line_slug: "l-1", quantity: -1 }] }).success).toBe(false);
    expect(RequestSplitSchema.safeParse({ ...lines, keep: [{ line_slug: "l-1", quantity: 0 }] }).success).toBe(true);
  });

  test("reason and idempotency_key", () => {
    expect(RequestSplitSchema.parse(lines).reason).toBeNull();
    expect(RequestSplitSchema.safeParse({ ...lines, reason: "a".repeat(501) }).success).toBe(false);
    expect(RequestSplitSchema.safeParse({ ...lines, idempotency_key: undefined }).success).toBe(false);
  });

  test("the preview has no reason and no idempotency_key", () => {
    const { idempotency_key: _key, ...preview } = lines;
    expect(RequestSplitPreviewSchema.safeParse(preview).success).toBe(true);
    expect(RequestSplitPreviewSchema.safeParse({ ...preview, reason: "x" }).success).toBe(false);
    expect(RequestSplitPreviewSchema.safeParse({ ...preview, idempotency_key: KEY }).success).toBe(false);
  });

  test("the unrefined bases stay extendable for the form (FF02, L397)", () => {
    expect(typeof RequestSplitFieldsSchema.extend).toBe("function");
    expect(typeof RequestSplitPreviewFieldsSchema.extend).toBe("function");
    expect(Object.keys(RequestSplitFieldsSchema.shape).sort()).toEqual(
      ["expected_version", "idempotency_key", "keep", "kind", "parts", "reason"],
    );
  });
});

describe("split: responses", () => {
  test("the preview response", () => {
    const preview = {
      drafts: [
        { slug: "dpo-1", label: "DPO-001", item_count: 2, total_amount: 6_000_000, priority_summary: "PRIORITY", source: "FORECAST_WORK_ORDER" },
        { slug: null, label: "Draft baru 1", item_count: 1, total_amount: 4_000_000, priority_summary: null, source: "MANUAL" },
      ],
      blockers: [],
    };
    expect(ResponseSplitPreviewSchema.safeParse(preview).success).toBe(true);
    expect(ResponseSplitPreviewSchema.safeParse({ ...preview, blockers: undefined }).success).toBe(false);
  });

  test("the write response", () => {
    const origin = { slug: "dpo-1", version: 3, line_count: 2 };
    const created = [{ slug: "dpo-2", version: 1, line_count: 1 }];
    expect(ResponseSplitSchema.safeParse({ origin, created, replayed: false }).success).toBe(true);
    expect(ResponseSplitSchema.safeParse({ origin, created: [], replayed: false }).success).toBe(false);
    expect(ResponseSplitSchema.safeParse({ origin, created }).success).toBe(false);
  });
});

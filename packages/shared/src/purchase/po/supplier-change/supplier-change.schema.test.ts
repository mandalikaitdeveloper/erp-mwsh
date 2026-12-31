import { describe, expect, test } from "bun:test";
import {
  QuerySupplierOptionsSchema,
  RequestSupplierChangeFieldsSchema,
  RequestSupplierChangePreviewFieldsSchema,
  RequestSupplierChangePreviewSchema,
  RequestSupplierChangeSchema,
  ResponseSupplierChangePreviewSchema,
  ResponseSupplierChangeSchema,
  ResponseSupplierOptionsSchema,
} from "./supplier-change.schema.js";

const KEY = "0b1f6c0e-6a43-4f2a-9a3c-5d8d9c2f1e10";
const base = { expected_version: 3, supplier_slug: "pt-baru", note: "Harga lebih baik", idempotency_key: KEY };
const slugs = (n: number) => Array.from({ length: n }, (_, i) => `line-${i + 1}`);

describe("supplier change: request (api.md → Supplier change)", () => {
  test("a whole-draft request: line_slugs missing or null, no target", () => {
    expect(RequestSupplierChangeSchema.safeParse(base).success).toBe(true);
    expect(RequestSupplierChangeSchema.safeParse({ ...base, line_slugs: null }).success).toBe(true);
  });

  test("every request is strict (AB2)", () => {
    expect(RequestSupplierChangeSchema.safeParse({ ...base, recommendation_sign_off_id: "x" }).success).toBe(false);
    expect(RequestSupplierChangeSchema.safeParse({ ...base, unit_price: 10 }).success).toBe(false);
    expect(RequestSupplierChangePreviewSchema.safeParse({ expected_version: 1, supplier_slug: "a", total: 5 }).success).toBe(false);
  });

  test("supplier_slug is required: missing, null, and empty answer 400", () => {
    for (const supplier_slug of [undefined, null, "", "  "]) {
      expect(RequestSupplierChangeSchema.safeParse({ ...base, supplier_slug }).success).toBe(false);
    }
  });

  test("expected_version is an integer of 1 or more", () => {
    expect(RequestSupplierChangeSchema.safeParse({ ...base, expected_version: 0 }).success).toBe(false);
    expect(RequestSupplierChangeSchema.safeParse({ ...base, expected_version: undefined }).success).toBe(false);
  });

  test("line_slugs hold 1 to 100 unique slugs (S22)", () => {
    expect(RequestSupplierChangeSchema.safeParse({ ...base, line_slugs: slugs(1) }).success).toBe(true);
    expect(RequestSupplierChangeSchema.safeParse({ ...base, line_slugs: slugs(100) }).success).toBe(true);
    expect(RequestSupplierChangeSchema.safeParse({ ...base, line_slugs: slugs(101) }).success).toBe(false);
    expect(RequestSupplierChangeSchema.safeParse({ ...base, line_slugs: [] }).success).toBe(false);
    expect(RequestSupplierChangeSchema.safeParse({ ...base, line_slugs: ["a", "a"] }).success).toBe(false);
  });

  test("a target needs a part of the lines (BR2)", () => {
    const target = { kind: "EXISTING", slug: "dpo-9", expected_version: 2 };
    expect(RequestSupplierChangeSchema.safeParse({ ...base, line_slugs: ["a"], target }).success).toBe(true);
    expect(RequestSupplierChangeSchema.safeParse({ ...base, line_slugs: ["a"], target: { kind: "NEW" } }).success).toBe(true);
    const whole = RequestSupplierChangeSchema.safeParse({ ...base, target });
    expect(whole.success).toBe(false);
    expect(whole.error?.issues[0]?.path).toEqual(["target"]);
    expect(RequestSupplierChangeSchema.safeParse({ ...base, line_slugs: null, target: { kind: "NEW" } }).success).toBe(false);
  });

  test("target is a strict union of NEW and EXISTING", () => {
    const withTarget = (target: unknown) => RequestSupplierChangeSchema.safeParse({ ...base, line_slugs: ["a"], target }).success;
    expect(withTarget({ kind: "EXISTING", slug: "dpo-9" })).toBe(false);
    expect(withTarget({ kind: "EXISTING", slug: "", expected_version: 1 })).toBe(false);
    expect(withTarget({ kind: "NEW", slug: "dpo-9" })).toBe(false);
    expect(withTarget({ kind: "OTHER" })).toBe(false);
  });

  test("the note key is required; an empty note parses, because only the service knows the current supplier (draft-move-panel BR11)", () => {
    for (const note of [undefined, null]) {
      expect(RequestSupplierChangeSchema.safeParse({ ...base, note }).success).toBe(false);
    }
    for (const note of ["", "   ", "\u0007"]) {
      expect(RequestSupplierChangeSchema.parse({ ...base, note }).note).toBe("");
    }
    expect(RequestSupplierChangeSchema.safeParse({ ...base, note: "a".repeat(501) }).success).toBe(false);
    expect(RequestSupplierChangeSchema.parse({ ...base, note: "  ok " }).note).toBe("ok");
  });

  test("idempotency_key is a required UUID", () => {
    expect(RequestSupplierChangeSchema.safeParse({ ...base, idempotency_key: undefined }).success).toBe(false);
    expect(RequestSupplierChangeSchema.safeParse({ ...base, idempotency_key: "x" }).success).toBe(false);
  });

  test("the preview request has no note and no idempotency_key", () => {
    expect(RequestSupplierChangePreviewSchema.safeParse({ expected_version: 3, supplier_slug: "pt-baru" }).success).toBe(true);
    expect(RequestSupplierChangePreviewSchema.safeParse({ expected_version: 3, supplier_slug: "pt-baru", note: "x" }).success).toBe(false);
    expect(RequestSupplierChangePreviewSchema.safeParse({ expected_version: 3, supplier_slug: "pt-baru", idempotency_key: KEY }).success).toBe(false);
  });

  test("the unrefined bases stay extendable for the form (FF02, L397)", () => {
    expect(typeof RequestSupplierChangeFieldsSchema.extend).toBe("function");
    expect(typeof RequestSupplierChangePreviewFieldsSchema.extend).toBe("function");
    expect(Object.keys(RequestSupplierChangeFieldsSchema.shape).sort()).toEqual(
      ["expected_version", "idempotency_key", "line_slugs", "lines", "note", "supplier_slug", "target"],
    );
  });
});

describe("supplier change: lines with a quantity (draft-move-panel api.md → Request rules)", () => {
  const line = { line_slug: "line-1", quantity: 3000 };
  const issuesOf = (request: unknown) => RequestSupplierChangeSchema.safeParse(request).error?.issues ?? [];

  test("lines replace line_slugs, with or without a target, in the write and in the preview (BR4, BR6)", () => {
    expect(RequestSupplierChangeSchema.parse({ ...base, lines: [line] }).lines).toEqual([line]);
    expect(RequestSupplierChangeSchema.safeParse({ ...base, lines: [line], target: { kind: "NEW" } }).success).toBe(true);
    expect(RequestSupplierChangeSchema.safeParse({ ...base, lines: [line], target: { kind: "EXISTING", slug: "dpo-9", expected_version: 2 } }).success).toBe(true);
    expect(RequestSupplierChangePreviewSchema.safeParse({ expected_version: 3, supplier_slug: "a", lines: [line] }).success).toBe(true);
  });

  test("lines hold 1 to 100 rows with unique slugs (S22)", () => {
    const rows = (n: number) => slugs(n).map((line_slug) => ({ line_slug, quantity: 1 }));
    expect(RequestSupplierChangeSchema.safeParse({ ...base, lines: rows(100) }).success).toBe(true);
    expect(RequestSupplierChangeSchema.safeParse({ ...base, lines: rows(101) }).success).toBe(false);
    expect(RequestSupplierChangeSchema.safeParse({ ...base, lines: [] }).success).toBe(false);
    expect(issuesOf({ ...base, lines: [line, line] })[0]?.path).toEqual(["lines", 1, "line_slug"]);
  });

  test("AC6: a quantity is above 0 with at most 2 decimals, and the issue sits on its row", () => {
    for (const quantity of [0, -1, 1.234, undefined, null, "3000"]) {
      expect(issuesOf({ ...base, lines: [{ line_slug: "line-1", quantity }] })[0]?.path).toEqual(["lines", 0, "quantity"]);
    }
  });

  test("lines together with line_slugs answer 400 on lines", () => {
    expect(issuesOf({ ...base, lines: [line], line_slugs: ["line-1"] })[0]?.path).toEqual(["lines"]);
    expect(RequestSupplierChangeSchema.safeParse({ ...base, lines: [line], line_slugs: null }).success).toBe(true);
  });

  test("AB2: a row is strict", () => {
    for (const extra of [{ unit_price: 1 }, { priority: "PRIORITY" }, { recommendation_sign_off_id: "x" }]) {
      expect(RequestSupplierChangeSchema.safeParse({ ...base, lines: [{ ...line, ...extra }] }).success).toBe(false);
    }
  });
});

describe("supplier change: options query and responses", () => {
  test("line_slugs of the options query is an optional comma list", () => {
    expect(QuerySupplierOptionsSchema.parse({}).line_slugs).toBeUndefined();
    expect(QuerySupplierOptionsSchema.parse({ line_slugs: "a,b" }).line_slugs).toEqual(["a", "b"]);
    expect(QuerySupplierOptionsSchema.safeParse({ line_slugs: "a,a" }).success).toBe(false);
    expect(QuerySupplierOptionsSchema.safeParse({ line_slugs: "a,,b" }).success).toBe(false);
    expect(QuerySupplierOptionsSchema.safeParse({ line_slugs: slugs(101).join(",") }).success).toBe(false);
    expect(QuerySupplierOptionsSchema.safeParse({ other: "x" }).success).toBe(false);
  });

  test("the options response", () => {
    const supplier = {
      slug: "pt-baru", name: "PT Baru", category: "LOCAL", currency: "IDR", covered_line_count: 2, is_preferred_for: ["line-1"],
      links: [{ line_slug: "line-1", unit_price: 1400, currency: "IDR" }, { line_slug: "line-2", unit_price: null, currency: "IDR" }],
    };
    expect(ResponseSupplierOptionsSchema.safeParse({ line_count: 3, suppliers: [supplier] }).success).toBe(true);
    expect(ResponseSupplierOptionsSchema.safeParse({ line_count: 3, suppliers: [{ ...supplier, category: "GENERAL" }] }).success).toBe(false);
  });

  test("the preview response", () => {
    const preview = {
      drafts: [{ slug: null, label: "Draft baru 1", version: null, total_before: null, total_after: 14_000_000, category_before: null, category_after: "LOCAL", currency_after: "IDR" }],
      lines: [{
        line_slug: "line-1", item_name: "Botol 30 ml", ordered_qty: 10_000, unit_price_before: 1500, unit_price_after: 1400,
        line_total_after: 14_000_000, work_order_ids: [1, 2], priority: "PRIORITY",
      }],
      targets: [{ slug: "dpo-9", label: "DPO-009", version: 2, blocked_cause: null }],
      blockers: [],
      warnings: [],
    };
    expect(ResponseSupplierChangePreviewSchema.safeParse(preview).success).toBe(true);
    expect(ResponseSupplierChangePreviewSchema.safeParse({ ...preview, blockers: undefined }).success).toBe(false);
  });

  test("the write response: target is null for a whole-draft change", () => {
    const origin = { slug: "dpo-1", version: 4, line_count: 3 };
    expect(ResponseSupplierChangeSchema.safeParse({ origin, target: null, replayed: false }).success).toBe(true);
    expect(ResponseSupplierChangeSchema.safeParse({ origin, target: { slug: "dpo-2", version: 1, created: true }, replayed: true }).success).toBe(true);
    expect(ResponseSupplierChangeSchema.safeParse({ origin, target: null }).success).toBe(false);
  });
});

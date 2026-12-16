import { describe, expect, test } from "bun:test";
import { z } from "zod";
import { LIST_TAKE_DEFAULT, LIST_TAKE_MAX } from "../../lib/boundary.js";
import {
  ParamQCPenyerahanSchema,
  QC_PENYERAHAN_ERROR_CODE,
  QC_PENYERAHAN_SUBMIT_MAX_LINES,
  QueryQCPenyerahanSchema,
  RequestQCPenyerahanReverseSchema,
  RequestQCPenyerahanSubmitSchema,
  ResponseQCPenyerahanListSchema,
  ResponseQCPenyerahanPrintSchema,
  ResponseQCPenyerahanSchema,
} from "./penyerahan.schema.js";

// S4-2b T4 contract of /api/app/qc/penyerahan (po-qc-items api.md → New endpoints (S4-2), BR38–BR45).

const KEY = "4f42e875-6912-4239-a98e-e589e9240564";

const issuePaths = (result: z.ZodSafeParseResult<unknown>): string[] =>
  result.success ? [] : result.error.issues.map((issue) => issue.path.join("."));

const item = { id: "7b0e1d2c-3f4a-4b5c-8d6e-9f0a1b2c3d4e", sku: "SHR-10", name: "Shrink 10", type: "RM" };

const row = {
  slug: "pyr-a", penyerahan_number: "QCP-202612-0001", status: "POSTED",
  incoming: { slug: "incoming-a", incoming_number: "QCI-202612-0001" },
  po: { slug: "po-a", po_number: "PO-202612-0001" },
  destination_kind: "RM", destination_warehouse: { slug: "gudang-rm", name: "Gudang RM" }, line_count: 1,
  created_at: "2026-12-15T02:00:00.000Z", submitted_at: "2026-12-15T03:00:00.000Z",
};

const postedLine = {
  slug: "pyr-line-a", lot: { slug: "lot-a", lot_code: "LOT-202612-0001", supplier_batch: null },
  item, unit: { id: 12, name: "ROLL" }, item_unit_ratio: { n: "500", d: "1" }, item_unit: { id: 3, name: "PCS" },
  remaining_good_qty: 0, qty: 3, item_unit_qty: 1500,
};

const detail = {
  ...row, version: 2, qc_warehouse: { slug: "gudang-qc", name: "Gudang QC" }, submitted_by: "qc@test.local",
  reversed_by: null, reversed_at: null, reverse_reason: null, lines: [postedLine],
};

describe("QueryQCPenyerahanSchema (paged list, ADR 0026)", () => {
  test("take follows zListTake: default, 1 to 500, whole numbers", () => {
    expect(QueryQCPenyerahanSchema.parse({}).take).toBe(LIST_TAKE_DEFAULT);
    expect(QueryQCPenyerahanSchema.parse({ take: "50" }).take).toBe(50);
    expect(QueryQCPenyerahanSchema.parse({ take: String(LIST_TAKE_MAX) }).take).toBe(LIST_TAKE_MAX);
    for (const take of ["0", "501", "2.5"]) expect(QueryQCPenyerahanSchema.safeParse({ take }).success).toBe(false);
  });

  test("filters by status, destination type, and search; refuses unknown values", () => {
    const parsed = QueryQCPenyerahanSchema.parse({ page: "2", status: "DRAFT", destination_kind: "FG", search: " QCP " });
    expect(parsed).toMatchObject({ page: 2, status: "DRAFT", destination_kind: "FG", search: "QCP" });
    expect(QueryQCPenyerahanSchema.parse({ search: "  " }).search).toBeUndefined();
    expect(QueryQCPenyerahanSchema.safeParse({ status: "CANCELLED" }).success).toBe(false);
    expect(QueryQCPenyerahanSchema.safeParse({ destination_kind: "WIP" }).success).toBe(false);
    expect(QueryQCPenyerahanSchema.safeParse({ search: "x".repeat(101) }).success).toBe(false);
  });

  test("the list window refuses a page beyond 10,000 rows", () => {
    expect(QueryQCPenyerahanSchema.safeParse({ page: "201", take: "50" }).success).toBe(false);
  });

  test("the param names one document", () => {
    expect(ParamQCPenyerahanSchema.safeParse({ slug: "pyr-a" }).success).toBe(true);
    expect(ParamQCPenyerahanSchema.safeParse({ slug: "" }).success).toBe(false);
  });
});

describe("ResponseQCPenyerahanListSchema", () => {
  test("parses a page of rows; a DRAFT has no number, no submit time, and maybe no main Warehouse", () => {
    const draft = { ...row, slug: "pyr-d", penyerahan_number: null, status: "DRAFT", destination_warehouse: null, submitted_at: null };
    const parsed = ResponseQCPenyerahanListSchema.parse({
      items: [row, draft], total: 2, page: 1, take: 50, query: QueryQCPenyerahanSchema.parse({ take: "50" }),
    });
    expect(parsed.items.map((entry) => entry.status)).toEqual(["POSTED", "DRAFT"]);
    expect(parsed.items[0]?.created_at).toBeInstanceOf(Date);
    expect(parsed.items[1]?.penyerahan_number).toBeNull();
  });

  test("refuses a row without its incoming or with a negative line count", () => {
    const { incoming: _incoming, ...withoutIncoming } = row;
    const page = { total: 1, page: 1, take: 25, query: QueryQCPenyerahanSchema.parse({}) };
    expect(ResponseQCPenyerahanListSchema.safeParse({ ...page, items: [withoutIncoming] }).success).toBe(false);
    expect(ResponseQCPenyerahanListSchema.safeParse({ ...page, items: [{ ...row, line_count: -1 }] }).success).toBe(false);
  });
});

describe("ResponseQCPenyerahanSchema (detail, submit and reverse result)", () => {
  test("a POSTED document carries its lines with the item identity, qty, and item_unit_qty (BR29, AC50)", () => {
    const parsed = ResponseQCPenyerahanSchema.parse(detail);
    expect(parsed.version).toBe(2);
    expect(parsed.lines[0]?.item.sku).toBe("SHR-10");
    expect(parsed.lines[0]?.qty).toBe(3);
    expect(parsed.lines[0]?.item_unit_qty).toBe(1500);
  });

  test("a DRAFT line has the remaining GOOD and no qty (BR40)", () => {
    const draftLine = { ...postedLine, remaining_good_qty: 5, qty: null, item_unit_qty: null };
    const draft = { ...detail, penyerahan_number: null, status: "DRAFT", submitted_at: null, submitted_by: null, lines: [draftLine] };
    const parsed = ResponseQCPenyerahanSchema.parse(draft);
    expect(parsed.lines[0]?.qty).toBeNull();
    expect(parsed.lines[0]?.remaining_good_qty).toBe(5);
  });

  test("a REVERSED document carries the reversal fields", () => {
    const parsed = ResponseQCPenyerahanSchema.parse({
      ...detail, status: "REVERSED", reversed_by: "qc@test.local", reversed_at: "2026-12-16T03:00:00.000Z", reverse_reason: "Salah lot",
    });
    expect(parsed.reversed_at).toBeInstanceOf(Date);
    expect(parsed.reverse_reason).toBe("Salah lot");
  });

  test("refuses a line without the item, a negative quantity, or an unknown status", () => {
    const { item: _item, ...withoutItem } = postedLine;
    expect(ResponseQCPenyerahanSchema.safeParse({ ...detail, lines: [withoutItem] }).success).toBe(false);
    expect(ResponseQCPenyerahanSchema.safeParse({ ...detail, lines: [{ ...postedLine, qty: -1 }] }).success).toBe(false);
    expect(ResponseQCPenyerahanSchema.safeParse({ ...detail, status: "CANCELLED" }).success).toBe(false);
  });
});

describe("RequestQCPenyerahanSubmitSchema (Ajukan, BR39, BR40)", () => {
  const line = (index: number, qty = 1) => ({ line_slug: `pyr-line-${index}`, qty });
  const submit = (lines: unknown) => RequestQCPenyerahanSubmitSchema.safeParse({ expected_version: 1, idempotency_key: KEY, lines });

  test("accepts 1 to 200 lines with a quantity of at most 2 decimals", () => {
    expect(QC_PENYERAHAN_SUBMIT_MAX_LINES).toBe(200);
    expect(submit([line(1, 2.25)]).success).toBe(true);
    expect(submit(Array.from({ length: 200 }, (_value, index) => line(index))).success).toBe(true);
  });

  test("refuses 0 or 201 lines", () => {
    expect(issuePaths(submit([]))).toEqual(["lines"]);
    expect(issuePaths(submit(Array.from({ length: 201 }, (_value, index) => line(index))))).toEqual(["lines"]);
  });

  test("refuses a duplicate line_slug at the second line", () => {
    expect(issuePaths(submit([line(1), line(2), line(1)]))).toEqual(["lines.2.line_slug"]);
  });

  test("refuses a qty of 0 or with 3 decimals, and an empty line_slug", () => {
    expect(issuePaths(submit([line(1, 0)]))).toEqual(["lines.0.qty"]);
    expect(issuePaths(submit([line(1, 1.125)]))).toEqual(["lines.0.qty"]);
    expect(issuePaths(submit([{ line_slug: "", qty: 1 }]))).toEqual(["lines.0.line_slug"]);
  });

  test("needs the version and a UUID idempotency key; refuses server-owned fields", () => {
    expect(RequestQCPenyerahanSubmitSchema.safeParse({ idempotency_key: KEY, lines: [line(1)] }).success).toBe(false);
    expect(RequestQCPenyerahanSubmitSchema.safeParse({ expected_version: 1, idempotency_key: "x", lines: [line(1)] }).success).toBe(false);
    expect(RequestQCPenyerahanSubmitSchema.safeParse({ expected_version: 1, idempotency_key: KEY, lines: [line(1)], status: "POSTED" }).success).toBe(false);
    expect(submit([{ ...line(1), lot_slug: "lot-a" }]).success).toBe(false);
  });
});

describe("RequestQCPenyerahanReverseSchema (Balik, BR42)", () => {
  const reverse = (reason: unknown) => RequestQCPenyerahanReverseSchema.safeParse({ expected_version: 2, idempotency_key: KEY, reason });

  test("needs a reason of 1 to 500 characters", () => {
    expect(reverse("Salah lot").success).toBe(true);
    expect(reverse("x".repeat(500)).success).toBe(true);
    expect(issuePaths(reverse("   "))).toEqual(["reason"]);
    expect(issuePaths(reverse("x".repeat(501)))).toEqual(["reason"]);
    expect(issuePaths(reverse("a\u0000b"))).toEqual(["reason"]);
    expect(RequestQCPenyerahanReverseSchema.safeParse({ expected_version: 2, idempotency_key: KEY }).success).toBe(false);
  });
});

describe("ResponseQCPenyerahanPrintSchema (Cetak, AC67)", () => {
  const print = {
    penyerahan_number: "QCP-202612-0001", status: "POSTED", submitted_at: "2026-12-15T03:00:00.000Z", submitted_by: "qc@test.local",
    qc_warehouse: { slug: "gudang-qc", name: "Gudang QC" }, destination_warehouse: { slug: "gudang-rm", name: "Gudang RM" },
    incoming: { incoming_number: "QCI-202612-0001" }, po: { po_number: "PO-202612-0001" }, supplier: { name: "Supplier A" },
    lines: [{ lot_code: "LOT-202612-0001", item, qty: 3, unit: { id: 12, name: "ROLL" }, item_unit_qty: 1500, item_unit: { id: 3, name: "PCS" } }],
  };

  test("parses a POSTED or REVERSED document with its lines", () => {
    expect(ResponseQCPenyerahanPrintSchema.parse(print).lines[0]?.item.sku).toBe("SHR-10");
    expect(ResponseQCPenyerahanPrintSchema.safeParse({ ...print, status: "REVERSED" }).success).toBe(true);
  });

  test("a DRAFT is never printed; a line needs its quantity", () => {
    expect(ResponseQCPenyerahanPrintSchema.safeParse({ ...print, status: "DRAFT" }).success).toBe(false);
    expect(ResponseQCPenyerahanPrintSchema.safeParse({ ...print, penyerahan_number: null }).success).toBe(false);
    const { qty: _qty, ...withoutQty } = print.lines[0]!;
    expect(ResponseQCPenyerahanPrintSchema.safeParse({ ...print, lines: [withoutQty] }).success).toBe(false);
  });
});

describe("QC_PENYERAHAN_ERROR_CODE (api.md → Error codes (S4-2))", () => {
  test("names every code of the submit, reverse, and print paths", () => {
    expect(QC_PENYERAHAN_ERROR_CODE).toEqual({
      QC_PENYERAHAN_STATE_INVALID: "QC_PENYERAHAN_STATE_INVALID",
      QC_PENYERAHAN_QTY_INVALID: "QC_PENYERAHAN_QTY_INVALID",
      QC_PENYERAHAN_LINE_INVALID: "QC_PENYERAHAN_LINE_INVALID",
      QC_ITEM_UNIT_QTY_INVALID: "QC_ITEM_UNIT_QTY_INVALID",
      WAREHOUSE_MAIN_NOT_SET: "WAREHOUSE_MAIN_NOT_SET",
      STALE_VERSION: "STALE_VERSION",
      IDEMPOTENCY_CONFLICT: "IDEMPOTENCY_CONFLICT",
      STOCK_INSUFFICIENT: "STOCK_INSUFFICIENT",
      STOCK_WAREHOUSE_FROZEN: "STOCK_WAREHOUSE_FROZEN",
    });
  });
});

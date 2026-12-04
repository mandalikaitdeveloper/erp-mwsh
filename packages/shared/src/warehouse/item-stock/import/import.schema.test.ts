import { describe, expect, test } from "bun:test";
import type { z } from "zod";
import {
  ITEM_STOCK_IMPORT_ERROR_CODE,
  ITEM_STOCK_IMPORT_HEADERS,
  ITEM_STOCK_IMPORT_MAX_BYTES,
  ITEM_STOCK_IMPORT_MAX_ROWS,
  ITEM_STOCK_IMPORT_PREVIEW_ROW_RESULT,
  ITEM_STOCK_IMPORT_STATE,
  ITEM_STOCK_IMPORT_STATUS_ROW_RESULT,
  ITEM_STOCK_IMPORT_TEMPLATE_MAX_ROWS,
  ParamItemStockImportSchema,
  RequestExecuteItemStockImportSchema,
  RequestPreviewItemStockImportSchema,
  ResponseEnqueueItemStockImportSchema,
  ResponseItemStockImportPreviewSchema,
  ResponseItemStockImportStatusSchema,
  checkItemStockImportHeaders,
} from "./import.schema.ts";

const IMPORT_ID = "4b6c2f0e-6d5c-4f43-9a52-0c2f1f1d9a10";

describe("constants (N1, BR46)", () => {
  test("limits", () => {
    expect(ITEM_STOCK_IMPORT_MAX_BYTES).toBe(5 * 1024 * 1024);
    expect(ITEM_STOCK_IMPORT_MAX_ROWS).toBe(10_000);
    expect(ITEM_STOCK_IMPORT_TEMPLATE_MAX_ROWS).toBe(10_000);
  });
  test("headers", () => {
    expect(ITEM_STOCK_IMPORT_HEADERS).toEqual({ sku: "SKU", qty: "QTY" });
  });
  test("state and row result lists", () => {
    expect([...ITEM_STOCK_IMPORT_STATE]).toEqual(["QUEUED", "RUNNING", "DONE", "FAILED"]);
    expect([...ITEM_STOCK_IMPORT_PREVIEW_ROW_RESULT]).toEqual(["VALID", "SKIPPED", "ERROR"]);
    expect([...ITEM_STOCK_IMPORT_STATUS_ROW_RESULT]).toEqual(["SKIPPED", "FAILED"]);
  });
  test("error codes", () => {
    expect([...ITEM_STOCK_IMPORT_ERROR_CODE]).toEqual([
      "IMPORT_FILE_EMPTY",
      "IMPORT_FILE_INVALID",
      "IMPORT_HEADER_INVALID",
      "IMPORT_IN_PROGRESS",
      "IMPORT_NO_VALID_ROWS",
      "IMPORT_NOT_FOUND",
      "IMPORT_TEMPLATE_TOO_LARGE",
    ]);
  });
});

describe("checkItemStockImportHeaders (AC71, A19)", () => {
  test("SKU,QTY is accepted", () => {
    expect(checkItemStockImportHeaders(["SKU", "QTY"])).toEqual({ ok: true });
  });
  test("trim and upper case: ` sku , qty `", () => {
    expect(checkItemStockImportHeaders([" sku ", " qty "])).toEqual({ ok: true });
  });
  test("any column order", () => {
    expect(checkItemStockImportHeaders(["QTY", "SKU"])).toEqual({ ok: true });
  });
  test("an extra column is refused and named: SKU,QTY,NOTE", () => {
    const result = checkItemStockImportHeaders(["SKU", "QTY", "note"]);
    expect(result).toMatchObject({ ok: false, column: "NOTE" });
    expect(result.ok === false && result.message).toContain("NOTE");
  });
  test("a missing QTY is refused and named", () => {
    const result = checkItemStockImportHeaders(["SKU"]);
    expect(result).toMatchObject({ ok: false, column: "QTY" });
    expect(result.ok === false && result.message).toContain("QTY");
  });
  test("a missing SKU is refused and named", () => {
    expect(checkItemStockImportHeaders(["QTY"])).toMatchObject({ ok: false, column: "SKU" });
  });
  test("a repeated column is refused and named", () => {
    expect(checkItemStockImportHeaders(["SKU", "QTY", "sku"])).toMatchObject({ ok: false, column: "SKU" });
  });
  test("an empty column name is refused", () => {
    expect(checkItemStockImportHeaders(["SKU", "QTY", "  "])).toMatchObject({ ok: false, column: "" });
  });
  test("no header at all is refused", () => {
    expect(checkItemStockImportHeaders([])).toMatchObject({ ok: false });
  });
  test("a delimiter inside one cell is refused: SKU|QTY and SKU,QTY;NOTE", () => {
    expect(checkItemStockImportHeaders(["SKU|QTY"])).toMatchObject({ ok: false, column: "SKU|QTY" });
    expect(checkItemStockImportHeaders(["SKU", "QTY;NOTE"])).toMatchObject({ ok: false, column: "QTY;NOTE" });
  });
  test("the first offending column wins, in file order", () => {
    expect(checkItemStockImportHeaders(["FOO", "BAR"])).toMatchObject({ ok: false, column: "FOO" });
  });
  test("a long column name is cut at 100 characters (S22)", () => {
    const result = checkItemStockImportHeaders(["SKU", "QTY", "x".repeat(300)]);
    expect(result.ok === false && result.column?.length).toBe(100);
    expect(result.ok === false && result.message.length).toBeLessThan(300);
  });
});

describe("RequestPreviewItemStockImportSchema (form field next to the file)", () => {
  test("location_slug is trimmed", () => {
    expect(RequestPreviewItemStockImportSchema.parse({ location_slug: "  gfg-sby " })).toEqual({ location_slug: "gfg-sby" });
  });
  test("location_slug is required, not empty, at most 255", () => {
    expect(RequestPreviewItemStockImportSchema.safeParse({}).success).toBe(false);
    expect(RequestPreviewItemStockImportSchema.safeParse({ location_slug: "  " }).success).toBe(false);
    expect(RequestPreviewItemStockImportSchema.safeParse({ location_slug: "a".repeat(256) }).success).toBe(false);
  });
  test("the body is strict: no month, date, type, or other field (BR44, A21)", () => {
    for (const extra of ["period" + "_month", "occurred_on", "date", "item_type", "stock_condition"]) {
      expect(RequestPreviewItemStockImportSchema.safeParse({ location_slug: "gfg-sby", [extra]: "x" }).success).toBe(false);
    }
  });
});

describe("RequestExecuteItemStockImportSchema and ParamItemStockImportSchema", () => {
  test("execute holds import_id only", () => {
    expect(RequestExecuteItemStockImportSchema.parse({ import_id: IMPORT_ID })).toEqual({ import_id: IMPORT_ID });
  });
  test("execute is strict: no idempotency_key, no month", () => {
    expect(RequestExecuteItemStockImportSchema.safeParse({ import_id: IMPORT_ID, idempotency_key: IMPORT_ID }).success).toBe(false);
    expect(RequestExecuteItemStockImportSchema.safeParse({ import_id: IMPORT_ID, ["period" + "_month"]: "2026-12" }).success).toBe(false);
  });
  test("a bad uuid is refused", () => {
    expect(RequestExecuteItemStockImportSchema.safeParse({ import_id: "abc" }).success).toBe(false);
    expect(ParamItemStockImportSchema.safeParse({ import_id: "abc" }).success).toBe(false);
    expect(ParamItemStockImportSchema.parse({ import_id: IMPORT_ID })).toEqual({ import_id: IMPORT_ID });
  });
  test("the enqueue response holds import_id and a state", () => {
    expect(ResponseEnqueueItemStockImportSchema.parse({ import_id: IMPORT_ID, state: "QUEUED" })).toEqual({ import_id: IMPORT_ID, state: "QUEUED" });
    expect(ResponseEnqueueItemStockImportSchema.safeParse({ import_id: IMPORT_ID, state: "queued" }).success).toBe(false);
    expect(ResponseEnqueueItemStockImportSchema.safeParse({ import_id: IMPORT_ID, state: "QUEUED", jobId: "x" }).success).toBe(false);
  });
});

const previewRows: Array<Record<string, unknown>> = [
  { row_number: 2, sku: "GOR-30", qty: 12, result: "VALID", message: null },
  { row_number: 3, sku: "GOR-31", qty: null, result: "SKIPPED", message: null },
  { row_number: 4, sku: "GOR-32", qty: null, result: "ERROR", message: "Jumlah bukan angka. Pakai angka saja, contoh 12 atau 2,5." },
];
const preview = (override: Record<string, unknown> = {}): Record<string, unknown> => ({
  import_id: IMPORT_ID,
  location: { slug: "gfg-sby", name: "Gudang FG Surabaya" },
  counts: { valid: 1, skipped: 1, error: 1 },
  rows: previewRows,
  ...override,
});

describe("ResponseItemStockImportPreviewSchema (AC71, AC88)", () => {
  test("a consistent preview parses", () => {
    expect(ResponseItemStockImportPreviewSchema.parse(preview())).toEqual(preview() as never);
  });
  test("counts must equal the rows", () => {
    expect(ResponseItemStockImportPreviewSchema.safeParse(preview({ counts: { valid: 2, skipped: 1, error: 1 } })).success).toBe(false);
  });
  test("an ERROR row needs a message; a VALID row has none", () => {
    const noMessage = previewRows.map((row) => (row.result === "ERROR" ? { ...row, message: null } : row));
    expect(ResponseItemStockImportPreviewSchema.safeParse(preview({ rows: noMessage })).success).toBe(false);
    const validMessage = previewRows.map((row) => (row.result === "VALID" ? { ...row, message: "x" } : row));
    expect(ResponseItemStockImportPreviewSchema.safeParse(preview({ rows: validMessage })).success).toBe(false);
  });
  test("a VALID row has a qty above 0", () => {
    const zero = previewRows.map((row) => (row.result === "VALID" ? { ...row, qty: 0 } : row));
    expect(ResponseItemStockImportPreviewSchema.safeParse(preview({ rows: zero })).success).toBe(false);
    const missing = previewRows.map((row) => (row.result === "VALID" ? { ...row, qty: null } : row));
    expect(ResponseItemStockImportPreviewSchema.safeParse(preview({ rows: missing })).success).toBe(false);
  });
  test("row_number starts at 2 (the header is line 1)", () => {
    const first = previewRows.map((row, index) => (index === 0 ? { ...row, row_number: 1 } : row));
    expect(ResponseItemStockImportPreviewSchema.safeParse(preview({ rows: first })).success).toBe(false);
  });
  test("row_number is a physical line: blank lines allow lines above 10,001 (I8)", () => {
    const withLine = (row_number: number): unknown[] => previewRows.map((row, index) => (index === 0 ? { ...row, row_number } : row));
    const statusWithLine = (row_number: number): Record<string, unknown> =>
      status({ rows: [{ row_number, sku: "A", result: "SKIPPED", message: "x" }, { row_number: 5, sku: "B", result: "FAILED", message: "y" }] });
    for (const line of [10_500, 5_000_000]) {
      expect(ResponseItemStockImportPreviewSchema.safeParse(preview({ rows: withLine(line) })).success).toBe(true);
      expect(ResponseItemStockImportStatusSchema.safeParse(statusWithLine(line)).success).toBe(true);
    }
    for (const line of [1, 0, 2.5, ITEM_STOCK_IMPORT_MAX_BYTES + 1]) {
      expect(ResponseItemStockImportPreviewSchema.safeParse(preview({ rows: withLine(line) })).success).toBe(false);
      expect(ResponseItemStockImportStatusSchema.safeParse(statusWithLine(line)).success).toBe(false);
    }
  });
  test("rows hold at most 10,000 data rows", () => {
    const rows = Array.from({ length: ITEM_STOCK_IMPORT_MAX_ROWS + 1 }, (_, index) => ({
      row_number: index + 2, sku: `S-${index}`, qty: null, result: "SKIPPED", message: null,
    }));
    expect(ResponseItemStockImportPreviewSchema.safeParse(preview({ rows, counts: { valid: 0, skipped: rows.length, error: 0 } })).success).toBe(false);
  });
  test("an unknown top-level field is refused (strict)", () => {
    expect(ResponseItemStockImportPreviewSchema.safeParse(preview({ extra: 1 })).success).toBe(false);
  });
});

const status = (override: Record<string, unknown> = {}): Record<string, unknown> => ({
  import_id: IMPORT_ID,
  state: "DONE",
  total: 5,
  processed: 5,
  posted: 3,
  skipped: 1,
  failed: 1,
  failed_reason: null,
  rows: [
    { row_number: 3, sku: "GOR-31", result: "SKIPPED", message: "Item sudah punya stok di gudang ini." },
    { row_number: 5, sku: "GOR-33", result: "FAILED", message: "Item ada di Sampah." },
  ],
  ...override,
});

describe("ResponseItemStockImportStatusSchema (api.md → Response shapes)", () => {
  test("a DONE status with posted + skipped + failed = total parses", () => {
    expect(ResponseItemStockImportStatusSchema.parse(status())).toEqual(status() as never);
  });
  test("DONE counts must sum to total", () => {
    expect(ResponseItemStockImportStatusSchema.safeParse(status({ posted: 4 })).success).toBe(false);
  });
  test("processed cannot pass total", () => {
    expect(ResponseItemStockImportStatusSchema.safeParse(status({ processed: 6 })).success).toBe(false);
  });
  test("QUEUED and RUNNING have empty rows[] and no failed_reason", () => {
    const running = { state: "RUNNING", processed: 2, posted: 0, skipped: 1, failed: 1, rows: [] };
    expect(ResponseItemStockImportStatusSchema.safeParse(status(running)).success).toBe(true);
    expect(ResponseItemStockImportStatusSchema.safeParse(status({ ...running, rows: status().rows })).success).toBe(false);
    expect(ResponseItemStockImportStatusSchema.safeParse(status({ ...running, failed_reason: "x" })).success).toBe(false);
  });
  test("FAILED needs a fixed failed_reason; the other states have null (E04)", () => {
    const failed = { state: "FAILED", processed: 2, posted: 0, skipped: 1, failed: 1 };
    expect(ResponseItemStockImportStatusSchema.safeParse(status({ ...failed, failed_reason: null })).success).toBe(false);
    expect(ResponseItemStockImportStatusSchema.safeParse(status({ ...failed, failed_reason: "Impor gagal. Coba lagi." })).success).toBe(true);
    expect(ResponseItemStockImportStatusSchema.safeParse(status({ failed_reason: "x" })).success).toBe(false);
  });
  test("a row result is SKIPPED or FAILED only", () => {
    const rows = [{ row_number: 3, sku: "A", result: "VALID", message: "x" }];
    expect(ResponseItemStockImportStatusSchema.safeParse(status({ rows })).success).toBe(false);
  });
  test("a row carries a reason (an empty QTY skip is not in rows[])", () => {
    const rows = [{ row_number: 3, sku: "A", result: "SKIPPED", message: null }];
    expect(ResponseItemStockImportStatusSchema.safeParse(status({ rows })).success).toBe(false);
  });
  test("state outside the list is refused", () => {
    expect(ResponseItemStockImportStatusSchema.safeParse(status({ state: "completed" })).success).toBe(false);
  });
  test("an unknown field is refused (strict)", () => {
    expect(ResponseItemStockImportStatusSchema.safeParse(status({ progress: 50 })).success).toBe(false);
  });
});

describe("no month or date key in any import schema (BR44, S7d-3)", () => {
  const FORBIDDEN = /period|month|date|_on$|_at$|time/i;
  const keys = (schema: z.ZodType): string[] => {
    const def = (schema as unknown as { _zod: { def: Record<string, unknown> } })._zod.def;
    const found: string[] = [];
    const visit = (node: unknown): void => {
      if (!node || typeof node !== "object") return;
      const n = node as { _zod?: { def: Record<string, unknown> } };
      const d = n._zod?.def;
      if (!d) return;
      if (d.type === "object" && typeof d.shape === "object" && d.shape) {
        for (const [key, child] of Object.entries(d.shape as Record<string, unknown>)) {
          found.push(key);
          visit(child);
        }
      }
      for (const nested of [d.element, d.innerType, d.in, d.out]) visit(nested);
    };
    visit({ _zod: { def } });
    return found;
  };
  const schemas: Array<[string, z.ZodType]> = [
    ["RequestPreview", RequestPreviewItemStockImportSchema],
    ["RequestExecute", RequestExecuteItemStockImportSchema],
    ["Param", ParamItemStockImportSchema],
    ["Enqueue", ResponseEnqueueItemStockImportSchema],
    ["Preview", ResponseItemStockImportPreviewSchema],
    ["Status", ResponseItemStockImportStatusSchema],
  ];
  test.each(schemas)("%s", (_name, schema) => {
    const all = keys(schema);
    expect(all.length).toBeGreaterThan(0);
    expect(all.filter((key) => FORBIDDEN.test(key))).toEqual([]);
  });
});

import { describe, expect, test } from "bun:test";
import { hasListWindow } from "../../../lib/boundary.ts";
import {
  ParamItemStockSalesImportRunSchema,
  ParamItemStockSalesImportSchema,
  QueryItemStockSalesImportLineSchema,
  QueryItemStockSalesImportSchema,
  RequestCancelItemStockSalesImportSchema,
  RequestExecuteItemStockSalesImportSchema,
  RequestPreviewItemStockSalesImportSchema,
  ResponseEnqueueItemStockSalesImportSchema,
  ResponseItemStockSalesImportLineListSchema,
  ResponseItemStockSalesImportLineSchema,
  ResponseItemStockSalesImportListSchema,
  ResponseItemStockSalesImportPreviewSchema,
  ResponseItemStockSalesImportSchema,
  ResponseItemStockSalesImportStatusSchema,
} from "./outlet-sales.schema.ts";

const KEY = "4b6c2f0e-6d5c-4f43-9a52-0c2f1f1d9a10";
const IMPORT = "7b6c2f0e-6d5c-4f43-9a52-0c2f1f1d9a22";
const ITEM = "0b6c2f0e-6d5c-4f43-9a52-0c2f1f1d9a11";
const OUTLET = { slug: "otl-tp", code: "OTL-TP", name: "Outlet TP" };

describe("preview form", () => {
  test("sales_date is a date; no other field is accepted", () => {
    expect(RequestPreviewItemStockSalesImportSchema.safeParse({ sales_date: "2026-12-05" }).success).toBe(true);
    expect(RequestPreviewItemStockSalesImportSchema.safeParse({}).success).toBe(false);
    expect(RequestPreviewItemStockSalesImportSchema.safeParse({ sales_date: "05-12-2026" }).success).toBe(false);
    expect(RequestPreviewItemStockSalesImportSchema.safeParse({ sales_date: "2026-02-30" }).success).toBe(false);
    expect(RequestPreviewItemStockSalesImportSchema.safeParse({ sales_date: "2026-12-05", outlet_slug: "x" }).success).toBe(false);
  });
  test("the import id param is a guid", () => {
    expect(ParamItemStockSalesImportRunSchema.safeParse({ import_id: IMPORT }).success).toBe(true);
    expect(ParamItemStockSalesImportRunSchema.safeParse({ import_id: "x" }).success).toBe(false);
  });
});

describe("preview response", () => {
  const validRow = { row_number: 2, outlet_code: "OTL-TP", sku: "GOR-30", qty: 3, kind: "SALE", good_qty: 10, result: "VALID", message: null };
  const returnRow = { row_number: 3, outlet_code: "OTL-TP", sku: "ABC-10", qty: -2, kind: "CUSTOMER_RETURN", good_qty: null, result: "VALID", message: null };
  const skippedRow = { row_number: 4, outlet_code: "OTL-GC", sku: "GOR-30", qty: 0, kind: null, good_qty: null, result: "SKIPPED", message: null };
  const errorRow = { row_number: 5, outlet_code: "OTL-XX", sku: "GOR-30", qty: 1, kind: "SALE", good_qty: null, result: "ERROR", message: "Outlet tidak ditemukan" };
  const preview = {
    import_id: IMPORT,
    sales_date: "2026-12-05",
    counts: { valid: 2, skipped: 1, error: 1 },
    outlets: [{ ...OUTLET, sales_qty: 3, customer_return_qty: 2 }],
    rows: [validRow, returnRow, skippedRow, errorRow],
  };
  test("a preview with VALID, SKIPPED, and ERROR rows parses", () => {
    expect(ResponseItemStockSalesImportPreviewSchema.safeParse(preview).success).toBe(true);
  });
  test("the counts must match the rows", () => {
    expect(ResponseItemStockSalesImportPreviewSchema.safeParse({ ...preview, counts: { valid: 3, skipped: 1, error: 1 } }).success).toBe(false);
  });
  test("an ERROR row needs a message", () => {
    const rows = [validRow, returnRow, skippedRow, { ...errorRow, message: null }];
    expect(ResponseItemStockSalesImportPreviewSchema.safeParse({ ...preview, rows }).success).toBe(false);
  });
  test("a SKIPPED row has qty 0, no kind, and no good_qty", () => {
    const wrong = (row: object) => ResponseItemStockSalesImportPreviewSchema.safeParse({ ...preview, rows: [validRow, returnRow, row, errorRow] }).success;
    expect(wrong(skippedRow)).toBe(true);
    expect(wrong({ ...skippedRow, qty: 2 })).toBe(false);
    expect(wrong({ ...skippedRow, qty: null })).toBe(false);
    expect(wrong({ ...skippedRow, kind: "SALE" })).toBe(false);
    expect(wrong({ ...skippedRow, good_qty: 5 })).toBe(false);
  });
  test("a VALID row has a sign that fits its kind and no message", () => {
    const wrong = (row: object) => ResponseItemStockSalesImportPreviewSchema.safeParse({ ...preview, rows: [row, returnRow, skippedRow, errorRow] }).success;
    expect(wrong({ ...validRow, qty: -3 })).toBe(false);
    expect(wrong({ ...validRow, kind: null })).toBe(false);
    expect(wrong({ ...validRow, qty: null })).toBe(false);
    expect(wrong({ ...validRow, message: "x" })).toBe(false);
  });
  test("an unparsable cell gives qty and kind null on an ERROR row", () => {
    const row = { row_number: 6, outlet_code: "OTL-GC", sku: "GOR-30", qty: null, kind: null, good_qty: null, result: "ERROR", message: "Qty harus bilangan bulat" };
    expect(
      ResponseItemStockSalesImportPreviewSchema.safeParse({ ...preview, counts: { valid: 0, skipped: 0, error: 1 }, outlets: [], rows: [row] }).success,
    ).toBe(true);
  });
  test("row_number starts at 2 and the date is YYYY-MM-DD", () => {
    expect(ResponseItemStockSalesImportPreviewSchema.safeParse({ ...preview, rows: [{ ...validRow, row_number: 1 }, returnRow, skippedRow, errorRow] }).success).toBe(false);
    expect(ResponseItemStockSalesImportPreviewSchema.safeParse({ ...preview, sales_date: "05/12/2026" }).success).toBe(false);
  });
  test("a fractional good_qty or an unknown field is refused", () => {
    expect(ResponseItemStockSalesImportPreviewSchema.safeParse({ ...preview, rows: [{ ...validRow, good_qty: 1.5 }, returnRow, skippedRow, errorRow] }).success).toBe(false);
    expect(ResponseItemStockSalesImportPreviewSchema.safeParse({ ...preview, extra: 1 }).success).toBe(false);
  });
});

describe("execute and status", () => {
  test("execute takes import_id only", () => {
    expect(RequestExecuteItemStockSalesImportSchema.safeParse({ import_id: IMPORT }).success).toBe(true);
    expect(RequestExecuteItemStockSalesImportSchema.safeParse({ import_id: IMPORT, idempotency_key: KEY }).success).toBe(false);
    expect(RequestExecuteItemStockSalesImportSchema.safeParse({}).success).toBe(false);
  });
  test("the enqueue response holds import_id and a state", () => {
    expect(ResponseEnqueueItemStockSalesImportSchema.safeParse({ import_id: IMPORT, state: "QUEUED" }).success).toBe(true);
    expect(ResponseEnqueueItemStockSalesImportSchema.safeParse({ import_id: IMPORT, state: "PAUSED" }).success).toBe(false);
  });
  test("a RUNNING status has no reason, no slug, and no failed row", () => {
    expect(ResponseItemStockSalesImportStatusSchema.safeParse({ state: "RUNNING", failed_reason: null, failed_rows: [], slug: null }).success).toBe(true);
  });
  test("a DONE status names the slug", () => {
    expect(ResponseItemStockSalesImportStatusSchema.safeParse({ state: "DONE", failed_reason: null, failed_rows: [], slug: "ipo-202612-00001" }).success).toBe(true);
    expect(ResponseItemStockSalesImportStatusSchema.safeParse({ state: "DONE", failed_reason: null, failed_rows: [], slug: null }).success).toBe(false);
  });
  test("a FAILED status needs a reason and may list the failed rows; a slug is refused", () => {
    const failedRows = [{ row_number: 2, outlet_code: "OTL-TP", sku: "GOR-30", message: "Stok GOOD tidak cukup" }];
    expect(ResponseItemStockSalesImportStatusSchema.safeParse({ state: "FAILED", failed_reason: "STOCK_INSUFFICIENT", failed_rows: failedRows, slug: null }).success).toBe(true);
    expect(ResponseItemStockSalesImportStatusSchema.safeParse({ state: "FAILED", failed_reason: null, failed_rows: failedRows, slug: null }).success).toBe(false);
    expect(ResponseItemStockSalesImportStatusSchema.safeParse({ state: "FAILED", failed_reason: "ITEM_INVALID", failed_rows: [], slug: "x" }).success).toBe(false);
  });
  test("a reason outside FAILED, and failed rows before the worker ends, are refused", () => {
    expect(ResponseItemStockSalesImportStatusSchema.safeParse({ state: "QUEUED", failed_reason: "ITEM_INVALID", failed_rows: [], slug: null }).success).toBe(false);
    const failedRows = [{ row_number: 2, outlet_code: "OTL-TP", sku: "GOR-30", message: "x" }];
    expect(ResponseItemStockSalesImportStatusSchema.safeParse({ state: "RUNNING", failed_reason: null, failed_rows: failedRows, slug: null }).success).toBe(false);
  });
});

describe("list query", () => {
  test("defaults: page 1, take 25; every filter is optional; the list window gate holds", () => {
    const parsed = QueryItemStockSalesImportSchema.parse({});
    expect(parsed.page).toBe(1);
    expect(parsed.take).toBe(25);
    expect(parsed.sales_date_from).toBeUndefined();
    expect(parsed.status).toBeUndefined();
    expect(hasListWindow(QueryItemStockSalesImportSchema)).toBe(true);
    expect(hasListWindow(QueryItemStockSalesImportLineSchema)).toBe(true);
  });
  test("the dates parse; a range that ends before it starts is refused", () => {
    const parsed = QueryItemStockSalesImportSchema.parse({ sales_date_from: "2026-12-01", sales_date_to: "2026-12-31", outlet: "otl-tp", status: "CANCELLED" });
    expect(parsed.sales_date_from).toBeInstanceOf(Date);
    expect(parsed.outlet).toBe("otl-tp");
    expect(parsed.status).toBe("CANCELLED");
    expect(QueryItemStockSalesImportSchema.safeParse({ sales_date_from: "2026-12-31", sales_date_to: "2026-12-01" }).success).toBe(false);
    expect(QueryItemStockSalesImportSchema.safeParse({ sales_date_from: "x" }).success).toBe(false);
  });
  test("a status outside POSTED and CANCELLED, an empty outlet, and take above 500 are refused", () => {
    expect(QueryItemStockSalesImportSchema.safeParse({ status: "DONE" }).success).toBe(false);
    expect(QueryItemStockSalesImportSchema.safeParse({ outlet: "" }).success).toBe(false);
    expect(QueryItemStockSalesImportSchema.safeParse({ take: "501" }).success).toBe(false);
    expect(QueryItemStockSalesImportSchema.safeParse({ page: "101", take: "100" }).success).toBe(false);
  });
});

describe("list and detail response", () => {
  const row = {
    slug: "ipo-202612-00001",
    document_number: "IPO-202612-00001",
    sales_date: "2026-12-05",
    status: "POSTED",
    outlet_count: 2,
    line_count: 3,
    sales_qty: 5,
    customer_return_qty: 2,
    created_by: "a@b.c",
    posted_at: "2026-12-07T03:00:00.000Z",
  };
  const detail = {
    ...row,
    version: 1,
    original_filename: "penjualan.csv",
    cancelled_by: null,
    cancelled_at: null,
    cancel_reason: null,
    outlets: [{ ...OUTLET, sales_qty: 5, customer_return_qty: 2 }],
  };
  test("a page of rows parses; a negative total or a bad status is refused", () => {
    expect(ResponseItemStockSalesImportListSchema.safeParse({ items: [row], total: 1, page: 1, take: 25 }).success).toBe(true);
    expect(ResponseItemStockSalesImportListSchema.safeParse({ items: [{ ...row, sales_qty: -1 }], total: 1, page: 1, take: 25 }).success).toBe(false);
    expect(ResponseItemStockSalesImportListSchema.safeParse({ items: [{ ...row, status: "DONE" }], total: 1, page: 1, take: 25 }).success).toBe(false);
  });
  test("a POSTED detail has no cancel field; a CANCELLED detail has all three", () => {
    expect(ResponseItemStockSalesImportSchema.safeParse(detail).success).toBe(true);
    const cancelled = { ...detail, status: "CANCELLED", cancelled_by: "c@d.e", cancelled_at: "2026-12-08T03:00:00.000Z", cancel_reason: "Salah tanggal" };
    expect(ResponseItemStockSalesImportSchema.safeParse(cancelled).success).toBe(true);
    expect(ResponseItemStockSalesImportSchema.safeParse({ ...cancelled, cancel_reason: null }).success).toBe(false);
    expect(ResponseItemStockSalesImportSchema.safeParse({ ...detail, cancelled_by: "c@d.e" }).success).toBe(false);
    expect(ResponseItemStockSalesImportSchema.safeParse({ ...detail, status: "CANCELLED" }).success).toBe(false);
  });
  test("the slug param is required and trimmed", () => {
    expect(ParamItemStockSalesImportSchema.parse({ slug: " ipo-1 " }).slug).toBe("ipo-1");
    expect(ParamItemStockSalesImportSchema.safeParse({ slug: "" }).success).toBe(false);
  });
});

describe("lines", () => {
  const sale = { outlet: OUTLET, item: { id: ITEM, sku: "GOR-30", name: "Gor 30" }, qty: 3, kind: "SALE" };
  const customerReturn = { ...sale, qty: -2, kind: "CUSTOMER_RETURN" };
  test("the query has a blank-safe search, an outlet slug, and the list window", () => {
    expect(QueryItemStockSalesImportLineSchema.parse({ search: "   " }).search).toBeUndefined();
    expect(QueryItemStockSalesImportLineSchema.parse({ search: "GOR", outlet: "otl-tp" }).outlet).toBe("otl-tp");
    expect(QueryItemStockSalesImportLineSchema.safeParse({ outlet: "" }).success).toBe(false);
    expect(QueryItemStockSalesImportLineSchema.safeParse({ take: "501" }).success).toBe(false);
  });
  test("a SALE is above 0 and a CUSTOMER_RETURN is below 0", () => {
    expect(ResponseItemStockSalesImportLineSchema.safeParse(sale).success).toBe(true);
    expect(ResponseItemStockSalesImportLineSchema.safeParse(customerReturn).success).toBe(true);
    expect(ResponseItemStockSalesImportLineSchema.safeParse({ ...sale, qty: -3 }).success).toBe(false);
    expect(ResponseItemStockSalesImportLineSchema.safeParse({ ...customerReturn, qty: 2 }).success).toBe(false);
  });
  test("0 and a fraction are refused", () => {
    expect(ResponseItemStockSalesImportLineSchema.safeParse({ ...sale, qty: 0 }).success).toBe(false);
    expect(ResponseItemStockSalesImportLineSchema.safeParse({ ...sale, qty: 1.5 }).success).toBe(false);
  });
  test("a page of lines parses", () => {
    expect(ResponseItemStockSalesImportLineListSchema.safeParse({ items: [sale, customerReturn], total: 2, page: 1, take: 25 }).success).toBe(true);
  });
});

describe("cancel request", () => {
  const body = { reason: "Salah tanggal", expected_version: 1, idempotency_key: KEY };
  test("a valid body parses and the reason is trimmed", () => {
    expect(RequestCancelItemStockSalesImportSchema.parse({ ...body, reason: "  Salah tanggal  " }).reason).toBe("Salah tanggal");
  });
  test("an empty reason, a reason above 500 characters, a bad version, and a bad key are refused", () => {
    expect(RequestCancelItemStockSalesImportSchema.safeParse({ ...body, reason: "   " }).success).toBe(false);
    expect(RequestCancelItemStockSalesImportSchema.safeParse({ ...body, reason: "x".repeat(501) }).success).toBe(false);
    expect(RequestCancelItemStockSalesImportSchema.safeParse({ ...body, reason: "x".repeat(500) }).success).toBe(true);
    expect(RequestCancelItemStockSalesImportSchema.safeParse({ ...body, expected_version: 0 }).success).toBe(false);
    expect(RequestCancelItemStockSalesImportSchema.safeParse({ ...body, expected_version: 1.5 }).success).toBe(false);
    expect(RequestCancelItemStockSalesImportSchema.safeParse({ ...body, idempotency_key: "x" }).success).toBe(false);
  });
  test("an unknown field is refused", () => {
    expect(RequestCancelItemStockSalesImportSchema.safeParse({ ...body, sales_date: "2026-12-05" }).success).toBe(false);
  });
});

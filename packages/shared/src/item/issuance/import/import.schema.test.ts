import { describe, expect, test } from "bun:test";
import {
  checkItemIssuanceImportHeaders, ITEM_ISSUANCE_IMPORT_FAILED_CODE, ITEM_ISSUANCE_IMPORT_HEADERS, ItemIssuanceImportFgRowSchema, ItemIssuanceImportFgQtySchema,
  ItemIssuanceImportRmQtySchema, ItemIssuanceImportRmRowSchema, ItemIssuanceImportSkuSchema,
  RequestExecuteItemIssuanceImportSchema, RequestPreviewItemIssuanceImportSchema, ResponseEnqueueItemIssuanceImportSchema,
  QueryItemIssuanceImportTemplateSchema, ResponseItemIssuanceImportPreviewSchema, ResponseItemIssuanceImportStatusSchema, ParamItemIssuanceImportSchema,
} from "./import.schema.ts";

const importId = "4b6c2f0e-6d5c-4f43-9a52-0c2f1f1d9a10";

describe("header constants (BR8)", () => {
  test("single mode is SKU and QTY", () => {
    expect(ITEM_ISSUANCE_IMPORT_HEADERS).toEqual({ sku: "SKU", qty: "QTY" });
  });
});

describe("single mode rows", () => {
  test("AC11: FG row GOR-30,7", () => {
    expect(ItemIssuanceImportFgRowSchema.parse({ SKU: "GOR-30", QTY: "7" })).toEqual({ SKU: "GOR-30", QTY: 7 });
  });
  test("an FG quantity is a whole number, 0 or more", () => {
    expect(ItemIssuanceImportFgRowSchema.safeParse({ SKU: "A", QTY: "1.5" }).success).toBe(false);
    expect(ItemIssuanceImportFgRowSchema.safeParse({ SKU: "A", QTY: "-1" }).success).toBe(false);
    expect(ItemIssuanceImportFgRowSchema.safeParse({ SKU: "A", QTY: "abc" }).success).toBe(false);
  });
  test("an RM quantity has at most 2 decimals", () => {
    expect(ItemIssuanceImportRmRowSchema.parse({ SKU: "FO-AAA", QTY: "1.5" })).toEqual({ SKU: "FO-AAA", QTY: 1.5 });
    expect(ItemIssuanceImportRmRowSchema.safeParse({ SKU: "FO-AAA", QTY: "1.255" }).success).toBe(false);
  });
  test("the key column is SKU only: CODE and BARCODE rows are refused (BR8)", () => {
    expect(ItemIssuanceImportFgRowSchema.safeParse({ CODE: "A", QTY: "1" }).success).toBe(false);
    expect(ItemIssuanceImportRmRowSchema.safeParse({ BARCODE: "A", QTY: "1" }).success).toBe(false);
  });
});

describe("cell schemas for multi mode", () => {
  test("SKU: trimmed; one leading apostrophe is removed; formula prefixes are refused", () => {
    expect(ItemIssuanceImportSkuSchema.parse("  GOR-30 ")).toBe("GOR-30");
    expect(ItemIssuanceImportSkuSchema.parse("'123")).toBe("123");
    expect(ItemIssuanceImportSkuSchema.safeParse("=1+1").success).toBe(false);
    expect(ItemIssuanceImportSkuSchema.safeParse("''1").success).toBe(false);
    expect(ItemIssuanceImportSkuSchema.safeParse("").success).toBe(false);
  });
  test("quantity cells follow the type rule", () => {
    expect(ItemIssuanceImportFgQtySchema.parse("4")).toBe(4);
    expect(ItemIssuanceImportFgQtySchema.safeParse("4.5").success).toBe(false);
    expect(ItemIssuanceImportRmQtySchema.parse("2")).toBe(2);
    expect(ItemIssuanceImportRmQtySchema.safeParse("0.001").success).toBe(false);
  });
});

describe("header check", () => {
  test("single: exactly SKU and QTY, any order, any case", () => {
    expect(checkItemIssuanceImportHeaders(["SKU", "QTY"])).toEqual({ mode: "single", channel_codes: [] });
    expect(checkItemIssuanceImportHeaders([" qty ", "sku"])).toEqual({ mode: "single", channel_codes: [] });
  });
  test("AC12 and AC16a: multi mode takes channel columns; ALL is a valid column", () => {
    expect(checkItemIssuanceImportHeaders(["SKU", "SHOPEE", "TOKOPEDIA"])).toEqual({ mode: "multi", channel_codes: ["SHOPEE", "TOKOPEDIA"] });
    expect(checkItemIssuanceImportHeaders(["SKU", "ALL", "ONLINE"])).toEqual({ mode: "multi", channel_codes: ["ALL", "ONLINE"] });
  });
  test("AC16b: a column of an inactive channel is a master data check, so the schema accepts the name LAMA", () => {
    expect(checkItemIssuanceImportHeaders(["SKU", "SHOPEE", "LAMA"])).toEqual({ mode: "multi", channel_codes: ["SHOPEE", "LAMA"] });
  });
  test("AC13: CODE or BARCODE refuses the whole file", () => {
    for (const headers of [["CODE", "QTY"], ["BARCODE", "QTY"], ["SKU", "CODE", "QTY"], ["SKU", "BARCODE", "SHOPEE"]]) {
      const result = checkItemIssuanceImportHeaders(headers);
      expect("errors" in result).toBe(true);
    }
  });
  test("a missing SKU, an empty header, a duplicate, and QTY mixed with channels are refused", () => {
    for (const headers of [["QTY"], ["SHOPEE", "TOKOPEDIA"], ["SKU", ""], ["SKU", "A", "a"], ["SKU", "QTY", "SHOPEE"], ["SKU"], []]) {
      const result = checkItemIssuanceImportHeaders(headers);
      expect("errors" in result).toBe(true);
    }
  });
  test("an error message names the offending header", () => {
    const result = checkItemIssuanceImportHeaders(["CODE", "QTY"]);
    expect("errors" in result && result.errors.join(" ")).toContain("CODE");
  });
});

describe("preview request", () => {
  test("single mode sends channel_code; form values arrive as strings", () => {
    expect(RequestPreviewItemIssuanceImportSchema.parse({ year: "2026", month: "10", channel_code: " SHOPEE " }))
      .toEqual({ year: 2026, month: 10, channel_code: "SHOPEE" });
    expect(RequestPreviewItemIssuanceImportSchema.parse({ year: "2026", month: "10" })).toEqual({ year: 2026, month: 10 });
  });
  test("period limits and unknown fields", () => {
    expect(RequestPreviewItemIssuanceImportSchema.safeParse({ year: "2019", month: "10" }).success).toBe(false);
    expect(RequestPreviewItemIssuanceImportSchema.safeParse({ year: "2026", month: "13" }).success).toBe(false);
    expect(RequestPreviewItemIssuanceImportSchema.safeParse({ year: "2026", month: "10", mode: "multi" }).success).toBe(false);
  });
});

describe("preview response", () => {
  const row = (result: string, extra: object = {}) => ({ source_row: 2, sku: "GOR-30", channel_code: "SHOPEE", qty: 7, result, errors: [], ...extra });
  const base = {
    import_id: importId, mode: "single", year: 2026, month: 10, channel_code: "SHOPEE", channels: [],
    total: 4, write: 1, unchanged: 1, locked: 1, invalid: 1, source_rows: 4, empty_cells: 0,
    rows: [row("write"), row("unchanged"), row("locked"), row("error", { qty: null, errors: ["SKU tidak ditemukan"] })],
  };
  test("accepts the four row results with consistent counts", () => {
    expect(ResponseItemIssuanceImportPreviewSchema.safeParse(base).success).toBe(true);
  });
  test("refuses an unknown result and inconsistent counts", () => {
    expect(ResponseItemIssuanceImportPreviewSchema.safeParse({ ...base, rows: [row("create")], total: 1 }).success).toBe(false);
    expect(ResponseItemIssuanceImportPreviewSchema.safeParse({ ...base, write: 2 }).success).toBe(false);
    expect(ResponseItemIssuanceImportPreviewSchema.safeParse({ ...base, total: 5 }).success).toBe(false);
  });
  test("an error row holds an error; another row holds none", () => {
    expect(ResponseItemIssuanceImportPreviewSchema.safeParse({ ...base, rows: [row("error"), ...base.rows.slice(1)] }).success).toBe(false);
    expect(ResponseItemIssuanceImportPreviewSchema.safeParse({ ...base, rows: [row("write", { errors: ["x"] }), ...base.rows.slice(1)] }).success).toBe(false);
  });
  test("multi mode lists its channels and has no single channel", () => {
    const multi = { ...base, mode: "multi", channel_code: null, channels: [{ code: "ALL", name: "All" }, { code: "ONLINE", name: "Online" }] };
    expect(ResponseItemIssuanceImportPreviewSchema.safeParse(multi).success).toBe(true);
    expect(ResponseItemIssuanceImportPreviewSchema.safeParse({ ...multi, channel_code: "ALL" }).success).toBe(false);
    expect(ResponseItemIssuanceImportPreviewSchema.safeParse({ ...multi, channels: [] }).success).toBe(false);
    expect(ResponseItemIssuanceImportPreviewSchema.safeParse({ ...base, channel_code: null }).success).toBe(false);
  });
});

describe("execute, enqueue, param, and status", () => {
  test("execute body is import_id only (period and channel come from the preview)", () => {
    expect(RequestExecuteItemIssuanceImportSchema.safeParse({ import_id: importId }).success).toBe(true);
    expect(RequestExecuteItemIssuanceImportSchema.safeParse({ import_id: importId, year: 2026 }).success).toBe(false);
    expect(RequestExecuteItemIssuanceImportSchema.safeParse({ import_id: "x" }).success).toBe(false);
    expect(ParamItemIssuanceImportSchema.safeParse({ import_id: importId }).success).toBe(true);
  });
  test("enqueue answer is queued", () => {
    expect(ResponseEnqueueItemIssuanceImportSchema.safeParse({ import_id: importId, jobId: importId, state: "queued" }).success).toBe(true);
    expect(ResponseEnqueueItemIssuanceImportSchema.safeParse({ import_id: importId, jobId: importId, state: "running" }).success).toBe(false);
  });
  const status = {
    import_id: importId, state: "completed", total: 10, processed: 10, written: 6, unchanged: 2, skipped_locked: 1, failed: 1,
    warnings: [{ row: 3, sku: "A", channel_code: "SHOPEE", message: "Dilewati: terkunci" }], failed_reason: null,
  };
  test("status holds the counts, at most 100 warnings, and failed_reason", () => {
    expect(ResponseItemIssuanceImportStatusSchema.safeParse(status).success).toBe(true);
    expect(ResponseItemIssuanceImportStatusSchema.safeParse({ ...status, state: "failed", failed_reason: "Import gagal" }).success).toBe(true);
    expect(ResponseItemIssuanceImportStatusSchema.safeParse({ ...status, state: "waiting" }).success).toBe(false);
    const many = Array.from({ length: 101 }, () => status.warnings[0]);
    expect(ResponseItemIssuanceImportStatusSchema.safeParse({ ...status, warnings: many }).success).toBe(false);
  });
  test("the failed code list is RM_ISSUANCE_DISABLED only (BR3)", () => {
    expect(ITEM_ISSUANCE_IMPORT_FAILED_CODE).toEqual(["RM_ISSUANCE_DISABLED"]);
  });
  test("failed_code accepts RM_ISSUANCE_DISABLED and null (BR3)", () => {
    const failed = { ...status, state: "failed", failed_reason: "Import dibatalkan: RM Issuance nonaktif karena FG Forecast aktif." };
    expect(ResponseItemIssuanceImportStatusSchema.parse({ ...failed, failed_code: "RM_ISSUANCE_DISABLED" }).failed_code).toBe("RM_ISSUANCE_DISABLED");
    expect(ResponseItemIssuanceImportStatusSchema.parse({ ...failed, failed_code: null }).failed_code).toBeNull();
  });
  test("a status stored before the release has no failed_code and reads it as null", () => {
    expect("failed_code" in status).toBe(false);
    expect(ResponseItemIssuanceImportStatusSchema.parse(status).failed_code).toBeNull();
  });
  test("failed_code refuses any other string, a wrong case, and a non-string", () => {
    for (const value of ["OTHER", "rm_issuance_disabled", "", 1, false]) {
      expect(ResponseItemIssuanceImportStatusSchema.safeParse({ ...status, failed_code: value }).success).toBe(false);
    }
  });
  test("the status stays strict: an unknown key is refused", () => {
    expect(ResponseItemIssuanceImportStatusSchema.safeParse({ ...status, failed_codes: null }).success).toBe(false);
  });
});

describe("template query (BR13)", () => {
  test("accepts single and multi", () => {
    expect(QueryItemIssuanceImportTemplateSchema.parse({ mode: "single" })).toEqual({ mode: "single" });
    expect(QueryItemIssuanceImportTemplateSchema.parse({ mode: "multi" })).toEqual({ mode: "multi" });
  });
  test("refuses a missing mode, another value, and an extra key", () => {
    expect(QueryItemIssuanceImportTemplateSchema.safeParse({}).success).toBe(false);
    expect(QueryItemIssuanceImportTemplateSchema.safeParse({ mode: "all" }).success).toBe(false);
    expect(QueryItemIssuanceImportTemplateSchema.safeParse({ mode: "SINGLE" }).success).toBe(false);
    expect(QueryItemIssuanceImportTemplateSchema.safeParse({ mode: "single", extra: 1 }).success).toBe(false);
  });
});

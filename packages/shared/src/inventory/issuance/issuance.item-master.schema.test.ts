import { describe, expect, test } from "bun:test";
import {
  FG_ISSUANCE_IMPORT_HEADERS,
  FG_ISSUANCE_REKAP_REPORT_COLUMN_KEYS,
  FG_ISSUANCE_REPORT_COLUMN_KEYS,
  FGIssuanceImportRowSchema,
  QueryFGIssuanceRekapSchema,
  QueryFGIssuanceSchema,
  ResponseFGIssuanceImportRowSchema,
  ResponseFGIssuanceRekapSchema,
  ResponseFGIssuanceSchema,
} from "./fg/issuance.schema.js";
import {
  QueryRMIssuanceSchema,
  RM_ISSUANCE_REKAP_REPORT_COLUMN_KEYS,
  RM_ISSUANCE_REPORT_COLUMN_KEYS,
  ResponseRMIssuanceRekapSchema,
  ResponseRMIssuanceSchema,
} from "./rm/issuance.schema.js";
import {
  RM_ISSUANCE_IMPORT_HEADERS,
  RMIssuanceImportRowSchema,
  ResponseRMIssuanceImportRowSchema,
} from "./rm/import/import.schema.js";

const fgIssuance = {
  fg_slug: "fg-1", fg_sku: "FG-1", fg_name: "Rose", fg_size: null,
  period_qtys: [{ year: 2026, month: 7, qty: 12 }], channels: [{ code: "ONLINE", name: "Online" }],
  total_qty: 12, locked_at: null, locked_by: null, updated_at: new Date(),
};

describe("FG issuance names the item by sku (IM1b)", () => {
  test("responses carry fg_sku, not fg_code", () => {
    expect(ResponseFGIssuanceSchema.safeParse(fgIssuance).success).toBe(true);
    const { fg_sku: _sku, ...withoutSku } = fgIssuance;
    expect(ResponseFGIssuanceSchema.safeParse({ ...withoutSku, fg_code: "FG-1" }).success).toBe(false);
    expect(ResponseFGIssuanceRekapSchema.safeParse({
      fg_slug: "fg-1", fg_sku: "FG-1", fg_name: "Rose", fg_size: null, channels: [], total_qty: 0, locked_at: null, locked_by: null,
    }).success).toBe(true);
  });

  test("sort and report keys use fg_sku", () => {
    expect(QueryFGIssuanceSchema.safeParse({ sortBy: "fg_sku" }).success).toBe(true);
    expect(QueryFGIssuanceSchema.safeParse({ sortBy: "fg_code" }).success).toBe(false);
    expect(QueryFGIssuanceRekapSchema.safeParse({ year: "2026", month: "7", sortBy: "fg_sku" }).success).toBe(true);
    expect(FG_ISSUANCE_REPORT_COLUMN_KEYS).toContain("fg_sku");
    expect(FG_ISSUANCE_REKAP_REPORT_COLUMN_KEYS).toContain("fg_sku");
    expect([...FG_ISSUANCE_REPORT_COLUMN_KEYS, ...FG_ISSUANCE_REKAP_REPORT_COLUMN_KEYS]).not.toContain("fg_code");
  });

  test("the import row key is SKU and the preview row carries sku", () => {
    expect(FG_ISSUANCE_IMPORT_HEADERS.sku).toBe("SKU");
    expect(FGIssuanceImportRowSchema.safeParse({ SKU: "FG-1", QTY: "12" }).success).toBe(true);
    expect(FGIssuanceImportRowSchema.safeParse({ CODE: "FG-1", QTY: "12" }).success).toBe(false);
    expect(ResponseFGIssuanceImportRowSchema.safeParse({ sku: "FG-1", qty: 12, errors: [] }).success).toBe(true);
    expect(ResponseFGIssuanceImportRowSchema.safeParse({ code: "FG-1", qty: 12, errors: [] }).success).toBe(false);
  });
});

describe("RM issuance names the item by sku (IM1b)", () => {
  test("responses carry rm_sku, not rm_barcode", () => {
    const rmIssuance = ResponseRMIssuanceSchema.shape;
    expect(rmIssuance).toHaveProperty("rm_sku");
    expect(rmIssuance).not.toHaveProperty("rm_barcode");
    expect(ResponseRMIssuanceRekapSchema.shape).toHaveProperty("rm_sku");
    expect(ResponseRMIssuanceRekapSchema.shape).not.toHaveProperty("rm_barcode");
  });

  test("sort and report keys use rm_sku", () => {
    expect(QueryRMIssuanceSchema.safeParse({ sortBy: "rm_sku" }).success).toBe(true);
    expect(QueryRMIssuanceSchema.safeParse({ sortBy: "rm_barcode" }).success).toBe(false);
    expect(RM_ISSUANCE_REPORT_COLUMN_KEYS).toContain("rm_sku");
    expect(RM_ISSUANCE_REKAP_REPORT_COLUMN_KEYS).toContain("rm_sku");
    expect([...RM_ISSUANCE_REPORT_COLUMN_KEYS, ...RM_ISSUANCE_REKAP_REPORT_COLUMN_KEYS]).not.toContain("rm_barcode");
  });

  test("the import row key is SKU and the preview row carries sku", () => {
    expect(RM_ISSUANCE_IMPORT_HEADERS.sku).toBe("SKU");
    expect(RMIssuanceImportRowSchema.safeParse({ SKU: "RM-A", QTY: "1.5" }).success).toBe(true);
    expect(RMIssuanceImportRowSchema.safeParse({ BARCODE: "RM-A", QTY: "1.5" }).success).toBe(false);
    expect(ResponseRMIssuanceImportRowSchema.safeParse({ rm_slug: "rm-a", sku: "RM-A", qty: 1.5, errors: [] }).success).toBe(true);
    expect(ResponseRMIssuanceImportRowSchema.safeParse({ rm_slug: "rm-a", barcode: "RM-A", qty: 1.5, errors: [] }).success).toBe(false);
  });
});

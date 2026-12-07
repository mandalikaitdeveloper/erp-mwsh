import { describe, expect, test } from "bun:test";
import { PRODUCTION_RECIPE_REPORT_COLUMN_KEYS } from "../recipe.schema.ts";
import {
  PRODUCTION_RECIPE_IMPORT_HEADERS,
  PRODUCTION_RECIPE_IMPORT_IGNORED_HEADERS,
  PRODUCTION_RECIPE_IMPORT_OPTIONAL_HEADERS,
  PRODUCTION_RECIPE_IMPORT_REQUIRED_HEADERS,
  ParamProductionRecipeImportSchema,
  ProductionRecipeImportGroupSchema,
  ProductionRecipeImportModeSchema,
  ProductionRecipeImportRowSchema,
  RequestProductionRecipeImportSchema,
  ResponseEnqueueProductionRecipeImportSchema,
  ResponseProductionRecipeImportPreviewSchema,
  ResponseProductionRecipeImportResultSchema,
  ResponseProductionRecipeImportStatusSchema,
} from "./import.schema.ts";

const importId = "00000000-0000-4000-8000-0000000000aa";
const row = (overrides: Record<string, string> = {}) => ({ "FG SKU": "GOR-30", "RM SKU": "ALK-01", QUANTITY: "1", "USE SIZE CALC": "FALSE", ...overrides });

describe("headers (BR21)", () => {
  test("the required headers are FG SKU, RM SKU, QUANTITY, and USE SIZE CALC; the old headers are not required", () => {
    expect([...PRODUCTION_RECIPE_IMPORT_REQUIRED_HEADERS]).toEqual(["FG SKU", "RM SKU", "QUANTITY", "USE SIZE CALC"]);
    for (const old of ["FG CODE", "RM BARCODE"]) {
      expect(PRODUCTION_RECIPE_IMPORT_REQUIRED_HEADERS as readonly string[]).not.toContain(old);
      expect(Object.values(PRODUCTION_RECIPE_IMPORT_HEADERS) as string[]).not.toContain(old);
    }
  });

  test("BR45: UNIT is an optional header, and it is not required", () => {
    expect([...PRODUCTION_RECIPE_IMPORT_OPTIONAL_HEADERS]).toEqual(["UNIT"]);
    expect(PRODUCTION_RECIPE_IMPORT_REQUIRED_HEADERS as readonly string[]).not.toContain("UNIT");
  });

  test("BR45: the ignored headers are DESCRIPTION, FG NAME, FG UNIT, RM NAME, RM UNIT, and QUANTITY RM UNIT", () => {
    expect([...PRODUCTION_RECIPE_IMPORT_IGNORED_HEADERS].sort()).toEqual(["DESCRIPTION", "FG NAME", "FG UNIT", "QUANTITY RM UNIT", "RM NAME", "RM UNIT"]);
    expect(PRODUCTION_RECIPE_IMPORT_IGNORED_HEADERS as readonly string[]).not.toContain("UNIT");
  });

  test("BR15, BR44: the export headers are the ten columns, in the order of the report keys, with no DESCRIPTION", () => {
    expect(Object.values(PRODUCTION_RECIPE_IMPORT_HEADERS)).toEqual([
      "FG SKU", "FG NAME", "FG UNIT", "RM SKU", "RM NAME", "RM UNIT", "QUANTITY", "UNIT", "QUANTITY RM UNIT", "USE SIZE CALC",
    ]);
    expect(Object.keys(PRODUCTION_RECIPE_IMPORT_HEADERS)).toEqual([...PRODUCTION_RECIPE_REPORT_COLUMN_KEYS]);
    for (const header of PRODUCTION_RECIPE_IMPORT_REQUIRED_HEADERS) {
      expect(Object.values(PRODUCTION_RECIPE_IMPORT_HEADERS) as string[]).toContain(header);
    }
  });
});

describe("ProductionRecipeImportRowSchema", () => {
  test("trims the SKUs and reads explicit flag tokens and a 6-decimal quantity", () => {
    const parsed = ProductionRecipeImportRowSchema.parse(row({ "FG SKU": "  GOR-30 ", "RM SKU": " ALK-01 ", QUANTITY: "0.000001", "USE SIZE CALC": "TRUE" }));
    expect(parsed["FG SKU"]).toBe("GOR-30");
    expect(parsed["RM SKU"]).toBe("ALK-01");
    expect(parsed.QUANTITY).toBe(0.000001);
    expect(parsed["USE SIZE CALC"]).toBe(true);
  });

  test("AB1: refuses a quantity of 0, 7 decimals, 1e12, an exponent, a sign, and an empty cell", () => {
    for (const quantity of ["0", "0.0000001", "1000000000000", "1e3", "-1", "+1", "", " ", "1,5"]) {
      expect(ProductionRecipeImportRowSchema.safeParse(row({ QUANTITY: quantity })).success).toBe(false);
    }
    // A JS number holds about 16 digits: 999999999999.999999 rounds up to 1e12, so the largest safe cell has 4 decimals.
    expect(ProductionRecipeImportRowSchema.safeParse(row({ QUANTITY: "999999999999.9999" })).success).toBe(true);
    expect(ProductionRecipeImportRowSchema.safeParse(row({ QUANTITY: "0.000001" })).success).toBe(true);
  });

  test("refuses a flag other than the exact tokens TRUE and FALSE", () => {
    for (const flag of ["true", "False", "1", "", "YA"]) {
      expect(ProductionRecipeImportRowSchema.safeParse(row({ "USE SIZE CALC": flag })).success).toBe(false);
    }
  });

  test("refuses an empty FG SKU or RM SKU, and a SKU over 255 characters", () => {
    expect(ProductionRecipeImportRowSchema.safeParse(row({ "FG SKU": "   " })).success).toBe(false);
    expect(ProductionRecipeImportRowSchema.safeParse(row({ "RM SKU": "" })).success).toBe(false);
    expect(ProductionRecipeImportRowSchema.safeParse(row({ "FG SKU": "a".repeat(256) })).success).toBe(false);
    expect(ProductionRecipeImportRowSchema.safeParse(row({ "FG SKU": "a".repeat(255) })).success).toBe(true);
  });

  test("ignores the accepted extra columns (DESCRIPTION, names, units, QUANTITY RM UNIT)", () => {
    const parsed = ProductionRecipeImportRowSchema.parse({ ...row(), DESCRIPTION: "x", "FG NAME": "n", "RM UNIT": "ML", "QUANTITY RM UNIT": "0.001437" });
    expect(parsed).not.toHaveProperty("DESCRIPTION");
    expect(parsed).not.toHaveProperty("FG NAME");
    expect(parsed).not.toHaveProperty("QUANTITY RM UNIT");
  });

  test("BR45: the UNIT cell is optional and trimmed; an absent column and an empty cell both read as no unit", () => {
    expect(ProductionRecipeImportRowSchema.parse(row()).UNIT).toBeUndefined();
    expect(ProductionRecipeImportRowSchema.parse(row({ UNIT: "  PCS KTP " })).UNIT).toBe("PCS KTP");
    expect(ProductionRecipeImportRowSchema.parse(row({ UNIT: "   " })).UNIT).toBe("");
    // An old file without UNIT stays valid; a row error for a bad unit is the service's job (BR38), not the cell shape.
    expect(ProductionRecipeImportRowSchema.safeParse(row({ UNIT: "LUSIN" })).success).toBe(true);
  });
});

describe("import request, mode, and params", () => {
  test("the mode is replace or append and has no default", () => {
    expect(ProductionRecipeImportModeSchema.options).toEqual(["replace", "append"]);
    expect(RequestProductionRecipeImportSchema.safeParse({ import_id: importId }).success).toBe(false);
    expect(RequestProductionRecipeImportSchema.safeParse({ import_id: importId, mode: "skip" }).success).toBe(false);
    expect(RequestProductionRecipeImportSchema.parse({ import_id: importId, mode: "append" })).toEqual({ import_id: importId, mode: "append" });
    expect(RequestProductionRecipeImportSchema.safeParse({ import_id: "x", mode: "append" }).success).toBe(false);
  });

  test("the param needs a uuid import_id", () => {
    expect(ParamProductionRecipeImportSchema.parse({ import_id: importId })).toEqual({ import_id: importId });
    expect(ParamProductionRecipeImportSchema.safeParse({ import_id: "nope" }).success).toBe(false);
  });
});

const issue = { row_number: 2, message: "SKU tidak ditemukan" };
const previewRow = { row_number: 2, fg_sku: "GOR-30", rm_sku: "ALK-01", quantity_text: "1", use_size_calc_text: "FALSE", status: "valid", errors: [], warnings: [] };
const group = { fg_sku: "GOR-30", row_numbers: [2], items: [{ rm_sku: "ALK-01", quantity: 1, use_size_calc: false, row_number: 2 }], errors: [], warnings: [] };
const preview = {
  import_id: importId, payload_hash: "a".repeat(64), total_fg: 1, total_rows: 1, valid_fg: 1, invalid_fg: 0, orphan_rows: 0, warning_rows: 0,
  rows: [previewRow], groups: [group], orphan_errors: [],
};

describe("F1 import unit fields (BR45)", () => {
  test("the preview row takes an optional unit_text, as quantity_text", () => {
    expect(ResponseProductionRecipeImportPreviewSchema.parse({ ...preview, rows: [previewRow] }).rows[0]?.unit_text).toBeUndefined();
    const parsed = ResponseProductionRecipeImportPreviewSchema.parse({ ...preview, rows: [{ ...previewRow, unit_text: "PCS KTP" }] });
    expect(parsed.rows[0]?.unit_text).toBe("PCS KTP");
    expect(ResponseProductionRecipeImportPreviewSchema.parse({ ...preview, rows: [{ ...previewRow, unit_text: "" }] }).rows[0]?.unit_text).toBe("");
    expect(ResponseProductionRecipeImportPreviewSchema.safeParse({ ...preview, rows: [{ ...previewRow, unit_text: 3 }] }).success).toBe(false);
  });

  test("the snapshot line takes an optional, nullable unit_id (null is the item unit)", () => {
    const withUnit = (unit_id: unknown) => ({ ...group, items: [{ ...group.items[0], unit_id }] });
    expect(ProductionRecipeImportGroupSchema.parse(group).items[0]?.unit_id).toBeUndefined();
    expect(ProductionRecipeImportGroupSchema.parse(withUnit(null)).items[0]?.unit_id).toBeNull();
    expect(ProductionRecipeImportGroupSchema.parse(withUnit(4)).items[0]?.unit_id).toBe(4);
    for (const bad of [0, -1, 1.5, "4"]) {
      expect(ProductionRecipeImportGroupSchema.safeParse(withUnit(bad)).success).toBe(false);
    }
  });
});

describe("import preview, result, and status", () => {
  test("the public group drops the worker-only identity", () => {
    const parsed = ProductionRecipeImportGroupSchema.parse({ ...group, fg_item_id: "private", items: [{ ...group.items[0], component_item_id: "private" }] });
    expect(parsed).not.toHaveProperty("fg_item_id");
    expect(parsed.items[0]).not.toHaveProperty("component_item_id");
  });

  test("the preview parses with warning_rows, per-row status, and warnings", () => {
    const parsed = ResponseProductionRecipeImportPreviewSchema.parse({
      ...preview, warning_rows: 1,
      rows: [{ ...previewRow, status: "warning", warnings: [{ row_number: 2, message: "Baris pasangan" }] }, { ...previewRow, row_number: 3, status: "skipped", errors: [issue] }],
    });
    expect(parsed.warning_rows).toBe(1);
    expect(parsed.rows.map((r) => r.status)).toEqual(["warning", "skipped"]);
    expect(ResponseProductionRecipeImportPreviewSchema.safeParse({ ...preview, rows: [{ ...previewRow, status: "ok" }] }).success).toBe(false);
    expect(ResponseProductionRecipeImportPreviewSchema.safeParse({ ...preview, payload_hash: "short" }).success).toBe(false);
    expect(ResponseProductionRecipeImportPreviewSchema.safeParse({ ...preview, import_id: "x" }).success).toBe(false);
  });

  test("a row number below 2 is refused (row 1 is the header)", () => {
    expect(ResponseProductionRecipeImportPreviewSchema.safeParse({ ...preview, orphan_errors: [{ row_number: 1, message: "x" }] }).success).toBe(false);
  });

  const result = {
    import_id: importId, total_fg: 2, total_rows: 3, created: 1, replaced: 0, appended: 0, skipped_fg: 1, rows_applied: 2, rows_skipped: 1,
    not_created_pair_only: 0,
    groups: [
      { fg_sku: "GOR-30", outcome: "created", row_count: 2, reasons: [], warnings: [] },
      { fg_sku: "GOR-50", outcome: "skipped", row_count: 1, reasons: [issue], warnings: [] },
    ],
    orphan_errors: [],
  };

  test("the result holds not_created_pair_only and per-group warnings; the outcome is one of four", () => {
    expect(ResponseProductionRecipeImportResultSchema.parse(result).not_created_pair_only).toBe(0);
    expect(ResponseProductionRecipeImportResultSchema.safeParse({ ...result, groups: [{ ...result.groups[0], outcome: "updated" }] }).success).toBe(false);
    expect(ResponseProductionRecipeImportResultSchema.safeParse({ ...result, created: -1 }).success).toBe(false);
  });

  test("the status holds the state, progress 0 to 100, and the result", () => {
    const status = { import_id: importId, state: "completed", progress: 100, attempts_made: 1, failed_reason: null, result };
    expect(ResponseProductionRecipeImportStatusSchema.parse(status).state).toBe("completed");
    expect(ResponseProductionRecipeImportStatusSchema.safeParse({ ...status, state: "waiting" }).success).toBe(false);
    expect(ResponseProductionRecipeImportStatusSchema.safeParse({ ...status, progress: 101 }).success).toBe(false);
    expect(ResponseEnqueueProductionRecipeImportSchema.parse({ import_id: importId, state: "queued" })).toEqual({ import_id: importId, state: "queued" });
  });
});

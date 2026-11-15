import { describe, expect, test } from "bun:test";
import {
  QueryRMSchema,
  RM_REPORT_COLUMN_KEYS,
  RM_SORT_KEYS,
  RequestRMSchema,
  RequestRMStatusSchema,
  RequestSupplierMaterialsSchema,
  ResponseRMSchema,
  type RequestRMStatusDTO,
} from "./rm.schema.js";
import { RM_IMPORT_HEADERS, RMImportRowSchema } from "./import/import.schema.js";
import { RM_STOCK_IMPORT_HEADERS, RMStockImportRowSchema } from "./stock/import/import.schema.js";
import { FG_STOCK_IMPORT_HEADERS, FGStockImportRowSchema } from "../fg/stock/import/import.schema.js";
import { SKU_HEADER_ALIASES } from "../item/item.fields.js";

const responseRM = {
  slug: "rm-a",
  sku: "RM-A",
  name: "Alcohol",
  min_stock: null,
  unit: "KG",
  raw_mat_category: null,
  suppliers: [],
  updated_by: null,
  created_at: new Date(),
  updated_at: null,
  deleted_at: null,
  is_others: false,
  z_value: null,
  status: "ACTIVE" as const,
  roles: ["RM"] as ("FG" | "RM")[],
};

describe("RM item contract (IM1b, IM3, IM5)", () => {
  test("create requires sku and drops barcode", () => {
    expect(RequestRMSchema.parse({ sku: " RM-A ", name: "Alcohol", unit: "KG" }).sku).toBe("RM-A");
    expect(RequestRMSchema.safeParse({ barcode: "RM-A", name: "Alcohol", unit: "KG" }).success).toBe(false);
    expect(RequestRMSchema.safeParse({ name: "Alcohol", unit: "KG" }).success).toBe(false);
  });

  test("the response has sku, status, and roles, and no pair fields", () => {
    const parsed = ResponseRMSchema.parse({ ...responseRM, paired_fg: null, is_paired: true });
    expect(parsed).not.toHaveProperty("paired_fg");
    expect(parsed).not.toHaveProperty("is_paired");
    expect(ResponseRMSchema.safeParse({ ...responseRM, status: "FAVOURITE" }).success).toBe(false);
    expect(ResponseRMSchema.safeParse({ ...responseRM, roles: undefined }).success).toBe(false);
    expect(ResponseRMSchema.safeParse({ ...responseRM, status: undefined }).success).toBe(false);
  });

  test("query, sort, and report use sku; the paired filter is gone", () => {
    expect(RM_SORT_KEYS).toContain("sku");
    expect(RM_SORT_KEYS).not.toContain("barcode");
    expect(RM_REPORT_COLUMN_KEYS).toContain("sku");
    expect(RM_REPORT_COLUMN_KEYS).not.toContain("barcode");
    expect(QueryRMSchema.parse({ sku: " RM-A " }).sku).toBe("RM-A");
    expect(QueryRMSchema.parse({ paired: "true" })).not.toHaveProperty("paired");
    expect(QueryRMSchema.parse({ barcode: "RM-A" })).not.toHaveProperty("barcode");
    expect(QueryRMSchema.safeParse({ status: "DISCONTINUE" }).success).toBe(true);
    expect(QueryRMSchema.safeParse({ status: "PENDING" }).success).toBe(false);
  });

  test("the RM status request takes one ItemStatus, strict (PATCH /inventory/rm/status/:slug)", () => {
    const body = { status: "DISCONTINUE" } satisfies RequestRMStatusDTO;
    expect(RequestRMStatusSchema.parse(body)).toEqual(body);
    expect(RequestRMStatusSchema.safeParse({ status: "FAVOURITE" }).success).toBe(false);
    expect(RequestRMStatusSchema.safeParse({ status: "ACTIVE", updated_by: "x" }).success).toBe(false);
    expect(RequestRMStatusSchema.safeParse({}).success).toBe(false);
  });

  test("the supplier rows schema is exported for reuse (IM26)", () => {
    expect(RequestSupplierMaterialsSchema.safeParse([]).success).toBe(true);
  });
});

describe("RM and stock import headers use SKU (IM1b)", () => {
  test("RM import", () => {
    expect(RM_IMPORT_HEADERS.sku).toBe("SKU");
    const row = { SKU: "RM-A", "MATERIAL NAME": "Alcohol", CATEGORY: "Bahan", UOM: "KG" };
    expect(RMImportRowSchema.safeParse(row).success).toBe(true);
    const { SKU: _sku, ...withoutSku } = row;
    expect(RMImportRowSchema.safeParse({ ...withoutSku, BARCODE: "RM-A" }).success).toBe(false);
  });

  test("RM stock and FG stock import", () => {
    expect(RM_STOCK_IMPORT_HEADERS.sku).toBe("SKU");
    expect(FG_STOCK_IMPORT_HEADERS.sku).toBe("SKU");
    expect(RMStockImportRowSchema.safeParse({ SKU: "RM-A", LOCATION: "Gudang", CONDITION: "GOOD", QTY: "1" }).success).toBe(true);
    expect(FGStockImportRowSchema.safeParse({ SKU: "FG-1", LOCATION: "Gudang", CONDITION: "GOOD", QTY: "1" }).success).toBe(true);
    expect(FGStockImportRowSchema.safeParse({ CODE: "FG-1", LOCATION: "Gudang", CONDITION: "GOOD", QTY: "1" }).success).toBe(false);
  });

  test("the old headers are the aliases the importers accept", () => {
    expect([...SKU_HEADER_ALIASES]).toEqual(["CODE", "BARCODE"]);
  });
});

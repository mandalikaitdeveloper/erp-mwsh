import { describe, expect, test } from "bun:test";
import { QueryFGSchema, RequestFGSchema, ResponseFGCleanSchema, ResponseFGSchema } from "./fg.schema.js";
import { FGImportRowSchema } from "./import/import.schema.js";
import { FGIssuanceImportRowSchema } from "./issuance/import/import.schema.js";

const forbiddenPrefixes = ["'FG-001", "=1+1", "+SUM(A1:A2)", "-1+1", "@cmd", "\t=1+1", "\r=1+1"];

const responseFG = {
  code: "FG-001",
  slug: "fg-001",
  name: "Rose 100",
  gender: "UNISEX" as const,
  status: "ACTIVE" as const,
  size: 100,
  category: "Parfum",
  unit: "PCS",
  description: null,
  is_others: false,
  updated_by: null,
  created_at: new Date(),
  updated_at: new Date(),
  deleted_at: null,
  forecast_param: null,
};

describe("FG lifecycle statuses", () => {
  test.each(["PENDING", "ACTIVE", "FAVOURITE", "DISCONTINUE", "NEW_LAUNCHING"])("accepts %s across create, update, query and response", (status) => {
    expect(RequestFGSchema.safeParse({ code: "FG-001", name: "Test FG", size: 1, status }).success).toBe(true);
    expect(RequestFGSchema.partial().safeParse({ status }).success).toBe(true);
    expect(QueryFGSchema.safeParse({ status }).success).toBe(true);
    expect(ResponseFGSchema.safeParse({ ...responseFG, status, forecast_group: null }).success).toBe(true);
  });

  test.each(["DISCONTINUED", "NEW LAUNCHING", "discontinue", "INVALID"])("rejects invalid status %s", (status) => {
    expect(RequestFGSchema.safeParse({ code: "FG-001", name: "Test FG", size: 1, status }).success).toBe(false);
    expect(QueryFGSchema.safeParse({ status }).success).toBe(false);
  });
});

describe("FG response forecast group membership", () => {
  test("requires an explicit grouped or ungrouped value", () => {
    expect(ResponseFGSchema.safeParse({ ...responseFG, forecast_group: null }).success).toBe(true);
    expect(ResponseFGSchema.safeParse({
      ...responseFG,
      forecast_group: {
        id: "a1b2c3d4-0000-4000-8000-000000000000",
        name: "ROSE",
        role: null,
      },
    }).success).toBe(true);
    expect(ResponseFGSchema.safeParse(responseFG).success).toBe(false);
  });
});

describe("FG code spreadsheet safety", () => {
  test.each(forbiddenPrefixes)("RequestFGSchema rejects %s", (code) => {
    expect(RequestFGSchema.safeParse({ code, name: "Test FG", size: 1 }).success).toBe(false);
  });

  test.each(forbiddenPrefixes)("FGImportRowSchema rejects %s", (code) => {
    expect(FGImportRowSchema.safeParse({
      CODE: code,
      NAME: "Test FG",
      GENDER: "UNISEX",
      SIZE: 1,
    }).success).toBe(false);
  });

  test.each(forbiddenPrefixes)("FGIssuanceImportRowSchema rejects %s", (code) => {
    expect(FGIssuanceImportRowSchema.safeParse({ CODE: code, QTY: 1 }).success).toBe(false);
  });
});

describe("FG percentage bounds", () => {
  test.each([0, 100, 125, 200])("accepts CRUD percentage value %s", (value) => {
    expect(RequestFGSchema.safeParse({
      code: "FG-001",
      name: "Test FG",
      size: 1,
      distribution_percentage: value,
      safety_percentage: value,
    }).success).toBe(true);
  });

  test.each([-0.01, 200.01])("rejects CRUD percentage value %s", (value) => {
    expect(RequestFGSchema.safeParse({
      code: "FG-001",
      name: "Test FG",
      size: 1,
      distribution_percentage: value,
      safety_percentage: value,
    }).success).toBe(false);
  });

  test.each([0, 100, 125, 200])("accepts import percentage value %s", (value) => {
    expect(FGImportRowSchema.safeParse({
      CODE: "FG-001",
      NAME: "Test FG",
      GENDER: "UNISEX",
      SIZE: 1,
      DISTRIBUTION: value,
      SAFETY: value,
    }).success).toBe(true);
  });

  test.each([-0.01, 200.01])("rejects import percentage value %s", (value) => {
    expect(FGImportRowSchema.safeParse({
      CODE: "FG-001",
      NAME: "Test FG",
      GENDER: "UNISEX",
      SIZE: 1,
      DISTRIBUTION: value,
      SAFETY: value,
    }).success).toBe(false);
  });

  test("parses CSV numeric strings while preserving blank defaults and optionals", () => {
    const row = FGImportRowSchema.parse({
      CODE: "FG-001",
      NAME: "Test FG",
      GENDER: "UNISEX",
      SIZE: "12",
      DISTRIBUTION: "",
      SAFETY: "",
      "Z VALUE": "",
      "LEAD TIME": "",
    });

    expect(row.SIZE).toBe(12);
    expect(row.DISTRIBUTION).toBe(0);
    expect(row.SAFETY).toBe(0);
    expect(row["Z VALUE"]).toBeUndefined();
    expect(row["LEAD TIME"]).toBeUndefined();
    expect(FGImportRowSchema.safeParse({
      CODE: "FG-001",
      NAME: "Test FG",
      GENDER: "UNISEX",
      SIZE: "0x10",
    }).success).toBe(false);
  });
});

describe("FG request validation messages", () => {
  test("returns Bahasa Indonesia messages for invalid required and numeric fields", () => {
    const result = RequestFGSchema.safeParse({
      code: "",
      name: "",
      size: 0,
      z_value: 0,
      lead_time: -1,
      distribution_percentage: 201,
      safety_percentage: -1,
    });

    expect(result.success).toBe(false);
    if (result.success) return;

    expect(result.error.issues.map((issue) => issue.message)).toEqual([
      "CODE wajib diisi",
      "Nama FG wajib diisi",
      "Ukuran minimal 1",
      "Z value harus lebih dari 0",
      "Lead time tidak boleh negatif",
      "Persentase distribusi maksimal 200",
      "Persentase safety tidak boleh negatif",
    ]);
  });

  test("keeps empty category and unit as strings after trimming", () => {
    const result = RequestFGSchema.parse({
      code: "FG-001",
      name: "Test FG",
      size: 1,
      category: "   ",
      unit: "   ",
    });

    expect(result.category).toBe("");
    expect(result.unit).toBe("");
  });
});

describe("FG create forecast group assignment", () => {
  const fg = { code: "FG_GROUP", name: "Grouped FG", size: 100 };
  const assignment = { id: "10000000-0000-4000-8000-000000000001", version: 1, role: "MAIN_BOTTLE", mirror_source_fg_slug: null };
  test("preserves assignment in the create contract", () => {
    expect(RequestFGSchema.parse({ ...fg, forecast_group: assignment })).toHaveProperty("forecast_group", assignment);
  });
  test.each([
    { ...assignment, id: "bad" },
    { ...assignment, version: "1" },
    { ...assignment, version: 0 },
    { ...assignment, role: "BAD" },
    { ...assignment, mirror_source_fg_slug: "other" },
    { ...assignment, unexpected: true },
  ])("rejects invalid assignment %#", (forecast_group) => {
    expect(RequestFGSchema.safeParse({ ...fg, forecast_group }).success).toBe(false);
  });
  test("allows an incomplete role and mirror source for settings diagnostics", () => {
    const forecast_group = { ...assignment, role: "VIAL", mirror_source_fg_slug: null };
    expect(RequestFGSchema.parse({ ...fg, forecast_group })).toHaveProperty("forecast_group", forecast_group);
  });
});


describe("FG category slug and actual size query", () => {
  test("trims category and parses URL size while preserving legacy IDs", () => {
    expect(QueryFGSchema.parse({ category_slug: " parfum ", size: "50", category_id: "2", size_id: "3" }))
      .toMatchObject({ category_slug: "parfum", size: 50, category_id: 2, size_id: 3 });
  });
  test("accepts absent filters and numeric size", () => {
    expect(QueryFGSchema.parse({})).not.toHaveProperty("category_slug");
    expect(QueryFGSchema.parse({ size: 35 })).toMatchObject({ size: 35 });
  });
  test.each(["", "   ", "a".repeat(101)])("rejects invalid category slug %s", (category_slug) => {
    expect(QueryFGSchema.safeParse({ category_slug }).success).toBe(false);
  });
  test.each(["", "abc", "0", "-1", "1.5", 0, -1, 1.5])("rejects invalid actual size %s", (size) => {
    expect(QueryFGSchema.safeParse({ size }).success).toBe(false);
  });
  test("accepts maximum category length and rejects non-string category", () => {
    expect(QueryFGSchema.parse({ category_slug: "a".repeat(100) }).category_slug).toHaveLength(100);
    expect(QueryFGSchema.safeParse({ category_slug: 1 }).success).toBe(false);
  });
});

describe("ResponseFGCleanSchema", () => {
  test("accepts purge and skipped counts", () => {
    expect(ResponseFGCleanSchema.parse({ count: 3, skipped_count: 1 })).toEqual({ count: 3, skipped_count: 1 });
  });
  test("accepts a zero purge with skips", () => {
    expect(ResponseFGCleanSchema.parse({ count: 0, skipped_count: 4 })).toEqual({ count: 0, skipped_count: 4 });
  });
  test.each([
    { count: -1, skipped_count: 0 },
    { count: 1 },
    { count: 1.5, skipped_count: 0 },
    { count: "1", skipped_count: 0 },
    { count: 1, skipped_count: -1 },
  ])("rejects %o", (value) => {
    expect(ResponseFGCleanSchema.safeParse(value).success).toBe(false);
  });
});

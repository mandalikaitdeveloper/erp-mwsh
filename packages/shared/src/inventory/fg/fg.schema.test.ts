import { describe, expect, test } from "bun:test";
import {
  FG_PAIRED_RM_IN_USE,
  FG_ALREADY_PAIRED,
  PAIR_UNIT_LOCKED,
  PAIR_UNIT_MISMATCH,
  RequestFGPairedRmSchema,
  RM_ALREADY_PAIRED,
  RM_BARCODE_TAKEN,
  RMBarcodeTakenDetailsSchema,
  type RMBarcodeTakenDetailsDTO,
  FGBulkStatusBlockedDetailsSchema,
  type FGBulkStatusBlockedDetailsDTO,
  FGPairedRmInUseDetailsSchema,
  type FGPairedRmInUseDetailsDTO,
  QueryFGSchema,
  RequestFGBulkStatusSchema,
  RequestFGSchema,
  ResponseFGBulkStatusSchema,
  ResponseFGCleanSchema,
  ResponseFGDeleteSchema,
  QueryFGDeleteSchema,
  type ResponseFGDeleteDTO,
  ResponseFGSchema,
} from "./fg.schema.js";
import { RequestFGBuilderSchema } from "./builder/builder.schema.js";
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
  paired_rm: null,
};

describe("FG lifecycle statuses", () => {
  test.each(["PENDING", "ACTIVE", "FAVOURITE", "DISCONTINUE", "NEW_LAUNCHING"])("accepts %s across create, update, query and response", (status) => {
    expect(RequestFGSchema.safeParse({ code: "FG-001", name: "Test FG", size: 1, status }).success).toBe(true);
    expect(RequestFGSchema.partial().safeParse({ status }).success).toBe(true);
    expect(QueryFGSchema.safeParse({ status }).success).toBe(true);
    expect(RequestFGBulkStatusSchema.safeParse({ slugs: ["fg-001"], status }).success).toBe(true);
    expect(ResponseFGSchema.safeParse({ ...responseFG, status, forecast_group: null }).success).toBe(true);
  });

  test.each(["DISCONTINUED", "NEW LAUNCHING", "discontinue", "INVALID"])("rejects invalid status %s", (status) => {
    expect(RequestFGSchema.safeParse({ code: "FG-001", name: "Test FG", size: 1, status }).success).toBe(false);
    expect(QueryFGSchema.safeParse({ status }).success).toBe(false);
  });
});

describe("FG bulk status contract", () => {
  const request = { slugs: ["fg-001"], status: "ACTIVE" };

  test("accepts 500 entries and preserves duplicate slugs for the server to deduplicate", () => {
    const slugs = Array.from({ length: 500 }, () => "fg-001");
    expect(RequestFGBulkStatusSchema.parse({ ...request, slugs }).slugs).toEqual(slugs);
    expect(RequestFGBulkStatusSchema.parse({ ...request, slugs: ["x".repeat(150)] }).slugs)
      .toEqual(["x".repeat(150)]);
  });

  test.each([
    { ...request, slugs: [] },
    { ...request, slugs: Array.from({ length: 501 }, () => "fg-001") },
    { ...request, slugs: [""] },
    { ...request, slugs: ["   "] },
    { ...request, slugs: ["fg-\0"] },
    { ...request, slugs: ["x".repeat(151)] },
    { ...request, status: "INVALID" },
    { ...request, updated_by: "someone@example.test" },
    { slugs: request.slugs },
  ])("rejects invalid requests %#", (value) => {
    expect(RequestFGBulkStatusSchema.safeParse(value).success).toBe(false);
  });

  test("parses the changed count and both blocker reasons", () => {
    expect(ResponseFGBulkStatusSchema.parse({ changed_count: 0 })).toEqual({ changed_count: 0 });
    expect(ResponseFGBulkStatusSchema.parse({ changed_count: 500 })).toEqual({ changed_count: 500 });
    expect(ResponseFGBulkStatusSchema.safeParse({ changed_count: -1 }).success).toBe(false);
    expect(ResponseFGBulkStatusSchema.safeParse({ changed_count: 501 }).success).toBe(false);

    const details = {
      blocked: [
        { slug: "fg-missing", code: null, reason: "UNAVAILABLE" },
        { slug: "fg-locked", code: "FG-002", reason: "PRODEV_OPEN_MEMBER" },
      ],
    } satisfies FGBulkStatusBlockedDetailsDTO;
    expect(FGBulkStatusBlockedDetailsSchema.parse(details)).toEqual(details);
    expect(FGBulkStatusBlockedDetailsSchema.safeParse({ blocked: [] }).success).toBe(false);
    expect(FGBulkStatusBlockedDetailsSchema.safeParse({
      blocked: [{ slug: "fg-locked", code: null, reason: "PRODEV_OPEN_MEMBER" }],
    }).success).toBe(false);
    expect(FGBulkStatusBlockedDetailsSchema.safeParse({
      blocked: [{ slug: "fg-missing", code: "FG-002", reason: "UNAVAILABLE" }],
    }).success).toBe(false);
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

describe("FG paired FG stock setting (README F1–F3, H06)", () => {
  const fg = { code: "FG-001", name: "Test FG", size: 1 };
  const row = { ...responseFG, forecast_group: null };

  test.each([true, false])("the request keeps %s", (value) => {
    expect(RequestFGSchema.parse({ ...fg, count_fg_stock_in_rm_planning: value }).count_fg_stock_in_rm_planning).toBe(value);
  });

  test("the request leaves an omitted value undefined, so an edit keeps the stored value", () => {
    const parsed = RequestFGSchema.parse(fg);
    expect(parsed.count_fg_stock_in_rm_planning).toBeUndefined();
    expect(parsed).not.toHaveProperty("count_fg_stock_in_rm_planning");
  });

  test.each(["true", 1, 0, null, {}])("the request rejects the non-boolean %p with an Indonesian message", (value) => {
    const result = RequestFGSchema.safeParse({ ...fg, count_fg_stock_in_rm_planning: value });
    expect(result.success).toBe(false);
    if (result.success) return;
    expect(result.error.issues).toHaveLength(1);
    expect(result.error.issues[0]?.path).toEqual(["count_fg_stock_in_rm_planning"]);
    expect(result.error.issues[0]?.message).toBe("Pengaturan stok FG di RM wajib berupa boolean");
  });

  test("the FG Builder request inherits the field through RequestFGSchema", () => {
    expect(RequestFGBuilderSchema.parse({ fg: { ...fg, count_fg_stock_in_rm_planning: true } }).fg.count_fg_stock_in_rm_planning).toBe(true);
    expect(RequestFGBuilderSchema.parse({ fg }).fg.count_fg_stock_in_rm_planning).toBeUndefined();
    expect(RequestFGBuilderSchema.safeParse({ fg: { ...fg, count_fg_stock_in_rm_planning: "yes" } }).success).toBe(false);
  });

  test.each([true, false])("the response keeps %s", (value) => {
    expect(ResponseFGSchema.parse({ ...row, count_fg_stock_in_rm_planning: value }).count_fg_stock_in_rm_planning).toBe(value);
  });

  test("the response field is optional, so a row without it still parses", () => {
    expect(ResponseFGSchema.safeParse(row).success).toBe(true);
  });

  test.each(["true", 1, null])("the response rejects the non-boolean %p", (value) => {
    expect(ResponseFGSchema.safeParse({ ...row, count_fg_stock_in_rm_planning: value }).success).toBe(false);
  });
});

describe("FG paired RM contract", () => {
  const row = { ...responseFG, forecast_group: null };
  const pairedRm = { slug: "rm-rose-100", barcode: "8990000000001", name: "Rose 100 RM" };

  test("parses a row without a paired RM and a row with a live or trashed paired RM", () => {
    expect(ResponseFGSchema.parse(row).paired_rm).toBeNull();
    expect(ResponseFGSchema.parse({ ...row, paired_rm: { ...pairedRm, is_deleted: false } }).paired_rm)
      .toEqual({ ...pairedRm, is_deleted: false });
    expect(ResponseFGSchema.parse({ ...row, paired_rm: { ...pairedRm, barcode: null, is_deleted: true } }).paired_rm)
      .toEqual({ ...pairedRm, barcode: null, is_deleted: true });
  });

  test.each([
    { paired_rm: undefined },
    { paired_rm: pairedRm },
    { paired_rm: { ...pairedRm, is_deleted: "false" } },
    { paired_rm: { ...pairedRm, slug: undefined, is_deleted: false } },
  ])("rejects an invalid paired RM on the row %#", (value) => {
    expect(ResponseFGSchema.safeParse({ ...row, ...value }).success).toBe(false);
  });

  test("parses the delete response with and without a trashed paired RM", () => {
    const withoutRm = { slug: "fg-001", paired_rm: null } satisfies ResponseFGDeleteDTO;
    const withRm = { slug: "fg-001", paired_rm: pairedRm } satisfies ResponseFGDeleteDTO;
    const withRmWithoutBarcode = { slug: "fg-001", paired_rm: { ...pairedRm, barcode: null } } satisfies ResponseFGDeleteDTO;

    expect(ResponseFGDeleteSchema.parse(withoutRm)).toEqual(withoutRm);
    expect(ResponseFGDeleteSchema.parse(withRm)).toEqual(withRm);
    expect(ResponseFGDeleteSchema.parse(withRmWithoutBarcode)).toEqual(withRmWithoutBarcode);
    expect(ResponseFGDeleteSchema.safeParse({ slug: "fg-001" }).success).toBe(false);
    expect(ResponseFGDeleteSchema.safeParse({ paired_rm: null }).success).toBe(false);
  });

  test("parses the paired RM in use details from 1 to 20 FG codes", () => {
    const one = { rm_slug: "rm-rose-100", fg_codes: ["FG-002"], total: 1 } satisfies FGPairedRmInUseDetailsDTO;
    const twenty = {
      rm_slug: "rm-rose-100",
      fg_codes: Array.from({ length: 20 }, (_, index) => `FG-${String(index).padStart(3, "0")}`),
      total: 35,
    } satisfies FGPairedRmInUseDetailsDTO;

    expect(FG_PAIRED_RM_IN_USE).toBe("FG_PAIRED_RM_IN_USE");
    expect(FGPairedRmInUseDetailsSchema.parse(one)).toEqual(one);
    expect(FGPairedRmInUseDetailsSchema.parse(twenty)).toEqual(twenty);
  });

  test.each([
    { rm_slug: "rm-rose-100", fg_codes: [], total: 1 },
    { rm_slug: "rm-rose-100", fg_codes: Array.from({ length: 21 }, (_, index) => `FG-${index}`), total: 21 },
    { rm_slug: "rm-rose-100", fg_codes: ["FG-002"], total: 0 },
    { rm_slug: "rm-rose-100", fg_codes: ["FG-002"], total: 1.5 },
    { rm_slug: "rm-rose-100", fg_codes: ["FG-002", "FG-003"], total: 1 },
    { fg_codes: ["FG-002"], total: 1 },
    { rm_slug: "rm-rose-100", fg_codes: ["FG-002"], total: 1, rm_id: "a1b2c3d4-0000-4000-8000-000000000000" },
  ])("rejects invalid paired RM in use details %#", (value) => {
    expect(FGPairedRmInUseDetailsSchema.safeParse(value).success).toBe(false);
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
  const assignment = { id: "10000000-0000-4000-8000-000000000001", version: 1, role: "MAIN_BOTTLE" };
  test("preserves assignment in the create contract", () => {
    expect(RequestFGSchema.parse({ ...fg, forecast_group: assignment })).toHaveProperty("forecast_group", assignment);
  });
  test.each([
    { ...assignment, id: "bad" },
    { ...assignment, version: "1" },
    { ...assignment, version: 0 },
    { ...assignment, role: "BAD" },
    { ...assignment, mirror_source_fg_slug: "other" }, // removed legacy field is an unknown key
    { ...assignment, unexpected: true },
  ])("rejects invalid assignment %#", (forecast_group) => {
    expect(RequestFGSchema.safeParse({ ...fg, forecast_group }).success).toBe(false);
  });
  test("allows an incomplete role for settings diagnostics", () => {
    const forecast_group = { ...assignment, role: null };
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

describe("FG paired RM link contract (README P1–P5, AB11)", () => {
  test("RequestFGPairedRmSchema accepts both modes", () => {
    expect(RequestFGPairedRmSchema.parse({ mode: "EXISTING", rm_slug: " kertas-tester " })).toEqual({ mode: "EXISTING", rm_slug: "kertas-tester" });
    expect(RequestFGPairedRmSchema.parse({ mode: "NEW" })).toEqual({ mode: "NEW" });
  });

  test("RequestFGPairedRmSchema refuses an unknown mode, an extra field, and an RM slug in NEW mode", () => {
    for (const body of [
      { mode: "REPLACE", rm_slug: "x" },
      { mode: "EXISTING" },
      { mode: "EXISTING", rm_slug: "" },
      { mode: "EXISTING", rm_slug: "x", quantity: 2 },
      { mode: "NEW", rm_slug: "x" },
      { mode: "NEW", updated_by: "a@b.c" },
      {},
    ]) {
      expect(RequestFGPairedRmSchema.safeParse(body).success).toBe(false);
    }
  });

  test("the pair error codes are stable", () => {
    expect([FG_ALREADY_PAIRED, RM_ALREADY_PAIRED, RM_BARCODE_TAKEN, PAIR_UNIT_MISMATCH, PAIR_UNIT_LOCKED]).toEqual([
      "FG_ALREADY_PAIRED", "RM_ALREADY_PAIRED", "RM_BARCODE_TAKEN", "PAIR_UNIT_MISMATCH", "PAIR_UNIT_LOCKED",
    ]);
  });

  test("RMBarcodeTakenDetailsSchema names the RM and refuses extra keys", () => {
    const details: RMBarcodeTakenDetailsDTO = { rm_slug: "kertas-tester", rm_name: "Kertas Tester", is_deleted: true };
    expect(RMBarcodeTakenDetailsSchema.parse(details)).toEqual(details);
    expect(RMBarcodeTakenDetailsSchema.safeParse({ ...details, barcode: "FG-001" }).success).toBe(false);
  });
});

describe("FG pair at create and delete option (README PC1, PC3, TD1, TD4, AB26)", () => {
  const fg = { code: "FG-001", name: "Test FG", size: 1 };

  test("RequestFGSchema accepts no pair, mode EXISTING, and mode NEW", () => {
    expect(RequestFGSchema.parse(fg).paired_rm).toBeUndefined();
    expect(RequestFGSchema.parse({ ...fg, paired_rm: { mode: "EXISTING", rm_slug: "kertas" } }).paired_rm).toEqual({ mode: "EXISTING", rm_slug: "kertas" });
    expect(RequestFGSchema.parse({ ...fg, paired_rm: { mode: "NEW" } }).paired_rm).toEqual({ mode: "NEW" });
  });

  test("RequestFGSchema refuses an RM slug in mode NEW and an unknown mode", () => {
    expect(RequestFGSchema.safeParse({ ...fg, paired_rm: { mode: "NEW", rm_slug: "x" } }).success).toBe(false);
    expect(RequestFGSchema.safeParse({ ...fg, paired_rm: { mode: "REPLACE" } }).success).toBe(false);
  });

  test("QueryFGDeleteSchema defaults to true and parses the string values", () => {
    expect(QueryFGDeleteSchema.parse({})).toEqual({ trash_paired_rm: true });
    expect(QueryFGDeleteSchema.parse({ trash_paired_rm: "false" })).toEqual({ trash_paired_rm: false });
    expect(QueryFGDeleteSchema.parse({ trash_paired_rm: "true" })).toEqual({ trash_paired_rm: true });
    expect(QueryFGDeleteSchema.safeParse({ trash_paired_rm: "maybe" }).success).toBe(false);
  });

  test("ResponseFGDeleteSchema parses with and without released_rm", () => {
    expect(ResponseFGDeleteSchema.parse({ slug: "fg-a", paired_rm: null }).released_rm).toBeUndefined();
    const released = { slug: "rm-a", barcode: null, name: "RM A" };
    expect(ResponseFGDeleteSchema.parse({ slug: "fg-a", paired_rm: null, released_rm: released }).released_rm).toEqual(released);
  });
});

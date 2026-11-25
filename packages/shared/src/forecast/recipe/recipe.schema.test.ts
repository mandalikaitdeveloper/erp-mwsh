import { describe, expect, test } from "bun:test";
import {
  RequestFGRecipeSchema,
  ResponseFGRecipeSchema,
  QueryFGRecipeSchema,
  QueryFGRecipeBOMSchema,
  ResponseFGRecipeBOMSchema,
  ParamFGRecipeSchema,
  ResponseFGRecipeMaterialOptionSchema,
  ResponseFGRecipeReportSchema,
  RequestFGRecipeTableReportSchema,
  FG_RECIPE_TABLE_REPORT_COLUMN_KEYS,
} from "./recipe.schema.ts";

const bomAmount = (value: number) => ({ available: true as const, value });
const bomMissing = { available: false as const, value: null };
const bomMonthly = (month: number, year: number, amount: ReturnType<typeof bomAmount> | typeof bomMissing) =>
  ({ month, year, amount });
const bomFixture = {
  period: { start_month: 10, start_year: 2026, horizon: 2 },
  eligible: true,
  history: [
    bomMonthly(6, 2026, bomAmount(1)),
    bomMonthly(7, 2026, bomMissing),
    bomMonthly(8, 2026, bomAmount(0)),
    bomMonthly(9, 2026, bomAmount(3)),
  ],
  forecast: [
    bomMonthly(10, 2026, bomAmount(5)),
    bomMonthly(11, 2026, bomMissing),
  ],
  safety_stock: bomAmount(2),
  ingredients: [{
    line_index: 0,
    rm_slug: "rm-a",
    valid: true,
    monthly: [bomMonthly(10, 2026, bomAmount(5)), bomMonthly(11, 2026, bomMissing)],
    safety_stock: bomAmount(2),
  }],
};

describe("RequestFGRecipeSchema", () => {
  test("rejects quantities that cannot be stored in Decimal(18,6)", () => {
    for (const quantity of [0.0000001, 1.2345678, 1_000_000_000_000]) {
      expect(RequestFGRecipeSchema.safeParse({ items: [{ rm_slug: "rm-a", quantity }] }).success).toBe(false);
    }
  });

  test("accepts representable small, fractional and large quantities", () => {
    for (const quantity of [0.000001, 1.234567, 999_999_999_999.9999]) {
      expect(RequestFGRecipeSchema.safeParse({ items: [{ rm_slug: "rm-a", quantity }] }).success).toBe(true);
    }
  });
  test("accepts a valid single-item payload", () => {
    const result = RequestFGRecipeSchema.safeParse({
      description: "Resep dasar",
      items: [{ rm_slug: "rm-a", quantity: 1.5 }],
    });
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.items[0]?.use_size_calc).toBe(false);
    }
  });

  test("rejects empty items array", () => {
    const result = RequestFGRecipeSchema.safeParse({ items: [] });
    expect(result.success).toBe(false);
  });

  test("accepts repeated material rows and preserves their quantities and modes", () => {
    const items = [
      { rm_slug: "ALCOHOL", quantity: 1, use_size_calc: true },
      { rm_slug: "ALCOHOL", quantity: 1, use_size_calc: false },
      { rm_slug: "ALCOHOL", quantity: 5, use_size_calc: false },
    ];
    const result = RequestFGRecipeSchema.safeParse({ items });
    expect(result.success).toBe(true);
    if (result.success) expect(result.data.items).toEqual(items);
  });

  test("accepts fully identical material rows", () => {
    const item = { rm_slug: "ALCOHOL", quantity: 1, use_size_calc: false };
    expect(RequestFGRecipeSchema.safeParse({ items: [item, item] }).success).toBe(true);
  });

  test("rejects non-positive quantity", () => {
    const result = RequestFGRecipeSchema.safeParse({
      items: [{ rm_slug: "rm-a", quantity: 0 }],
    });
    expect(result.success).toBe(false);
  });

  test("rejects a numeric string quantity while query numbers stay convertible", () => {
    expect(RequestFGRecipeSchema.safeParse({
      items: [{ rm_slug: "rm-a", quantity: "1.5" }],
    }).success).toBe(false);
    expect(QueryFGRecipeSchema.parse({ page: "2", take: "10" })).toMatchObject({
      page: 2,
      take: 10,
    });
  });
});

describe("ResponseFGRecipeMaterialOptionSchema", () => {
  test("returns only material selector fields", () => {
    expect(ResponseFGRecipeMaterialOptionSchema.parse({
      slug: "rm-a", name: "RM A", barcode: null, suppliers: [{ unit_price: 100 }],
    })).toEqual({ slug: "rm-a", name: "RM A", barcode: null });
  });
});

describe("ResponseFGRecipeSchema", () => {
  test("parses a full detail payload", () => {
    const result = ResponseFGRecipeSchema.safeParse({
      fg_slug: "fg-a",
      fg_code: "FG-A",
      fg_name: "FG A",
      fg_unit: "PCS",
      description: null,
      items: [{
        rm_slug: "rm-a", rm_name: "RM A", rm_barcode: null, rm_unit: "KG",
        quantity: 1.5, use_size_calc: false,
      }],
      item_count: 1,
      updated_by: "actor@test.local",
      updated_at: new Date().toISOString(),
    });
    expect(result.success).toBe(true);
  });

  test("parses empty-recipe shape (item_count 0)", () => {
    const result = ResponseFGRecipeSchema.safeParse({
      fg_slug: "fg-b", fg_code: "FG-B", fg_name: "FG B", fg_unit: null,
      description: null, items: [], item_count: 0,
      updated_by: null, updated_at: new Date().toISOString(),
    });
    expect(result.success).toBe(true);
  });
});

describe("QueryFGRecipeSchema / ParamFGRecipeSchema", () => {
  test("Query applies defaults", () => {
    const result = QueryFGRecipeSchema.parse({});
    expect(result.page).toBe(1);
    expect(result.take).toBe(25);
    expect(result.sortBy).toBe("updated_at");
    expect(result.sortOrder).toBe("desc");
    expect(result.recipe_state).toBe("all");
  });

  test("Query scopes recipe presence and export excludes pagination", async () => {
    const { QueryFGRecipeExportSchema } = await import("./recipe.schema.ts");
    expect(QueryFGRecipeSchema.parse({ recipe_state: "without_recipe" }).recipe_state).toBe("without_recipe");
    expect(QueryFGRecipeExportSchema.parse({ recipe_state: "with_recipe", page: "4" })).toEqual({
      recipe_state: "with_recipe", sortBy: "updated_at", sortOrder: "desc",
    });
    expect(QueryFGRecipeExportSchema.safeParse({ recipe_state: "all" }).success).toBe(false);
  });

  test("report row keeps nullable cells required for empty-recipe output", () => {
    expect(ResponseFGRecipeReportSchema.safeParse({
      fg_code: "FG-A", fg_name: "FG A", fg_unit: null, description: null,
      rm_barcode: null, rm_name: null, rm_unit: null, quantity: null, use_size_calc: null,
    }).success).toBe(true);
    expect(ResponseFGRecipeReportSchema.safeParse({
      fg_code: "FG-A", fg_name: "FG A", fg_unit: null, description: null,
      rm_barcode: null, rm_name: null, rm_unit: null, quantity: null,
    }).success).toBe(false);
  });

  test("Param rejects empty slug", () => {
    expect(ParamFGRecipeSchema.safeParse({ fg_slug: "" }).success).toBe(false);
  });

  test("list query accepts optional BOM period fields and defaults remain", () => {
    expect(QueryFGRecipeSchema.parse({ start_month: "10", start_year: "2026", horizon: "4" }))
      .toMatchObject({ start_month: 10, start_year: 2026, horizon: 4 });
    expect(QueryFGRecipeSchema.parse({}).start_month).toBeUndefined();
  });

  test("list, export and table-report queries carry FG category and size filters", async () => {
    const { QueryFGRecipeExportSchema, RequestFGRecipeTableReportSchema } = await import("./recipe.schema.ts");
    expect(QueryFGRecipeSchema.parse({ category_slug: " edp ", size: "100" })).toMatchObject({ category_slug: "edp", size: 100 });
    expect(QueryFGRecipeSchema.safeParse({ size: "0" }).success).toBe(false);
    expect(QueryFGRecipeSchema.safeParse({ category_slug: "" }).success).toBe(false);
    expect(QueryFGRecipeExportSchema.parse({ recipe_state: "with_recipe", category_slug: "edp", size: "50" }))
      .toMatchObject({ category_slug: "edp", size: 50 });
    expect(RequestFGRecipeTableReportSchema.parse({ scope: "ALL", query: { category_slug: "edp", size: 50 } }).query)
      .toMatchObject({ category_slug: "edp", size: 50 });
  });
});

describe("QueryFGRecipeBOMSchema", () => {
  test("normalizes minimum four-month horizon and rejects invalid bounds", () => {
    expect(QueryFGRecipeBOMSchema.parse({ start_month: "12", start_year: "2026", horizon: "1" }))
      .toEqual({ start_month: 12, start_year: 2026, horizon: 4 });
    expect(QueryFGRecipeBOMSchema.safeParse({ start_month: "12", start_year: "2100", horizon: "2" }).success).toBe(false);
    expect(QueryFGRecipeBOMSchema.safeParse({ start_month: "10", start_year: "2026", horizon: "0" }).success).toBe(false);
  });

  test("rejects a cross-year range that spills past 2100 and accepts the lower bound", () => {
    expect(QueryFGRecipeBOMSchema.safeParse({ start_month: "12", start_year: "2100", horizon: "12" }).success).toBe(false);
    expect(QueryFGRecipeBOMSchema.safeParse({ start_month: "1", start_year: "2000", horizon: "12" }).success).toBe(true);
  });

  test("requires every period field", () => {
    expect(QueryFGRecipeBOMSchema.safeParse({ start_month: "10", start_year: "2026" }).success).toBe(false);
  });
});

describe("ResponseFGRecipeSchema calculation projection", () => {
  const baseResponse = {
    fg_slug: "fg-a", fg_code: "FG-A", fg_name: "FG A", fg_unit: null,
    description: null, items: [], item_count: 0,
    updated_by: null, updated_at: new Date().toISOString(),
  };

  test("stays optional so existing mutation and detail payloads still parse", () => {
    expect(ResponseFGRecipeSchema.safeParse(baseResponse).success).toBe(true);
  });

  test("parses an enriched payload with the BOM calculation", () => {
    const result = ResponseFGRecipeSchema.safeParse({ ...baseResponse, calculation: bomFixture });
    expect(result.success).toBe(true);
  });
});

describe("ResponseFGRecipeBOMSchema", () => {
  test("distinguishes a missing amount from a recorded zero", () => {
    const parsed = ResponseFGRecipeBOMSchema.parse(bomFixture);
    expect(parsed.forecast[1]?.amount).toEqual({ available: false, value: null });
    expect(parsed.history[2]?.amount).toEqual({ available: true, value: 0 });
  });

  test("requires exactly four history periods and a bounded forecast horizon", () => {
    expect(ResponseFGRecipeBOMSchema.safeParse({ ...bomFixture, history: bomFixture.history.slice(0, 3) }).success).toBe(false);
    expect(ResponseFGRecipeBOMSchema.safeParse({ ...bomFixture, forecast: [] }).success).toBe(false);
    expect(ResponseFGRecipeBOMSchema.safeParse({ ...bomFixture, forecast: Array.from({ length: 13 }, (_, i) => bomMonthly(1, 2026 + i, bomAmount(1))) }).success).toBe(false);
  });

  test("rejects non-finite amounts", () => {
    expect(ResponseFGRecipeBOMSchema.safeParse({ ...bomFixture, safety_stock: { available: true, value: Number.POSITIVE_INFINITY } }).success).toBe(false);
  });
});


test("BOM response holds one Safety Stock; the removed Outlet and Total fields and report keys are gone", () => {
  const parsed = ResponseFGRecipeBOMSchema.parse({ ...bomFixture, safety_stock_outlet: bomAmount(3), total_safety_stock: bomAmount(5) });
  expect(parsed).not.toHaveProperty("safety_stock_outlet");
  expect(parsed).not.toHaveProperty("total_safety_stock");
  expect(FG_RECIPE_TABLE_REPORT_COLUMN_KEYS).toContain("bom-safety-stock");
  expect(FG_RECIPE_TABLE_REPORT_COLUMN_KEYS).not.toContain("bom-safety-stock-outlet");
  expect(FG_RECIPE_TABLE_REPORT_COLUMN_KEYS).not.toContain("bom-total-safety-stock");
  const request = { scope: "ALL", query: {}, columns: ["fg_code", "bom-safety-stock"] };
  expect(RequestFGRecipeTableReportSchema.safeParse(request).success).toBe(true);
  expect(RequestFGRecipeTableReportSchema.safeParse({ ...request, columns: ["fg_code", "bom-total-safety-stock"] }).success).toBe(false);
});

describe("recipe fg_status contract", () => {
  const RECIPE_FG_STATUSES = ["PENDING", "ACTIVE", "FAVOURITE", "DISCONTINUE"] as const;
  const rejected = ["NEW_LAUNCHING", "UNKNOWN"] as const;
  const responseBase = {
    fg_slug: "fg-a", fg_code: "FG-A", fg_name: "FG A", fg_unit: null,
    description: null, items: [], item_count: 0,
    updated_by: null, updated_at: new Date().toISOString(),
  };

  test("RecipeFgStatusSchema holds the four recipe statuses without NEW_LAUNCHING", async () => {
    const { RecipeFgStatusSchema } = await import("./recipe.schema.ts");
    expect(RecipeFgStatusSchema.options).toEqual([...RECIPE_FG_STATUSES]);
  });

  test.each(RECIPE_FG_STATUSES)("list, export and report query accept fg_status %s", async (status) => {
    const { QueryFGRecipeExportSchema } = await import("./recipe.schema.ts");
    expect(QueryFGRecipeSchema.parse({ fg_status: status }).fg_status).toBe(status);
    expect(QueryFGRecipeExportSchema.parse({ recipe_state: "with_recipe", fg_status: status }).fg_status).toBe(status);
    expect(RequestFGRecipeTableReportSchema.parse({ scope: "ALL", query: { fg_status: status } }).query?.fg_status).toBe(status);
  });

  test.each(rejected)("list, export and report query reject fg_status %s", async (status) => {
    const { QueryFGRecipeExportSchema } = await import("./recipe.schema.ts");
    expect(QueryFGRecipeSchema.safeParse({ fg_status: status }).success).toBe(false);
    expect(QueryFGRecipeExportSchema.safeParse({ recipe_state: "with_recipe", fg_status: status }).success).toBe(false);
    expect(RequestFGRecipeTableReportSchema.safeParse({ scope: "ALL", query: { fg_status: status } }).success).toBe(false);
  });

  test("fg_status stays optional on every query", async () => {
    const { QueryFGRecipeExportSchema } = await import("./recipe.schema.ts");
    expect(QueryFGRecipeSchema.parse({}).fg_status).toBeUndefined();
    expect(QueryFGRecipeExportSchema.parse({ recipe_state: "with_recipe" }).fg_status).toBeUndefined();
    expect(RequestFGRecipeTableReportSchema.parse({ scope: "ALL", query: {} }).query?.fg_status).toBeUndefined();
  });

  test("response parses with and without fg_status", () => {
    expect(ResponseFGRecipeSchema.safeParse(responseBase).success).toBe(true);
    for (const status of [...RECIPE_FG_STATUSES, "NEW_LAUNCHING"] as const) {
      expect(ResponseFGRecipeSchema.parse({ ...responseBase, fg_status: status }).fg_status).toBe(status);
    }
  });

  test("response rejects an unknown fg_status", () => {
    expect(ResponseFGRecipeSchema.safeParse({ ...responseBase, fg_status: "UNKNOWN" }).success).toBe(false);
  });
});

describe("RequestFGRecipeSchema quantity decimal message (BR10, AC16)", () => {
  test("refuses one decimal too many with the same message and accepts six decimals", () => {
    const tooLong = RequestFGRecipeSchema.safeParse({ items: [{ rm_slug: "rm-a", quantity: 1.0000001 }] });
    expect(tooLong.error?.issues.map((issue) => issue.message)).toContain("Kuantitas maksimal 6 angka desimal");
    expect(RequestFGRecipeSchema.safeParse({ items: [{ rm_slug: "rm-a", quantity: 1.123456 }] }).success).toBe(true);
  });
});

import { describe, expect, test } from "bun:test";
import { MAX_LIST_WINDOW } from "../../lib/boundary.ts";
import {
  PRODUCTION_RECIPE_MAX_LINES,
  PRODUCTION_RECIPE_REPORT_COLUMN_KEYS,
  ParamProductionRecipeSchema,
  ProductionRecipeUnitOptionSchema,
  QueryProductionRecipeComponentSchema,
  QueryProductionRecipeLookupSchema,
  QueryProductionRecipeSchema,
  RequestProductionRecipeReportSchema,
  RequestSaveProductionRecipeSchema,
  ResponseProductionRecipeComponentSchema,
  ResponseProductionRecipeListSchema,
  ResponseProductionRecipeLookupListSchema,
  ResponseProductionRecipeReportSchema,
  ResponseProductionRecipeSchema,
} from "./recipe.schema.ts";

const itemId = "00000000-0000-4000-8000-000000000001";
const rmId = "00000000-0000-4000-8000-000000000002";
const line = (overrides: Record<string, unknown> = {}) => ({ component_item_id: rmId, quantity: 1.5, ...overrides });
const save = (overrides: Record<string, unknown> = {}) => ({ version: 1, items: [line()], ...overrides });

describe("RequestSaveProductionRecipeSchema", () => {
  test("accepts a valid body; the flag defaults to false and the description to undefined", () => {
    const result = RequestSaveProductionRecipeSchema.parse(save({ description: "  Resep dasar  " }));
    expect(result.description).toBe("Resep dasar");
    expect(result.items[0]?.use_size_calc).toBe(false);
    expect(result.version).toBe(1);
  });

  test("AC3: an empty items array is refused with the message of the legacy screen", () => {
    const result = RequestSaveProductionRecipeSchema.safeParse(save({ items: [] }));
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.message).toBe("Resep minimal punya 1 bahan baku");
    expect(result.error?.issues[0]?.path).toEqual(["items"]);
  });

  test("AC4: 0.000001 and 999,999,999,999.9999 are accepted", () => {
    for (const quantity of [0.000001, 1.234567, 999_999_999_999.9999]) {
      expect(RequestSaveProductionRecipeSchema.safeParse(save({ items: [line({ quantity })] })).success).toBe(true);
    }
  });

  test("AC4: 0.0000001, 0, 1,000,000,000,000, and the string \"1\" are refused", () => {
    for (const quantity of [0.0000001, 0, 1_000_000_000_000, "1"]) {
      const result = RequestSaveProductionRecipeSchema.safeParse(save({ items: [line({ quantity })] }));
      expect(result.success).toBe(false);
      expect(result.error?.issues[0]?.path).toEqual(["items", 0, "quantity"]);
    }
  });

  test("AB1: a negative quantity, 7 decimals, and the flag as a string are refused", () => {
    for (const quantity of [-1, -0.000001, 1.2345678]) {
      expect(RequestSaveProductionRecipeSchema.safeParse(save({ items: [line({ quantity })] })).success).toBe(false);
    }
    for (const use_size_calc of ["true", "TRUE", 1, "false"]) {
      const result = RequestSaveProductionRecipeSchema.safeParse(save({ items: [line({ use_size_calc })] }));
      expect(result.success).toBe(false);
      expect(result.error?.issues[0]?.path).toEqual(["items", 0, "use_size_calc"]);
    }
  });

  test("AC6: a description of 500 characters is accepted and 501 is refused; null and absent are accepted", () => {
    expect(RequestSaveProductionRecipeSchema.safeParse(save({ description: "a".repeat(500) })).success).toBe(true);
    const long = RequestSaveProductionRecipeSchema.safeParse(save({ description: "a".repeat(501) }));
    expect(long.success).toBe(false);
    expect(long.error?.issues[0]?.path).toEqual(["description"]);
    expect(RequestSaveProductionRecipeSchema.safeParse(save({ description: null })).success).toBe(true);
    expect(RequestSaveProductionRecipeSchema.safeParse(save()).success).toBe(true);
  });

  test("BR3: 100 lines are accepted and 101 are refused", () => {
    const lines = (count: number) => Array.from({ length: count }, () => line());
    expect(PRODUCTION_RECIPE_MAX_LINES).toBe(100);
    expect(RequestSaveProductionRecipeSchema.safeParse(save({ items: lines(100) })).success).toBe(true);
    expect(RequestSaveProductionRecipeSchema.safeParse(save({ items: lines(101) })).success).toBe(false);
  });

  test("BR35: a repeated component is accepted and keeps its quantities and flags", () => {
    const items = [line({ quantity: 1, use_size_calc: true }), line({ quantity: 5, use_size_calc: false })];
    const result = RequestSaveProductionRecipeSchema.parse(save({ items }));
    expect(result.items).toEqual([
      { component_item_id: rmId, quantity: 1, use_size_calc: true },
      { component_item_id: rmId, quantity: 5, use_size_calc: false },
    ]);
  });

  test("BR33: the version is required and a whole number of 1 or more", () => {
    expect(RequestSaveProductionRecipeSchema.safeParse({ items: [line()] }).success).toBe(false);
    for (const version of [0, -1, 1.5, "1"]) {
      expect(RequestSaveProductionRecipeSchema.safeParse(save({ version })).success).toBe(false);
    }
  });

  test("S10: the body refuses updated_by, status, and totals; the component must be a guid", () => {
    for (const extra of [{ updated_by: "a@b.c" }, { status: "ACTIVE" }, { total: 3 }]) {
      expect(RequestSaveProductionRecipeSchema.safeParse(save(extra)).success).toBe(false);
    }
    expect(RequestSaveProductionRecipeSchema.safeParse(save({ items: [line({ component_item_id: "RM-001" })] })).success).toBe(false);
    expect(RequestSaveProductionRecipeSchema.safeParse(save({ items: [{ ...line(), rm_slug: "x" }] })).success).toBe(false);
  });

  test("BR37: a line takes an optional, nullable unit_id (a whole number above 0); absent and null mean the item unit", () => {
    const parsed = RequestSaveProductionRecipeSchema.parse(save({ items: [line({ unit_id: 4 }), line({ unit_id: null }), line()] }));
    expect(parsed.items.map((item) => item.unit_id)).toEqual([4, null, undefined]);
  });

  test("BR37: a unit_id of 0, a negative number, a fraction, a string, or a boolean is refused at the line", () => {
    for (const unit_id of [0, -1, 1.5, "4", true]) {
      const result = RequestSaveProductionRecipeSchema.safeParse(save({ items: [line({ unit_id })] }));
      expect(result.success).toBe(false);
      expect(result.error?.issues[0]?.path).toEqual(["items", 0, "unit_id"]);
    }
  });

  test("AB20, S10: a save line refuses computed fields (quantity_in_item_unit, unit_options, unit, valid)", () => {
    for (const extra of [{ quantity_in_item_unit: "0.001437" }, { quantity_in_item_unit: 0.001437 }, { unit_options: [] }, { unit: "PCS KTP" }, { valid: true }]) {
      expect(RequestSaveProductionRecipeSchema.safeParse(save({ items: [line({ unit_id: 4, ...extra })] })).success).toBe(false);
    }
  });

  test("AC96, BR41: the bounds of BR3 apply to the quantity in the line unit", () => {
    expect(RequestSaveProductionRecipeSchema.safeParse(save({ items: [line({ unit_id: 4, quantity: 0.000001 })] })).success).toBe(true);
    const tooSmall = RequestSaveProductionRecipeSchema.safeParse(save({ items: [line({ unit_id: 4, quantity: 0.0000001 })] }));
    expect(tooSmall.success).toBe(false);
    expect(tooSmall.error?.issues[0]?.path).toEqual(["items", 0, "quantity"]);
    expect(RequestSaveProductionRecipeSchema.safeParse(save({ items: [line({ unit_id: 4, quantity: 1_000_000_000_000 })] })).success).toBe(false);
  });
});

describe("ParamProductionRecipeSchema", () => {
  test("takes a guid item_id", () => {
    expect(ParamProductionRecipeSchema.parse({ item_id: itemId })).toEqual({ item_id: itemId });
    expect(ParamProductionRecipeSchema.safeParse({ item_id: "GOR-30" }).success).toBe(false);
    expect(ParamProductionRecipeSchema.safeParse({}).success).toBe(false);
  });
});

describe("QueryProductionRecipeSchema", () => {
  test("defaults: page 1, take 50, recipe_state all, updated_at desc", () => {
    expect(QueryProductionRecipeSchema.parse({})).toMatchObject({ page: 1, take: 50, recipe_state: "all", sortBy: "updated_at", sortOrder: "desc" });
  });

  test("query strings convert to numbers; the filters are kept", () => {
    const query = QueryProductionRecipeSchema.parse({
      page: "2", take: "25", search: "  gor  ", category_id: "3", size: "30", status: "DISCONTINUE",
      recipe_state: "with_recipe", sortBy: "sku", sortOrder: "asc", start_month: "10", start_year: "2026", horizon: "6",
    });
    expect(query).toMatchObject({
      page: 2, take: 25, search: "gor", category_id: 3, size: 30, status: "DISCONTINUE",
      recipe_state: "with_recipe", sortBy: "sku", sortOrder: "asc", start_month: 10, start_year: 2026, horizon: 6,
    });
  });

  test("BR5: status NEW_LAUNCHING and an unknown status are refused", () => {
    expect(QueryProductionRecipeSchema.safeParse({ status: "NEW_LAUNCHING" }).success).toBe(false);
    expect(QueryProductionRecipeSchema.safeParse({ status: "ACTIVE" }).success).toBe(true);
    expect(QueryProductionRecipeSchema.safeParse({ status: "DELETED" }).success).toBe(false);
  });

  test("bounds: take 1 to 100, a 101-character search, period ranges, sort whitelist, and recipe_state", () => {
    expect(QueryProductionRecipeSchema.safeParse({ take: "101" }).success).toBe(false);
    expect(QueryProductionRecipeSchema.safeParse({ take: "0" }).success).toBe(false);
    expect(QueryProductionRecipeSchema.safeParse({ page: "0" }).success).toBe(false);
    expect(QueryProductionRecipeSchema.safeParse({ search: "a".repeat(101) }).success).toBe(false);
    expect(QueryProductionRecipeSchema.safeParse({ search: "a".repeat(100) }).success).toBe(true);
    expect(QueryProductionRecipeSchema.safeParse({ start_month: "13" }).success).toBe(false);
    expect(QueryProductionRecipeSchema.safeParse({ start_year: "1999" }).success).toBe(false);
    expect(QueryProductionRecipeSchema.safeParse({ horizon: "13" }).success).toBe(false);
    expect(QueryProductionRecipeSchema.safeParse({ size: "0" }).success).toBe(false);
    expect(QueryProductionRecipeSchema.safeParse({ sortBy: "category" }).success).toBe(false);
    expect(QueryProductionRecipeSchema.safeParse({ recipe_state: "none" }).success).toBe(false);
  });

  test("ADR 0013: the list window refuses a page past the window", () => {
    expect(QueryProductionRecipeSchema.safeParse({ page: String(MAX_LIST_WINDOW / 50), take: "50" }).success).toBe(true);
    expect(QueryProductionRecipeSchema.safeParse({ page: String(MAX_LIST_WINDOW / 50 + 1), take: "50" }).success).toBe(false);
  });
});

describe("QueryProductionRecipeLookupSchema and QueryProductionRecipeComponentSchema", () => {
  test("the lookup takes search, page, take up to 50, and an optional recipe_item_id", () => {
    expect(QueryProductionRecipeLookupSchema.parse({})).toMatchObject({ page: 1, take: 20 });
    expect(QueryProductionRecipeLookupSchema.parse({ search: " alk ", take: "50", recipe_item_id: itemId })).toMatchObject({ search: "alk", take: 50, recipe_item_id: itemId });
    expect(QueryProductionRecipeLookupSchema.safeParse({ take: "51" }).success).toBe(false);
    expect(QueryProductionRecipeLookupSchema.safeParse({ recipe_item_id: "GOR-30" }).success).toBe(false);
    expect(QueryProductionRecipeLookupSchema.safeParse({ page: String(MAX_LIST_WINDOW / 20 + 1) }).success).toBe(false);
  });

  test("the component detail takes the period fields of the list", () => {
    expect(QueryProductionRecipeComponentSchema.parse({})).toEqual({});
    expect(QueryProductionRecipeComponentSchema.parse({ start_month: "10", start_year: "2026", horizon: "4" })).toEqual({ start_month: 10, start_year: 2026, horizon: 4 });
    expect(QueryProductionRecipeComponentSchema.safeParse({ start_month: "0" }).success).toBe(false);
  });
});

const amountMissing = { available: false as const, value: null };
const amount = (value: number) => ({ available: true as const, value });
const month = (m: number, y: number, a: typeof amountMissing | ReturnType<typeof amount>) => ({ month: m, year: y, amount: a });
const history = [month(6, 2026, amount(1)), month(7, 2026, amount(0)), month(8, 2026, amount(3)), month(9, 2026, amount(2))];
const recipeLine = {
  component_item_id: rmId, component_sku: "ALK-01", component_name: "Alkohol", component_unit: "ML", component_type: "RM",
  quantity: 1.5, use_size_calc: false, valid: true, invalid_reason: null,
};
const detail = {
  item_id: itemId, sku: "GOR-30", name: "Gorgeous 30", unit: "Pcs", status: "ACTIVE", description: null,
  line_count: 1, lines: [recipeLine], updated_by: "a@b.c", updated_at: new Date().toISOString(), version: 3,
};
const calculation = {
  period: { start_month: 10, start_year: 2026, horizon: 4 }, eligible: true, history, forecast: amountMissing, safety_stock: amountMissing,
};

describe("recipe responses", () => {
  test("the detail parses; quantity is a number; invalid_reason takes the three reasons or null", () => {
    expect(ResponseProductionRecipeSchema.parse(detail).lines[0]?.quantity).toBe(1.5);
    for (const invalid_reason of ["TRASHED", "OTHERS", "NOT_BOUGHT"] as const) {
      const parsed = ResponseProductionRecipeSchema.parse({ ...detail, lines: [{ ...recipeLine, valid: false, invalid_reason }] });
      expect(parsed.lines[0]?.invalid_reason).toBe(invalid_reason);
    }
    expect(ResponseProductionRecipeSchema.safeParse({ ...detail, lines: [{ ...recipeLine, invalid_reason: "SELF" }] }).success).toBe(false);
    expect(ResponseProductionRecipeSchema.safeParse({ ...detail, lines: [{ ...recipeLine, quantity: "1.5" }] }).success).toBe(false);
  });

  test("the detail has no slug, code, or barcode field on the wire", () => {
    const parsed = ResponseProductionRecipeSchema.parse({ ...detail, slug: "x", code: "y", barcode: "z" });
    expect(parsed).not.toHaveProperty("slug");
    expect(parsed).not.toHaveProperty("code");
    expect(parsed).not.toHaveProperty("barcode");
  });

  test("the list echoes the query and holds the calculation with four history months", () => {
    const list = ResponseProductionRecipeListSchema.parse({
      items: [{ ...detail, calculation }], total: 1, page: 1, take: 50, query: QueryProductionRecipeSchema.parse({}),
    });
    expect(list.items[0]?.calculation.history).toHaveLength(4);
    expect(list.items[0]?.calculation.forecast).toEqual(amountMissing);
    const fewer = { ...calculation, history: history.slice(0, 3) };
    expect(ResponseProductionRecipeListSchema.safeParse({ items: [{ ...detail, calculation: fewer }], total: 1, page: 1, take: 50, query: {} }).success).toBe(false);
  });

  test("an amount is either available with a number or unavailable with null", () => {
    const bad = { ...calculation, forecast: { available: true, value: null } };
    expect(ResponseProductionRecipeListSchema.safeParse({ items: [{ ...detail, calculation: bad }], total: 1, page: 1, take: 50, query: {} }).success).toBe(false);
  });

  const unitOption = { unit_id: 4, name: "PCS KTP", ratio: { n: "1", d: "696" } };
  const unitLine = { ...recipeLine, unit_id: 4, unit: "PCS KTP", quantity_in_item_unit: "0.001437" };

  test("H06: an old line without the F1 fields still parses (additive lock)", () => {
    const parsed = ResponseProductionRecipeSchema.parse(detail);
    expect(parsed.lines[0]?.unit_id).toBeUndefined();
    expect(parsed.lines[0]?.unit).toBeUndefined();
    expect(parsed.lines[0]?.quantity_in_item_unit).toBeUndefined();
    expect(parsed.lines[0]?.unit_options).toBeUndefined();
  });

  test("BR39, BR43: the detail line holds unit_id, unit, quantity_in_item_unit, and unit_options", () => {
    const parsed = ResponseProductionRecipeSchema.parse({ ...detail, lines: [{ ...unitLine, unit_options: [{ unit_id: 1, name: "KG", ratio: { n: "1", d: "1" } }, unitOption] }] });
    expect(parsed.lines[0]?.unit_id).toBe(4);
    expect(parsed.lines[0]?.quantity_in_item_unit).toBe("0.001437");
    expect(parsed.lines[0]?.unit_options?.[1]?.ratio).toEqual({ n: "1", d: "696" });
    const itemUnit = ResponseProductionRecipeSchema.parse({ ...detail, lines: [{ ...recipeLine, unit_id: null, unit: "ML", quantity_in_item_unit: "1.5" }] });
    expect(itemUnit.lines[0]?.unit_id).toBeNull();
  });

  test("BR39: quantity_in_item_unit is a decimal string of at most 6 decimals without trailing zeros", () => {
    for (const quantity_in_item_unit of ["0", "12", "1.436782", "0.000001", "999999999999.9999"]) {
      expect(ResponseProductionRecipeSchema.safeParse({ ...detail, lines: [{ ...unitLine, quantity_in_item_unit }] }).success).toBe(true);
    }
    for (const quantity_in_item_unit of [1.5, "1.50", "1.0000001", "01", "-1", "1,5", "", "1e-6"]) {
      expect(ResponseProductionRecipeSchema.safeParse({ ...detail, lines: [{ ...unitLine, quantity_in_item_unit }] }).success).toBe(false);
    }
  });

  test("the ratio of a unit option is two digit strings: no sign, no decimal point, no leading zero, a divisor above 0", () => {
    expect(ProductionRecipeUnitOptionSchema.parse(unitOption)).toEqual(unitOption);
    for (const ratio of [{ n: "0", d: "1" }, { n: "1", d: "0" }, { n: "-1", d: "2" }, { n: "1.5", d: "2" }, { n: "01", d: "2" }, { n: 1, d: "2" }, { n: "1" }]) {
      expect(ProductionRecipeUnitOptionSchema.safeParse({ ...unitOption, ratio }).success).toBe(false);
    }
    expect(ProductionRecipeUnitOptionSchema.safeParse({ ...unitOption, unit_id: 0 }).success).toBe(false);
  });

  test("the list line carries the unit fields but no unit_options (BR43)", () => {
    const list = ResponseProductionRecipeListSchema.parse({
      items: [{ ...detail, lines: [{ ...unitLine, unit_options: [unitOption] }], calculation }], total: 1, page: 1, take: 50, query: QueryProductionRecipeSchema.parse({}),
    });
    const listLine = list.items[0]?.lines[0];
    expect(listLine?.unit_id).toBe(4);
    expect(listLine?.quantity_in_item_unit).toBe("0.001437");
    expect(listLine).not.toHaveProperty("unit_options");
  });

  test("H06, FT08: the detail line and the list line take an optional positive integer id", () => {
    const detailParsed = ResponseProductionRecipeSchema.parse({ ...detail, lines: [{ ...recipeLine, id: 12 }] });
    expect(detailParsed.lines[0]?.id).toBe(12);
    const listParsed = ResponseProductionRecipeListSchema.parse({
      items: [{ ...detail, lines: [{ ...recipeLine, id: 7 }], calculation }], total: 1, page: 1, take: 50, query: QueryProductionRecipeSchema.parse({}),
    });
    expect(listParsed.items[0]?.lines[0]?.id).toBe(7);
    expect(ResponseProductionRecipeSchema.parse(detail).lines[0]?.id).toBeUndefined();
    for (const id of [0, -1, 1.5, "1", null]) {
      expect(ResponseProductionRecipeSchema.safeParse({ ...detail, lines: [{ ...recipeLine, id }] }).success).toBe(false);
    }
  });

  test("the lookup item takes optional unit_options", () => {
    const base = { item_id: rmId, sku: "KA-0.6MM", name: "Kertas", unit: "KG", type: "RM" };
    expect(ResponseProductionRecipeLookupListSchema.parse({ items: [base], total: 1, page: 1, take: 20 }).items[0]?.unit_options).toBeUndefined();
    const parsed = ResponseProductionRecipeLookupListSchema.parse({ items: [{ ...base, unit_options: [unitOption] }], total: 1, page: 1, take: 20 });
    expect(parsed.items[0]?.unit_options).toEqual([unitOption]);
    expect(ResponseProductionRecipeLookupListSchema.safeParse({ items: [{ ...base, unit_options: [{ ...unitOption, ratio: { n: "x", d: "1" } }] }], total: 1, page: 1, take: 20 }).success).toBe(false);
  });

  test("the lookup list holds item_id, sku, name, unit, and type", () => {
    const parsed = ResponseProductionRecipeLookupListSchema.parse({
      items: [{ item_id: rmId, sku: "ALK-01", name: "Alkohol", unit: "ML", type: "RM" }], total: 1, page: 1, take: 20,
    });
    expect(parsed.items[0]?.type).toBe("RM");
    expect(ResponseProductionRecipeLookupListSchema.safeParse({ items: [{ item_id: rmId, sku: "A", name: "B", unit: "ML", type: "XX" }], total: 1, page: 1, take: 20 }).success).toBe(false);
  });

  test("the component detail parses without and with the commercial block", () => {
    const component = {
      component: { item_id: rmId, sku: "ALK-01", name: "Alkohol", unit: "ML", type: "RM", category: "Aroma" },
      period: { start_month: 10, start_year: 2026, horizon: 4 },
      stock: amountMissing, total_requirement: amountMissing, stock_gap: amountMissing,
      affected_fg_count: 1,
      allocations: [{ item_id: itemId, sku: "GOR-30", name: "Gorgeous 30", history, monthly: amountMissing, safety_stock: amountMissing }],
      totals: { history, monthly: amountMissing, safety_stock: amountMissing },
      commercial_access: false,
    };
    expect(ResponseProductionRecipeComponentSchema.parse(component).commercial).toBeUndefined();
    const withCommercial = ResponseProductionRecipeComponentSchema.parse({
      ...component, commercial_access: true,
      commercial: { supplier_name: "PT Kaca", source: "LOCAL", price: 1500.5, currency: "IDR", category: "Aroma" },
    });
    expect(withCommercial.commercial?.price).toBe(1500.5);
    expect(ResponseProductionRecipeComponentSchema.safeParse({ ...component, totals: { ...component.totals, history: history.slice(0, 2) } }).success).toBe(false);
  });
});

describe("recipe report (BR15, BR21)", () => {
  test("BR44: the default columns are the ten columns of the export, UNIT and QUANTITY RM UNIT after QUANTITY, and hold no DESCRIPTION", () => {
    expect(PRODUCTION_RECIPE_REPORT_COLUMN_KEYS).toEqual([
      "fg_sku", "fg_name", "fg_unit", "rm_sku", "rm_name", "rm_unit", "quantity", "unit", "quantity_item_unit", "use_size_calc",
    ]);
    expect(PRODUCTION_RECIPE_REPORT_COLUMN_KEYS as readonly string[]).not.toContain("description");
  });

  test("scope ALL takes a strict filter query and refuses paging fields", () => {
    expect(RequestProductionRecipeReportSchema.safeParse({ scope: "ALL", query: { recipe_state: "with_recipe", search: "gor", status: "ACTIVE", category_id: 3, size: 30, sortBy: "sku", sortOrder: "asc" } }).success).toBe(true);
    for (const query of [{ page: 1 }, { take: 10 }, { visibleColumns: ["sku"] }, { status: "NEW_LAUNCHING" }]) {
      expect(RequestProductionRecipeReportSchema.safeParse({ scope: "ALL", query }).success).toBe(false);
    }
  });

  test("scope SELECTED takes 1 or more unique guids; the columns are the known keys and unique", () => {
    expect(RequestProductionRecipeReportSchema.safeParse({ scope: "SELECTED", selected_ids: [itemId], columns: ["fg_sku", "rm_sku"] }).success).toBe(true);
    expect(RequestProductionRecipeReportSchema.safeParse({ scope: "ALL", columns: ["quantity", "unit", "quantity_item_unit"] }).success).toBe(true);
    expect(RequestProductionRecipeReportSchema.safeParse({ scope: "SELECTED", selected_ids: [] }).success).toBe(false);
    expect(RequestProductionRecipeReportSchema.safeParse({ scope: "SELECTED", selected_ids: [itemId, itemId] }).success).toBe(false);
    expect(RequestProductionRecipeReportSchema.safeParse({ scope: "SELECTED", selected_ids: ["GOR-30"] }).success).toBe(false);
    expect(RequestProductionRecipeReportSchema.safeParse({ scope: "ALL", columns: ["description"] }).success).toBe(false);
    expect(RequestProductionRecipeReportSchema.safeParse({ scope: "ALL", columns: ["fg_sku", "fg_sku"] }).success).toBe(false);
    expect(RequestProductionRecipeReportSchema.safeParse({ scope: "ALL", selected_ids: [itemId] }).success).toBe(false);
  });

  test("the print response keeps the table shape and refuses an unknown column key", () => {
    const report = { title: "Resep (BOM)", columns: [{ key: "fg_sku", label: "FG SKU" }], rows: [{ fg_sku: "GOR-30" }], total: 1 };
    expect(ResponseProductionRecipeReportSchema.parse(report).total).toBe(1);
    const unitReport = { ...report, columns: [{ key: "unit", label: "UNIT" }, { key: "quantity_item_unit", label: "QUANTITY RM UNIT" }], rows: [{ unit: "PCS KTP", quantity_item_unit: "0.001437" }] };
    expect(ResponseProductionRecipeReportSchema.parse(unitReport).columns.map((column) => column.key)).toEqual(["unit", "quantity_item_unit"]);
    expect(ResponseProductionRecipeReportSchema.safeParse({ ...report, columns: [{ key: "description", label: "DESCRIPTION" }], rows: [{ description: "x" }] }).success).toBe(false);
    expect(ResponseProductionRecipeReportSchema.safeParse({ ...report, total: 2 }).success).toBe(false);
  });
});

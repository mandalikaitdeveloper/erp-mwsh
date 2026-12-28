import { describe, test, expect } from "bun:test";
import {
  RequestRmPlanningSchema,
  ParamRmPlanningSchema,
  QueryRmPlanningSchema,
  ResponseRmPlanningSchema,
  RmPlanningColumnSchema,
  RmPlanningGroupSchema,
} from "./rm-planning.schema.ts";

const ITEM_A = "0f6a5c2e-8b1d-4c3a-9e7f-1a2b3c4d5e6f";
const ITEM_B = "7c9e6679-7425-40de-944b-e07fc1f90ae7";

describe("RM planning request contract", () => {
  test("accepts large two-decimal quantities without accepting extra precision", () => {
    for (const quantity of [0, 0.01, 1234567.89, 9999999.99, Number.MAX_SAFE_INTEGER / 100]) {
      expect(RequestRmPlanningSchema.safeParse({ quantity }).success).toBe(true);
    }
    for (const quantity of [0.001, 1.234, 1234567.891, -1, Infinity, NaN, Number.MAX_SAFE_INTEGER / 100 + 1]) {
      expect(RequestRmPlanningSchema.safeParse({ quantity }).success).toBe(false);
    }
  });
  test("required pick accepts quantity 0 (zero is a valid present override)", () => {
    const parsed = RequestRmPlanningSchema
      .pick({ item_id: true, month: true, year: true, quantity: true })
      .required()
      .parse({ item_id: "0f6a5c2e-8b1d-4c3a-9e7f-1a2b3c4d5e6f", month: 12, year: 2026, quantity: 0 });
    expect(parsed.quantity).toBe(0);
  });

  test("rejects string numbers in JSON request fields", () => {
    expect(RequestRmPlanningSchema.safeParse({ quantity: "1" }).success).toBe(false);
    expect(RequestRmPlanningSchema.safeParse({ month: "12" }).success).toBe(false);
    expect(RequestRmPlanningSchema.safeParse({ total_need_horizon: "4" }).success).toBe(false);
  });

  test("rejects duplicate slugs and empty selections", () => {
    expect(RequestRmPlanningSchema.safeParse({ item_ids: [ITEM_A, ITEM_A] }).success).toBe(false);
    expect(RequestRmPlanningSchema.safeParse({ item_ids: [] }).success).toBe(false);
    expect(RequestRmPlanningSchema.safeParse({ item_ids: [ITEM_A, ITEM_B] }).success).toBe(true);
  });

  test("ParamRmPlanningSchema requires a non-empty slug", () => {
    expect(ParamRmPlanningSchema.safeParse({ item_id: "" }).success).toBe(false);
    expect(ParamRmPlanningSchema.parse({ item_id: ITEM_A }).item_id).toBe(ITEM_A);
  });
});

describe("RM planning query contract", () => {
  test("converts string month/year from the URL boundary", () => {
    const parsed = QueryRmPlanningSchema.parse({ month: "12", year: "2026" });
    expect(parsed.month).toBe(12);
    expect(parsed.year).toBe(2026);
  });

  test("rejects an unknown supplier group", () => {
    expect(QueryRmPlanningSchema.safeParse({ group: "IMPORT" }).success).toBe(false);
    expect(QueryRmPlanningSchema.safeParse({ group: "FP_IMPORT" }).success).toBe(true);
    expect(QueryRmPlanningSchema.safeParse({ group: "FFO" }).success).toBe(true);
  });

  test("accepts only VISIBLE/HIDDEN/ALL visibility", () => {
    expect(QueryRmPlanningSchema.safeParse({ visibility: "ALL" }).success).toBe(true);
    expect(QueryRmPlanningSchema.safeParse({ visibility: "HIDDEN" }).success).toBe(true);
    expect(QueryRmPlanningSchema.safeParse({ visibility: "GONE" }).success).toBe(false);
  });

  test("accepts table export mode with valid unique columns", () => {
    const parsed = QueryRmPlanningSchema.parse({
      export_mode: "table",
      export_columns: "sku,name,total_need",
    });
    expect(parsed.export_mode).toBe("table");
    expect(parsed.export_columns).toBe("sku,name,total_need");
  });

  test("rejects unknown or duplicate export columns and non-table modes", () => {
    expect(QueryRmPlanningSchema.safeParse({ export_columns: "sku,not_a_column" }).success).toBe(false);
    expect(QueryRmPlanningSchema.safeParse({ export_columns: "sku,sku" }).success).toBe(false);
    expect(QueryRmPlanningSchema.safeParse({ export_mode: "legacy" }).success).toBe(false);
  });

  test("validates comma-separated selected item ids for uniqueness and UUID shape (BR19)", () => {
    expect(QueryRmPlanningSchema.safeParse({ selected_item_ids: `${ITEM_A},${ITEM_B}` }).success).toBe(true);
    expect(QueryRmPlanningSchema.safeParse({ selected_item_ids: `${ITEM_A},${ITEM_A}` }).success).toBe(false);
    expect(QueryRmPlanningSchema.safeParse({ selected_item_ids: "oil,resin" }).success).toBe(false);
    expect(QueryRmPlanningSchema.safeParse({ selected_rm_slugs: "oil,resin" }).data).not.toHaveProperty("selected_rm_slugs");
  });

  test("every documented export column id is a valid enum member", () => {
    for (const column of [
      "sku", "name", "lead_time", "moq", "sales-history", "forecast-values",
      "mape", "total_forecast", "safety_stock", "total_demand", "need_produce",
      "recipe_safety_stock_avg", "add_ss_ratio", "total_need", "recommendation", "recommendation_correction",
      "workorder", "current_stock", "net_stock", "current_stock_open_po",
      "open_po_monthly", "total_po", "supplier_group", "source", "total_need_two_months",
      // rm-notes A1: the "Catatan" column of the CSV and print reports.
      "note",
      // recommendation-approval BR2: the WO Priority of the read month ("Priority").
      "work_order_priority",
    ]) {
      expect(RmPlanningColumnSchema.safeParse(column).success).toBe(true);
    }
  });
});

describe("RM planning Work Order review filter", () => {
  test("accepts the four Status WO values and rejects others", () => {
    for (const value of ["EMPTY", "PENDING", "CORRECTION", "APPROVED"] as const) {
      expect(QueryRmPlanningSchema.parse({ work_order_review: value }).work_order_review).toBe(value);
    }
    expect(QueryRmPlanningSchema.parse({}).work_order_review).toBeUndefined();
    expect(QueryRmPlanningSchema.safeParse({ work_order_review: "DRAFT" }).success).toBe(false);
  });
});

describe("RM planning response contract", () => {
  const valid = {
    source: "FG_BOM",
    group: "FFO",
    supplier_priority_valid: true,
    work_order_id: 12,
    hidden_at: null,
    effective_horizon: 2,
    monthly: [
      { month: 12, year: 2026, source_need: 40, override_need: 0, effective_need: 0, locked: false },
      { month: 1, year: 2027, source_need: 60, override_need: null, effective_need: 60, locked: false },
    ],
    safety_stock: 10,
    total_need: 60,
    total_need_two_months: 60,
    recommendation_quantity: 25,
  };

  test("accepts override 0 and null side by side", () => {
    const parsed = ResponseRmPlanningSchema.parse(valid);
    expect(parsed.monthly[0]!.override_need).toBe(0);
    expect(parsed.monthly[1]!.override_need).toBeNull();
  });

  test("accepts a null group and invalid supplier flag", () => {
    const parsed = ResponseRmPlanningSchema.parse({
      ...valid, group: null, supplier_priority_valid: false,
    });
    expect(parsed.group).toBeNull();
    expect(parsed.supplier_priority_valid).toBe(false);
  });

  test("rejects negative override, safety and recommendation values", () => {
    expect(ResponseRmPlanningSchema.safeParse({
      ...valid, monthly: [{ ...valid.monthly[0], override_need: -1 }],
    }).success).toBe(false);
    expect(ResponseRmPlanningSchema.safeParse({ ...valid, recommendation_quantity: -1 }).success).toBe(false);
    expect(ResponseRmPlanningSchema.safeParse({ ...valid, safety_stock: -1 }).success).toBe(true);
  });

  test("rejects an empty monthly array", () => {
    expect(ResponseRmPlanningSchema.safeParse({ ...valid, monthly: [] }).success).toBe(false);
  });

  test("carries the purchase category of the preferred supplier", () => {
    expect(ResponseRmPlanningSchema.parse(valid).purchase_category).toBeUndefined();
    expect(ResponseRmPlanningSchema.parse({ ...valid, purchase_category: null }).purchase_category).toBeNull();
    for (const category of ["FRAGRANCE", "IMPORT", "LOCAL"] as const) {
      expect(ResponseRmPlanningSchema.parse({ ...valid, purchase_category: category }).purchase_category).toBe(category);
    }
    expect(ResponseRmPlanningSchema.safeParse({ ...valid, purchase_category: "TESTER" }).success).toBe(false);
  });

  test("accepts the TESTER group", () => {
    expect(RmPlanningGroupSchema.safeParse("TESTER").success).toBe(true);
    expect(QueryRmPlanningSchema.safeParse({ group: "TESTER" }).success).toBe(true);
    expect(ResponseRmPlanningSchema.parse({ ...valid, group: "TESTER" }).group).toBe("TESTER");
    expect(RmPlanningGroupSchema.safeParse("OTHER").success).toBe(false);
  });

  test("the anchor object left the response (BR12)", () => {
    expect(ResponseRmPlanningSchema.shape).not.toHaveProperty("anchor");
    expect(ResponseRmPlanningSchema.parse({ ...valid, anchor: { role: "MEMBER" } })).not.toHaveProperty("anchor");
  });
});

test("report column keys: sku and name replace rm_code and rm_name; in_qc left (BR19, BR8)", () => {
  for (const column of ["sku", "name"]) expect(RmPlanningColumnSchema.safeParse(column).success).toBe(true);
  for (const column of ["rm_code", "rm_name", "in_qc"]) expect(RmPlanningColumnSchema.safeParse(column).success).toBe(false);
  expect(QueryRmPlanningSchema.safeParse({ export_columns: "rm_code,total_need" }).success).toBe(false);
  expect(QueryRmPlanningSchema.safeParse({ export_columns: "in_qc" }).success).toBe(false);
});

test("planning reports hold one Safety Stock column; the removed Outlet SS and Total SS keys are rejected", () => {
  expect(RmPlanningColumnSchema.safeParse("safety_stock").success).toBe(true);
  expect(RmPlanningColumnSchema.safeParse("safety_stock_outlet").success).toBe(false);
  expect(RmPlanningColumnSchema.safeParse("total_safety_stock").success).toBe(false);
});

test("BR12: the removed Base column is rejected; the Final recommendation stays", () => {
  expect(RmPlanningColumnSchema.safeParse("recommendation_base").success).toBe(false);
  expect(QueryRmPlanningSchema.safeParse({ export_columns: "name,recommendation_base,recommendation" }).success).toBe(false);
  expect(QueryRmPlanningSchema.safeParse({ export_columns: "name,recommendation" }).success).toBe(true);
});

describe("RM category filter (rm-category-filter BR4, AC3, AB2)", () => {
  const slugsOf = (count: number) => Array.from({ length: count }, (_, i) => `cat-${i}`).join(",");

  test("accepts 1 to 50 category slugs as one comma-separated string", () => {
    expect(QueryRmPlanningSchema.parse({ category_slugs: "botol" }).category_slugs).toBe("botol");
    expect(QueryRmPlanningSchema.parse({ category_slugs: "botol,kemasan" }).category_slugs).toBe("botol,kemasan");
    expect(QueryRmPlanningSchema.safeParse({ category_slugs: slugsOf(50) }).success).toBe(true);
    expect(QueryRmPlanningSchema.safeParse({}).success).toBe(true);
  });

  test("rejects more than 50 slugs, an empty item, a duplicate, and a slug over 255 characters", () => {
    for (const value of [slugsOf(51), "", "botol,,kemasan", "botol,", "botol,botol", "x".repeat(256)]) {
      expect(QueryRmPlanningSchema.safeParse({ category_slugs: value }).success).toBe(false);
    }
  });
});

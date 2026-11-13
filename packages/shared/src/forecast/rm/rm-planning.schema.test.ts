import { describe, test, expect } from "bun:test";
import {
  RequestRmPlanningSchema,
  ParamRmPlanningSchema,
  QueryRmPlanningSchema,
  ResponseRmPlanningSchema,
  RmPlanningColumnSchema,
  RmPlanningGroupSchema,
} from "./rm-planning.schema.ts";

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
      .pick({ rm_slug: true, month: true, year: true, quantity: true })
      .required()
      .parse({ rm_slug: "oil", month: 12, year: 2026, quantity: 0 });
    expect(parsed.quantity).toBe(0);
  });

  test("rejects string numbers in JSON request fields", () => {
    expect(RequestRmPlanningSchema.safeParse({ quantity: "1" }).success).toBe(false);
    expect(RequestRmPlanningSchema.safeParse({ month: "12" }).success).toBe(false);
    expect(RequestRmPlanningSchema.safeParse({ total_need_horizon: "4" }).success).toBe(false);
  });

  test("rejects duplicate slugs and empty selections", () => {
    expect(RequestRmPlanningSchema.safeParse({ rm_slugs: ["oil", "oil"] }).success).toBe(false);
    expect(RequestRmPlanningSchema.safeParse({ rm_slugs: [] }).success).toBe(false);
    expect(RequestRmPlanningSchema.safeParse({ rm_slugs: ["oil", "resin"] }).success).toBe(true);
  });

  test("ParamRmPlanningSchema requires a non-empty slug", () => {
    expect(ParamRmPlanningSchema.safeParse({ rm_slug: "" }).success).toBe(false);
    expect(ParamRmPlanningSchema.parse({ rm_slug: "oil" }).rm_slug).toBe("oil");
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
      export_columns: "rm_code,rm_name,total_need",
    });
    expect(parsed.export_mode).toBe("table");
    expect(parsed.export_columns).toBe("rm_code,rm_name,total_need");
  });

  test("rejects unknown or duplicate export columns and non-table modes", () => {
    expect(QueryRmPlanningSchema.safeParse({ export_columns: "rm_code,not_a_column" }).success).toBe(false);
    expect(QueryRmPlanningSchema.safeParse({ export_columns: "rm_code,rm_code" }).success).toBe(false);
    expect(QueryRmPlanningSchema.safeParse({ export_mode: "legacy" }).success).toBe(false);
  });

  test("validates comma-separated selected slugs for uniqueness", () => {
    expect(QueryRmPlanningSchema.safeParse({ selected_rm_slugs: "oil,resin" }).success).toBe(true);
    expect(QueryRmPlanningSchema.safeParse({ selected_rm_slugs: "oil,oil" }).success).toBe(false);
  });

  test("every documented export column id is a valid enum member", () => {
    for (const column of [
      "rm_code", "rm_name", "lead_time", "moq", "sales-history", "forecast-values",
      "mape", "total_forecast", "safety_stock", "total_demand", "need_produce",
      "recipe_safety_stock_avg", "add_ss_ratio", "total_need", "recommendation", "recommendation_correction",
      "workorder", "current_stock", "net_stock", "current_stock_open_po",
      "open_po_monthly", "total_po", "supplier_group", "source", "total_need_two_months",
      // rm-notes A1: the "Catatan" column of the CSV and print reports.
      "note",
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

  describe("anchor row object", () => {
    const anchor = {
      role: "MEMBER" as "ANCHOR" | "MEMBER", group_id: 1, group_name: "Kertas Absorb 0.6MM", sheets: 2197.27, packs: 21.97,
      paired_fg_stock: 120, coverage_months: 1.5, anchor_overridden: false,
      minimum_order_packs: null as number | null, minimum_order_stock_quantity: null as number | null,
    };

    test("is optional and nullable", () => {
      expect(ResponseRmPlanningSchema.parse(valid).anchor).toBeUndefined();
      expect(ResponseRmPlanningSchema.parse({ ...valid, anchor: null }).anchor).toBeNull();
    });

    test("parses a member and an anchor object", () => {
      expect(ResponseRmPlanningSchema.parse({ ...valid, anchor }).anchor).toEqual(anchor);
      const anchorRole = {
        ...anchor, role: "ANCHOR" as const, paired_fg_stock: null, coverage_months: null, anchor_overridden: true,
        minimum_order_packs: 20, minimum_order_stock_quantity: 714.29,
      };
      expect(ResponseRmPlanningSchema.parse({ ...valid, anchor: anchorRole }).anchor).toEqual(anchorRole);
    });

    test("requires the minimum order fields and rejects a non-finite value", () => {
      const { minimum_order_packs: _packs, ...withoutPacks } = anchor;
      const { minimum_order_stock_quantity: _stock, ...withoutStock } = anchor;
      expect(ResponseRmPlanningSchema.safeParse({ ...valid, anchor: withoutPacks }).success).toBe(false);
      expect(ResponseRmPlanningSchema.safeParse({ ...valid, anchor: withoutStock }).success).toBe(false);
      expect(ResponseRmPlanningSchema.safeParse({ ...valid, anchor: { ...anchor, minimum_order_stock_quantity: Infinity } }).success).toBe(false);
    });

    test("rejects an unknown role and a non-finite number", () => {
      expect(ResponseRmPlanningSchema.safeParse({ ...valid, anchor: { ...anchor, role: "OTHER" } }).success).toBe(false);
      expect(ResponseRmPlanningSchema.safeParse({ ...valid, anchor: { ...anchor, sheets: Infinity } }).success).toBe(false);
      expect(ResponseRmPlanningSchema.safeParse({ ...valid, anchor: { ...anchor, group_id: 0 } }).success).toBe(false);
    });

    test("BR19: parses the member Base and whole sheets; both stay optional and nullable", () => {
      const member = { ...anchor, yield_per_anchor_unit: 232, base_recommendation_quantity: 86565, recommendation_sheets: 374 };
      expect(ResponseRmPlanningSchema.parse({ ...valid, anchor: member }).anchor).toEqual(member);
      const anchorRole = { ...anchor, role: "ANCHOR" as const, base_recommendation_quantity: null, recommendation_sheets: null };
      expect(ResponseRmPlanningSchema.parse({ ...valid, anchor: anchorRole }).anchor).toEqual(anchorRole);
      expect(ResponseRmPlanningSchema.parse({ ...valid, anchor }).anchor).toEqual(anchor);
    });

    test("BR19: rejects a negative or non-finite Base and a fractional or negative sheet count", () => {
      for (const bad of [{ base_recommendation_quantity: -1 }, { base_recommendation_quantity: Infinity },
        { recommendation_sheets: 1.5 }, { recommendation_sheets: -1 }]) {
        expect(ResponseRmPlanningSchema.safeParse({ ...valid, anchor: { ...anchor, ...bad } }).success).toBe(false);
      }
    });
  });
});


test("planning reports hold one Safety Stock column; the removed Outlet SS and Total SS keys are rejected", () => {
  expect(RmPlanningColumnSchema.safeParse("safety_stock").success).toBe(true);
  expect(RmPlanningColumnSchema.safeParse("safety_stock_outlet").success).toBe(false);
  expect(RmPlanningColumnSchema.safeParse("total_safety_stock").success).toBe(false);
});

test("BR19: the report accepts the Base column next to the Final recommendation", () => {
  expect(RmPlanningColumnSchema.safeParse("recommendation_base").success).toBe(true);
  expect(QueryRmPlanningSchema.safeParse({ export_columns: "rm_name,recommendation_base,recommendation" }).success).toBe(true);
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

import { describe, expect, test } from "bun:test";
import {
  QueryRecipeMaterialSchema,
  ParamRecipeMaterialSchema,
  ResponseRecipeMaterialSchema,
} from "./materials.schema.ts";

const amount = (value: number) => ({ available: true as const, value });
const missing = { available: false as const, value: null };
const allocation = {
  fg_slug: "fg-a",
  fg_code: "FG-A",
  fg_name: "FG A",
  history: [
    { month: 6, year: 2026, amount: amount(1) },
    { month: 7, year: 2026, amount: missing },
    { month: 8, year: 2026, amount: amount(0) },
    { month: 9, year: 2026, amount: amount(3) },
  ],
  monthly: [
    { month: 10, year: 2026, amount: amount(5) },
    { month: 11, year: 2026, amount: missing },
  ],
  safety_stock: amount(2),
};

const totals = {
  history: [
    { month: 6, year: 2026, value: 1, complete: true },
    { month: 7, year: 2026, value: 0, complete: false },
    { month: 8, year: 2026, value: 0, complete: true },
    { month: 9, year: 2026, value: 3, complete: true },
  ],
  monthly: [
    { month: 10, year: 2026, value: 5, complete: true },
    { month: 11, year: 2026, value: 0, complete: false },
  ],
  safety_stock: { value: 2, complete: true },
};

const base = {
  material: { slug: "rm-a", barcode: null, name: "RM A", unit: "KG" },
  period: { start_month: 10, start_year: 2026, horizon: 2 },
  stock: 15,
  total_requirement: 90,
  stock_gap: -75,
  complete: false,
  affected_fg_count: 2,
  allocations: [allocation],
  totals,
};

describe("QueryRecipeMaterialSchema / ParamRecipeMaterialSchema", () => {
  test("reuses the required BOM period fields", () => {
    expect(QueryRecipeMaterialSchema.parse({ start_month: "10", start_year: "2026", horizon: "4" }))
      .toEqual({ start_month: 10, start_year: 2026, horizon: 4 });
    expect(QueryRecipeMaterialSchema.safeParse({ start_month: "10", start_year: "2026" }).success).toBe(false);
  });

  test("param requires a nonempty trimmed rm_slug within 255 chars", () => {
    expect(ParamRecipeMaterialSchema.parse({ rm_slug: "  rm-a  " })).toEqual({ rm_slug: "rm-a" });
    expect(ParamRecipeMaterialSchema.safeParse({ rm_slug: "" }).success).toBe(false);
    expect(ParamRecipeMaterialSchema.safeParse({ rm_slug: "a".repeat(256) }).success).toBe(false);
  });
});

describe("ResponseRecipeMaterialSchema", () => {
  test("preserves supplier currency and rejects an unsupported currency", () => {
    const response = { ...base, commercial_access: true, commercial: { supplier: "S", category: null, source: "IMPORT", price: 10, currency: "USD" as const } };
    const parsed = ResponseRecipeMaterialSchema.parse(response);
    expect(parsed.commercial_access && parsed.commercial).toEqual(response.commercial);
    expect(ResponseRecipeMaterialSchema.safeParse({ ...response, commercial: { ...response.commercial, currency: "INVALID" } }).success).toBe(false);
  });
  test("omits commercial metadata when access is false and rejects smuggled fields", () => {
    const parsed = ResponseRecipeMaterialSchema.parse({ ...base, commercial_access: false });
    expect("commercial" in parsed).toBe(false);
    expect(ResponseRecipeMaterialSchema.safeParse({
      ...base, commercial_access: false,
      commercial: { supplier: "S", category: "C", source: "LOCAL", price: 1 },
    }).success).toBe(false);
  });

  test("requires commercial metadata when access is true, allowing a null price", () => {
    expect(ResponseRecipeMaterialSchema.safeParse({ ...base, commercial_access: true }).success).toBe(false);
    const parsed = ResponseRecipeMaterialSchema.parse({
      ...base, commercial_access: true,
      commercial: { supplier: "S", category: null, source: "LOCAL", price: null, currency: null },
    });
    expect(parsed.commercial_access).toBe(true);
    if (parsed.commercial_access) expect(parsed.commercial.price).toBeNull();
  });

  test("parses every allocation and incomplete totals row", () => {
    const parsed = ResponseRecipeMaterialSchema.parse({ ...base, commercial_access: false });
    expect(parsed.allocations[0]?.fg_slug).toBe("fg-a");
    expect(parsed.totals.monthly[1]).toEqual({ month: 11, year: 2026, value: 0, complete: false });
  });

  test("rejects non-finite stock values", () => {
    expect(ResponseRecipeMaterialSchema.safeParse({ ...base, stock: Number.NaN, commercial_access: false }).success).toBe(false);
  });
});


test("material totals preserve converted Outlet SS and Total SS", () => {
  const row = { ...base, commercial_access: false, totals: { ...totals,
    safety_stock_outlet: { value: 3, complete: true }, total_safety_stock: { value: 5, complete: true } } };
  const parsed = ResponseRecipeMaterialSchema.parse(row);
  expect(parsed.totals.safety_stock_outlet?.value).toBe(3);
  expect(parsed.totals.total_safety_stock?.value).toBe(5);
  expect(ResponseRecipeMaterialSchema.safeParse({ ...row, totals: { ...row.totals, total_safety_stock: { value: "5", complete: true } } }).success).toBe(false);
});

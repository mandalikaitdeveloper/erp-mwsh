import { describe, expect, test } from "bun:test";
import { z } from "zod";
import {
  QueryConvertUnitSchema,
  QueryUnitConversionSchema,
  refineUnitConversionLevels,
  RequestCreateUnitConversionSchema,
  RequestUnitConversionBaseSchema,
  RequestUnitConversionLevelSchema,
  RequestUnitConversionParamSchema,
  RequestUpdateUnitConversionBaseSchema,
  RequestUpdateUnitConversionSchema,
  ResponseConvertUnitSchema,
  ResponseUnitConversionListItemSchema,
  ResponseUnitConversionSchema,
} from "./unit-conversion.schema.ts";

const level = { parent_unit_id: 1, parent_quantity: 5000, child_unit_id: 2, child_quantity: 150 };
const create = { name: "Kertas", base_unit_id: 1, levels: [level] };

const issuePaths = (result: { success: boolean; error?: { issues: { path: PropertyKey[] }[] } }) =>
  result.error?.issues.map((issue) => issue.path.join(".")) ?? [];

describe("unit conversion create (BR1, BR2)", () => {
  test("accepts a name, a base unit, and a level `5000 KG = 150 PACK`", () => {
    expect(RequestCreateUnitConversionSchema.parse({ ...create, name: "  Kertas  " })).toEqual(create);
  });
  test("accepts a conversion without levels", () => {
    expect(RequestCreateUnitConversionSchema.safeParse({ ...create, levels: [] }).success).toBe(true);
  });
  test("the name is required, trimmed, and at most 100 characters", () => {
    expect(RequestCreateUnitConversionSchema.safeParse({ ...create, name: "   " }).success).toBe(false);
    expect(RequestCreateUnitConversionSchema.safeParse({ ...create, name: "a".repeat(101) }).success).toBe(false);
    expect(RequestCreateUnitConversionSchema.safeParse({ ...create, name: "a".repeat(100) }).success).toBe(true);
  });
  test("a unit id is a positive integer", () => {
    expect(RequestCreateUnitConversionSchema.safeParse({ ...create, base_unit_id: 0 }).success).toBe(false);
    expect(RequestCreateUnitConversionSchema.safeParse({ ...create, base_unit_id: 1.5 }).success).toBe(false);
    expect(RequestCreateUnitConversionSchema.safeParse({ ...create, levels: [{ ...level, parent_unit_id: -1 }] }).success).toBe(false);
  });
});

describe("AC3, AB6, BR3: repeated unit, self link, cycle", () => {
  test("a second level that adds the same child unit gives an error on levels.1.child_unit_id", () => {
    const result = RequestCreateUnitConversionSchema.safeParse({
      ...create,
      levels: [level, { parent_unit_id: 2, parent_quantity: 1, child_unit_id: 2, child_quantity: 100 }],
    });
    expect(result.success).toBe(false);
    expect(issuePaths(result)).toContain("levels.1.child_unit_id");
  });
  test("a level that adds the base unit as a child (KG under PACK) gives an error on its child_unit_id", () => {
    const result = RequestCreateUnitConversionSchema.safeParse({
      ...create,
      levels: [level, { parent_unit_id: 2, parent_quantity: 1, child_unit_id: 1, child_quantity: 100 }],
    });
    expect(result.success).toBe(false);
    expect(issuePaths(result)).toContain("levels.1.child_unit_id");
  });
  test("a level whose child equals its parent gives an error on levels.0.child_unit_id", () => {
    const result = RequestCreateUnitConversionSchema.safeParse({ ...create, levels: [{ ...level, parent_unit_id: 2, child_unit_id: 2 }] });
    expect(result.success).toBe(false);
    expect(issuePaths(result)).toContain("levels.0.child_unit_id");
  });
  test("the same parent unit may carry two children (a tree)", () => {
    const result = RequestCreateUnitConversionSchema.safeParse({
      ...create,
      levels: [level, { parent_unit_id: 1, parent_quantity: 1, child_unit_id: 3, child_quantity: 10 }],
    });
    expect(result.success).toBe(true);
  });
});

describe("AC19, AB5, BR18: bounds of a level number", () => {
  const refused = (override: Partial<typeof level>, path: string) => {
    const result = RequestCreateUnitConversionSchema.safeParse({ ...create, levels: [{ ...level, ...override }] });
    expect(result.success).toBe(false);
    expect(issuePaths(result)).toContain(path);
  };
  test("`0 KG = 150 PACK` and `-1 PACK = 100 LEMBAR` are refused on the parent number", () => {
    refused({ parent_quantity: 0 }, "levels.0.parent_quantity");
    refused({ parent_quantity: -1 }, "levels.0.parent_quantity");
  });
  test("a zero or negative child number is refused", () => {
    refused({ child_quantity: 0 }, "levels.0.child_quantity");
    refused({ child_quantity: -0.5 }, "levels.0.child_quantity");
  });
  test("`1.000.000.001 KG = 1 PACK` is refused; 1,000,000,000 is accepted", () => {
    refused({ parent_quantity: 1_000_000_001 }, "levels.0.parent_quantity");
    refused({ child_quantity: 1_000_000_001 }, "levels.0.child_quantity");
    expect(RequestCreateUnitConversionSchema.safeParse({ ...create, levels: [{ ...level, parent_quantity: 1_000_000_000 }] }).success).toBe(true);
  });
  test("`0,0000001 KG = 1 PACK` is refused; 6 decimals are accepted", () => {
    refused({ parent_quantity: 0.0000001 }, "levels.0.parent_quantity");
    refused({ child_quantity: 1.1234567 }, "levels.0.child_quantity");
    expect(RequestCreateUnitConversionSchema.safeParse({ ...create, levels: [{ ...level, parent_quantity: 0.000001, child_quantity: 1.123456 }] }).success).toBe(true);
  });
  test("a number that is not finite or is a string is refused", () => {
    refused({ parent_quantity: Number.NaN }, "levels.0.parent_quantity");
    refused({ parent_quantity: Number.POSITIVE_INFINITY }, "levels.0.parent_quantity");
    refused({ parent_quantity: "5000" as unknown as number }, "levels.0.parent_quantity");
  });
  test("19 levels (20 units with the base unit) are accepted; 20 levels (21 units) are refused", () => {
    const rows = (count: number) => Array.from({ length: count }, (_, index) => ({
      parent_unit_id: 1, parent_quantity: 1, child_unit_id: index + 2, child_quantity: 2,
    }));
    expect(RequestCreateUnitConversionSchema.safeParse({ ...create, levels: rows(19) }).success).toBe(true);
    const result = RequestCreateUnitConversionSchema.safeParse({ ...create, levels: rows(20) });
    expect(result.success).toBe(false);
    expect(issuePaths(result)).toContain("levels");
  });
});

describe("AB7, S10: the body never carries a computed value", () => {
  test("value_in_base, units, and a factor at the top level are refused", () => {
    for (const extra of [{ value_in_base: "1" }, { units: [] }, { factor: 2 }, { id: 1 }, { version: 1 }]) {
      expect(RequestCreateUnitConversionSchema.safeParse({ ...create, ...extra }).success).toBe(false);
    }
  });
  test("a computed field inside a level is refused", () => {
    for (const extra of [{ value_in_base: "1" }, { factor: 2 }, { converted: 3 }]) {
      expect(RequestCreateUnitConversionSchema.safeParse({ ...create, levels: [{ ...level, ...extra }] }).success).toBe(false);
    }
  });
});

describe("unit conversion update (D12)", () => {
  test("the update needs a version of 1 or more", () => {
    expect(RequestUpdateUnitConversionSchema.safeParse(create).success).toBe(false);
    expect(RequestUpdateUnitConversionSchema.safeParse({ ...create, version: 0 }).success).toBe(false);
    expect(RequestUpdateUnitConversionSchema.safeParse({ ...create, version: 1.5 }).success).toBe(false);
    expect(RequestUpdateUnitConversionSchema.safeParse({ ...create, version: 3 }).success).toBe(true);
  });
  test("the update keeps the level checks and refuses a computed field", () => {
    const repeated = RequestUpdateUnitConversionSchema.safeParse({ ...create, version: 1, levels: [level, level] });
    expect(issuePaths(repeated)).toContain("levels.1.child_unit_id");
    expect(RequestUpdateUnitConversionSchema.safeParse({ ...create, version: 1, units: [] }).success).toBe(false);
  });
});

describe("FF02: the base schemas stay extendable for the web form", () => {
  const repeatedChild = [level, { parent_unit_id: 2, parent_quantity: 1, child_unit_id: 2, child_quantity: 100 }];
  const baseChild = [level, { parent_unit_id: 2, parent_quantity: 1, child_unit_id: 1, child_quantity: 100 }];
  const selfLink = [{ ...level, parent_unit_id: 2, child_unit_id: 2 }];

  test("the level schema is exported and stays strict", () => {
    expect(RequestUnitConversionLevelSchema.safeParse(level).success).toBe(true);
    expect(RequestUnitConversionLevelSchema.safeParse({ ...level, factor: 2 }).success).toBe(false);
  });
  test("the create base schema accepts `.extend()` and keeps the field rules", () => {
    const form = RequestUnitConversionBaseSchema.extend({ note: z.string().optional() });
    expect(form.parse({ ...create, note: "x" })).toEqual({ ...create, note: "x" });
    expect(form.safeParse({ ...create, name: "   " }).success).toBe(false);
    expect(form.safeParse({ ...create, extra: 1 }).success).toBe(false);
  });
  test("the update base schema accepts `.extend()` and keeps the version rule", () => {
    const form = RequestUpdateUnitConversionBaseSchema.extend({ note: z.string().optional() });
    expect(form.parse({ ...create, version: 2, note: "x" })).toEqual({ ...create, version: 2, note: "x" });
    expect(form.safeParse(create).success).toBe(false);
    expect(form.safeParse({ ...create, version: 0 }).success).toBe(false);
  });
  test("a base schema carries no level refinement", () => {
    expect(RequestUnitConversionBaseSchema.safeParse({ ...create, levels: repeatedChild }).success).toBe(true);
    expect(RequestUpdateUnitConversionBaseSchema.safeParse({ ...create, version: 1, levels: selfLink }).success).toBe(true);
  });
  test("the refined schemas still refuse a repeated child, child = parent, and child = base", () => {
    for (const levels of [repeatedChild, baseChild, selfLink]) {
      expect(RequestCreateUnitConversionSchema.safeParse({ ...create, levels }).success).toBe(false);
      expect(RequestUpdateUnitConversionSchema.safeParse({ ...create, version: 1, levels }).success).toBe(false);
    }
  });
  test("refineUnitConversionLevels gives the same issues and paths on an extended schema", () => {
    const createForm = RequestUnitConversionBaseSchema.extend({ note: z.string().optional() }).superRefine(refineUnitConversionLevels);
    const updateForm = RequestUpdateUnitConversionBaseSchema.extend({ note: z.string().optional() }).superRefine(refineUnitConversionLevels);
    for (const levels of [repeatedChild, baseChild, selfLink]) {
      const server = RequestCreateUnitConversionSchema.safeParse({ ...create, levels });
      const created = createForm.safeParse({ ...create, levels });
      const updated = updateForm.safeParse({ ...create, version: 1, levels });
      expect(issuePaths(server).length).toBeGreaterThan(0);
      expect(created.error?.issues).toEqual(server.error?.issues);
      expect(updated.error?.issues).toEqual(server.error?.issues);
    }
  });
  test("an extended schema without a level problem passes the refinement", () => {
    const form = RequestUnitConversionBaseSchema.extend({ note: z.string().optional() }).superRefine(refineUnitConversionLevels);
    expect(form.safeParse({ ...create, note: "x" }).success).toBe(true);
  });
});

describe("unit conversion list query and param (BR17)", () => {
  test("defaults take to 20 and trims the search", () => {
    expect(QueryUnitConversionSchema.parse({ search: "  kertas ", base_unit_id: "4", page: "2" })).toMatchObject({
      search: "kertas", base_unit_id: 4, page: 2, take: 20,
    });
  });
  test("refuses a search over 100 characters, take over 100, and a bad base unit", () => {
    expect(QueryUnitConversionSchema.safeParse({ search: "a".repeat(101) }).success).toBe(false);
    expect(QueryUnitConversionSchema.safeParse({ take: 101 }).success).toBe(false);
    expect(QueryUnitConversionSchema.safeParse({ base_unit_id: "0" }).success).toBe(false);
    expect(QueryUnitConversionSchema.safeParse({ base_unit_id: "1.5" }).success).toBe(false);
  });
  test("refuses a page beyond the list window", () => {
    expect(QueryUnitConversionSchema.safeParse({ page: 101, take: 100 }).success).toBe(false);
  });
  test("the param id is a positive integer", () => {
    expect(RequestUnitConversionParamSchema.parse({ id: "7" }).id).toBe(7);
    expect(RequestUnitConversionParamSchema.safeParse({ id: "0" }).success).toBe(false);
    expect(RequestUnitConversionParamSchema.safeParse({ id: "1.5" }).success).toBe(false);
  });
});

describe("convert query (BR5, BR6, BR18)", () => {
  const query = { quantity: "2.5", from_unit_id: "1", to_unit_id: "2" };
  test("parses the numbers from the URL", () => {
    expect(QueryConvertUnitSchema.parse(query)).toEqual({ quantity: 2.5, from_unit_id: 1, to_unit_id: 2 });
  });
  test("refuses a quantity of 0, below 0, above 1,000,000,000, or with 7 decimals", () => {
    for (const quantity of ["0", "-1", "1000000001", "0.0000001"]) {
      expect(QueryConvertUnitSchema.safeParse({ ...query, quantity }).success).toBe(false);
    }
    expect(QueryConvertUnitSchema.safeParse({ ...query, quantity: "1000000000" }).success).toBe(true);
    expect(QueryConvertUnitSchema.safeParse({ ...query, quantity: "0.000001" }).success).toBe(true);
  });
  test("refuses a missing or non-positive unit id", () => {
    expect(QueryConvertUnitSchema.safeParse({ ...query, from_unit_id: undefined }).success).toBe(false);
    expect(QueryConvertUnitSchema.safeParse({ ...query, to_unit_id: "0" }).success).toBe(false);
  });
});

describe("unit conversion responses", () => {
  const unit = (id: number, name: string) => ({ id, name });
  const now = new Date().toISOString();
  test("the list item carries the counts", () => {
    const parsed = ResponseUnitConversionListItemSchema.parse({
      id: 1, name: "Kertas", base_unit: unit(1, "KG"), unit_count: 3, item_count: 0, updated_at: now,
    });
    expect(parsed.updated_at).toBeInstanceOf(Date);
  });
  test("the detail carries levels, unit values as decimal strings, version, and actor", () => {
    const parsed = ResponseUnitConversionSchema.parse({
      id: 1, name: "Kertas", base_unit: unit(1, "KG"),
      levels: [{ parent_unit: unit(1, "KG"), parent_quantity: 5000, child_unit: unit(2, "PACK"), child_quantity: 150 }],
      units: [{ unit: unit(2, "PACK"), value_in_base: "33.333333" }],
      item_count: 2, version: 4, updated_by: null, updated_at: now,
    });
    expect(parsed.units[0]?.value_in_base).toBe("33.333333");
    expect(parsed.updated_by).toBeNull();
  });
  test("a value_in_base that is not a decimal string with at most 6 decimals is refused", () => {
    const base = {
      id: 1, name: "Kertas", base_unit: unit(1, "KG"), levels: [], item_count: 0, version: 1, updated_by: null, updated_at: now,
    };
    for (const value_in_base of ["1.1234567", "1e3", "abc", ".5", "1."]) {
      expect(ResponseUnitConversionSchema.safeParse({ ...base, units: [{ unit: unit(2, "PACK"), value_in_base }] }).success).toBe(false);
    }
    for (const value_in_base of ["0", "12", "33.333333", "-1.5"]) {
      expect(ResponseUnitConversionSchema.safeParse({ ...base, units: [{ unit: unit(2, "PACK"), value_in_base }] }).success).toBe(true);
    }
  });
  test("the convert response carries a decimal string value", () => {
    const parsed = ResponseConvertUnitSchema.parse({ quantity: 2.5, from_unit: unit(1, "KG"), to_unit: unit(2, "PACK"), value: "0.075" });
    expect(parsed.value).toBe("0.075");
    expect(ResponseConvertUnitSchema.safeParse({ quantity: 2.5, from_unit: unit(1, "KG"), to_unit: unit(2, "PACK"), value: 0.075 }).success).toBe(false);
  });
});

import { describe, expect, test } from "bun:test";
import {
  ParamProdevReferenceGroupSchema,
  QueryProdevAdoptableGroupSchema,
  QueryProdevComponentOptionSchema,
  QueryProdevFgOptionSchema,
  QueryProdevReferenceGroupSchema,
  QueryProdevReferenceMemberSchema,
  ResponseProdevAdoptableGroupListSchema,
  ResponseProdevComponentOptionListSchema,
  ResponseProdevFgOptionListSchema,
  ResponseProdevReferenceGroupListSchema,
  ResponseProdevReferenceMemberListSchema,
  ResponseProdevReferenceRecipeSchema,
  ParamProdevReferenceRecipeSchema,
  ResponseProdevComponentOptionSchema,
  ResponseProdevFgOptionRowSchema,
  ResponseProdevReferenceMemberSchema,
} from "./options.schema.ts";

const GROUP_ID = "0b8c3f0e-1c2d-4e5f-8a9b-0c1d2e3f4a5b";
const ADOPT_ID = "7d6c5b4a-3f2e-4d1c-9b8a-7f6e5d4c3b2a";

describe("fg-options query", () => {
  test("reference_group_id is required, with an abbreviation, and optionally adopt_group_id", () => {
    expect(QueryProdevFgOptionSchema.safeParse({ reference_group_id: GROUP_ID, abbreviation: "MGB" }).success).toBe(true);
    expect(QueryProdevFgOptionSchema.safeParse({ reference_group_id: GROUP_ID, abbreviation: "MGB", adopt_group_id: ADOPT_ID }).success).toBe(true);
    expect(QueryProdevFgOptionSchema.safeParse({}).success).toBe(false);
    expect(QueryProdevFgOptionSchema.safeParse({ abbreviation: "MGB" }).success).toBe(false);
    expect(QueryProdevFgOptionSchema.safeParse({ reference_group_id: GROUP_ID }).success).toBe(false);
  });

  test("adopt_group_id without an abbreviation is refused; the old group_name is not parsed any more", () => {
    expect(QueryProdevFgOptionSchema.safeParse({ reference_group_id: GROUP_ID, adopt_group_id: ADOPT_ID }).success).toBe(false);
    expect(QueryProdevFgOptionSchema.parse({ reference_group_id: GROUP_ID, abbreviation: "MGB", group_name: "Aurora" })).not.toHaveProperty("group_name");
  });

  test("bounds: take 1-100, string max, UUID ids, abbreviation follows the FG code rule, string numbers accepted", () => {
    const base = { reference_group_id: GROUP_ID, abbreviation: "MGB" };
    expect(QueryProdevFgOptionSchema.parse({ ...base, page: "2", take: "100" })).toMatchObject({ page: 2, take: 100 });
    for (const query of [
      { ...base, take: 101 }, { ...base, take: 0 }, { ...base, page: 0 }, { ...base, search: "x".repeat(101) },
      { ...base, abbreviation: "x".repeat(101) }, { ...base, abbreviation: "-MGB" }, { ...base, abbreviation: "" },
      { ...base, reference_group_id: "1" }, { ...base, adopt_group_id: "1" },
    ]) {
      expect(QueryProdevFgOptionSchema.safeParse(query).success).toBe(false);
    }
  });
});

describe("fg-options response", () => {
  const fg = { item_id: "00000000-0000-4000-8000-000000000011", sku: "PP100E-AURORA", name: "AURORA 100", suggested_role: "MAIN_BOTTLE" };
  const newRow = {
    kind: "NEW_FG",
    reference_item_id: "00000000-0000-4000-8000-000000000012", reference_sku: "PP100E-SERENITY", reference_name: "SERENITY 100", reference_role: "MAIN_BOTTLE",
    reference_size: 100, fg: null, suggested_sku: "PP100E-MGB", is_extra: false,
  };
  const adoptedRow = { ...newRow, kind: "ADOPTED", fg, suggested_sku: null };
  const noReferenceRow = {
    kind: "ADOPTED", reference_item_id: null, reference_sku: null, reference_name: null, reference_role: null,
    fg, suggested_sku: null, is_extra: false,
  };
  const query = { page: 1, take: 20, reference_group_id: GROUP_ID, abbreviation: "MGB" };
  const list = (items: unknown[]) => ({ items, total: items.length, page: 1, take: 20, query });
  const ok = (items: unknown[]) => ResponseProdevFgOptionListSchema.safeParse(list(items)).success;

  test("rows carry a kind: NEW_FG with a suggested SKU, or ADOPTED with the group FG item", () => {
    expect(ResponseProdevFgOptionListSchema.parse(list([newRow, adoptedRow, { ...adoptedRow, is_extra: true }])).items).toHaveLength(3);
    expect(ok([{ ...newRow, kind: "OTHER" }])).toBe(false);
  });

  test("null reference fields are valid only on an ADOPTED row (AC29)", () => {
    expect(ok([noReferenceRow])).toBe(true);
    expect(ok([{ ...noReferenceRow, kind: "NEW_FG", fg: null, suggested_sku: "X-MGB" }])).toBe(false);
    for (const field of ["reference_item_id", "reference_sku", "reference_name", "reference_role"]) {
      expect(ok([{ ...newRow, [field]: null }])).toBe(false);
    }
  });

  test("a NEW_FG row has no fg and needs a suggested_sku; an ADOPTED row has an fg and no suggested_sku", () => {
    expect(ok([{ ...newRow, fg }])).toBe(false);
    expect(ok([{ ...newRow, suggested_sku: null }])).toBe(false);
    expect(ok([{ ...adoptedRow, fg: null }])).toBe(false);
    expect(ok([{ ...adoptedRow, suggested_sku: "PP100E-MGB" }])).toBe(false);
  });

  test("the reference size is optional and may be null (an item without a size)", () => {
    expect(ok([{ ...newRow, reference_size: null }])).toBe(true);
    expect(ok([{ ...newRow, reference_size: 0 }])).toBe(false);
  });

  test("a suggested role is a forecast role or null; the suggested SKU is bounded", () => {
    expect(ok([{ ...adoptedRow, fg: { ...fg, suggested_role: null } }])).toBe(true);
    expect(ok([{ ...adoptedRow, fg: { ...fg, suggested_role: "BIG" } }])).toBe(false);
    expect(ok([{ ...newRow, suggested_sku: "x".repeat(101) }])).toBe(false);
  });
});

describe("adoptable groups", () => {
  test("query: paged, search by name, take 1-100", () => {
    expect(QueryProdevAdoptableGroupSchema.parse({ take: "10", search: "mag" })).toMatchObject({ take: 10, search: "mag" });
    expect(QueryProdevAdoptableGroupSchema.safeParse({ take: 101 }).success).toBe(false);
    expect(QueryProdevAdoptableGroupSchema.safeParse({ search: "x".repeat(101) }).success).toBe(false);
  });

  test("list response: member count and a default abbreviation that may be null", () => {
    const item = { id: GROUP_ID, name: "MAGNETISM", member_count: 3, default_abbreviation: "MAG" };
    const list = { items: [item, { ...item, default_abbreviation: null }], total: 2, page: 1, take: 20, query: {} };
    expect(ResponseProdevAdoptableGroupListSchema.parse(list).items).toHaveLength(2);
    expect(ResponseProdevAdoptableGroupListSchema.safeParse({ ...list, items: [{ ...item, member_count: -1 }] }).success).toBe(false);
    expect(ResponseProdevAdoptableGroupListSchema.safeParse({ ...list, items: [{ ...item, id: "1" }] }).success).toBe(false);
    const { default_abbreviation: _omit, ...withoutDefault } = item;
    expect(ResponseProdevAdoptableGroupListSchema.safeParse({ ...list, items: [withoutDefault] }).success).toBe(false);
  });
});

describe("reference groups", () => {
  test("query: paged, search by name, take 1-100", () => {
    expect(QueryProdevReferenceGroupSchema.parse({ take: "10", search: "ser" })).toMatchObject({ take: 10, search: "ser" });
    expect(QueryProdevReferenceGroupSchema.safeParse({ take: 101 }).success).toBe(false);
    expect(QueryProdevReferenceGroupSchema.safeParse({ search: "x".repeat(101) }).success).toBe(false);
  });

  test("list response", () => {
    const list = { items: [{ id: GROUP_ID, name: "Serenity", member_count: 4 }], total: 1, page: 1, take: 20, query: {} };
    expect(ResponseProdevReferenceGroupListSchema.parse(list).items[0]?.member_count).toBe(4);
    expect(ResponseProdevReferenceGroupListSchema.safeParse({ ...list, items: [{ id: "1", name: "S", member_count: 1 }] }).success).toBe(false);
  });

  test("member preview: param, query take ≤ 100, response with role, status, and sales", () => {
    expect(ParamProdevReferenceGroupSchema.safeParse({ id: GROUP_ID }).success).toBe(true);
    expect(ParamProdevReferenceGroupSchema.safeParse({ id: "x" }).success).toBe(false);
    expect(QueryProdevReferenceMemberSchema.parse({ take: "100" }).take).toBe(100);
    expect(QueryProdevReferenceMemberSchema.safeParse({ take: 101 }).success).toBe(false);
    const memberRow = {
      item_id: "00000000-0000-4000-8000-000000000012", sku: "PP100E-SERENITY", name: "SERENITY 100", role: "MAIN_BOTTLE", status: "ACTIVE", gender: "UNISEX",
      sales: [{ year: 2026, month: 10, qty: 120 }],
    };
    const list = { items: [memberRow], total: 1, page: 1, take: 20, query: {} };
    expect(ResponseProdevReferenceMemberListSchema.parse(list).items[0]?.sales).toHaveLength(1);
    expect(ResponseProdevReferenceMemberListSchema.safeParse({ ...list, items: [{ ...memberRow, status: "NEW_LAUNCHING" }] }).success).toBe(false);
    const { gender: _omit, ...withoutGender } = memberRow;
    expect(ResponseProdevReferenceMemberListSchema.safeParse({ ...list, items: [withoutGender] }).success).toBe(false);
    expect(ResponseProdevReferenceMemberListSchema.safeParse({ ...list, items: [{ ...memberRow, gender: "ROBOT" }] }).success).toBe(false);
    expect(ResponseProdevReferenceMemberListSchema.safeParse({ ...list, items: [{ ...memberRow, role: null }] }).success).toBe(true);
    expect(ResponseProdevReferenceMemberListSchema.safeParse({ ...list, items: [{ ...memberRow, status: "FAVOURITE" }] }).success).toBe(false);
  });
});

describe("reference recipe (S9a BR7)", () => {
  test("param needs an item id", () => {
    expect(ParamProdevReferenceRecipeSchema.safeParse({ item_id: "00000000-0000-4000-8000-000000000012" }).success).toBe(true);
    expect(ParamProdevReferenceRecipeSchema.safeParse({ item_id: "" }).success).toBe(false);
    expect(ParamProdevReferenceRecipeSchema.safeParse({ item_id: "serenity-100" }).success).toBe(false);
  });

  test("response lists the item recipe lines with units and the line count", () => {
    const line = {
      component_item_id: "00000000-0000-4000-8000-000000000900", component_sku: "RM-A", component_name: "RM A", component_unit: "KG",
      component_type: "RM", quantity: 2, unit_id: null, unit: "KG", use_size_calc: true, valid: true, invalid_reason: null,
    };
    const bom = { item_id: "00000000-0000-4000-8000-000000000012", sku: "X", name: "SERENITY 100", items: [line], item_count: 1 };
    expect(ResponseProdevReferenceRecipeSchema.parse(bom).item_count).toBe(1);
    expect(ResponseProdevReferenceRecipeSchema.safeParse({ ...bom, item_count: -1 }).success).toBe(false);
  });
});

describe("component-options (renamed from rm-options)", () => {
  test("query: paged, search by SKU or name, take ≤ 100", () => {
    expect(QueryProdevComponentOptionSchema.parse({ search: "abc", take: "100" })).toMatchObject({ search: "abc", take: 100 });
    expect(QueryProdevComponentOptionSchema.safeParse({ take: 101 }).success).toBe(false);
    expect(QueryProdevComponentOptionSchema.safeParse({ search: "x".repeat(101) }).success).toBe(false);
  });

  test("response", () => {
    const list = { items: [{ item_id: "00000000-0000-4000-8000-000000000900", sku: "RM-A", name: "RM A", unit: "KG", type: "RM" }], total: 1, page: 1, take: 20, query: {} };
    expect(ResponseProdevComponentOptionListSchema.parse(list).items).toHaveLength(1);
  });
});

describe("S9a option contract on items (BR2, BR4, ID4)", () => {
  const ITEM = "00000000-0000-4000-8000-000000000001";
  test("a NEW_FG row carries the reference item, its size, and the suggested SKU", () => {
    const row = { kind: "NEW_FG", reference_item_id: ITEM, reference_sku: "PW110E-HOL", reference_name: "HOLY", reference_role: "MAIN_BOTTLE", reference_size: 110, fg: null, suggested_sku: "PW110E-MAG", is_extra: false };
    expect(ResponseProdevFgOptionRowSchema.safeParse(row).success).toBe(true);
    expect(ResponseProdevFgOptionRowSchema.safeParse({ ...row, reference_size: undefined }).success).toBe(true);
  });
  test("a reference member is an ACTIVE FG item with an optional size", () => {
    const member = { item_id: ITEM, sku: "PW110E-HOL", name: "HOLY", role: "MAIN_BOTTLE", status: "ACTIVE", gender: "WOMEN", size: 110, sales: [] };
    expect(ResponseProdevReferenceMemberSchema.safeParse(member).success).toBe(true);
    expect(ResponseProdevReferenceMemberSchema.safeParse({ ...member, status: "FAVOURITE" }).success).toBe(false);
  });
  test("the reference recipe is addressed by item id", () => {
    expect(ParamProdevReferenceRecipeSchema.safeParse({ item_id: ITEM }).success).toBe(true);
    expect(ParamProdevReferenceRecipeSchema.safeParse({ fg_slug: "x" }).success).toBe(false);
  });
  test("a component option is the recipe component lookup row", () => {
    expect(ResponseProdevComponentOptionSchema.safeParse({ item_id: ITEM, sku: "KA-0.6MM", name: "Kertas Absorb", unit: "KG", type: "RM" }).success).toBe(true);
  });
});

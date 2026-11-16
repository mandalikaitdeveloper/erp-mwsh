import { describe, expect, test } from "bun:test";
import {
  ParamProdevReferenceBomSchema,
  ParamProdevReferenceGroupSchema,
  QueryProdevAdoptableGroupSchema,
  QueryProdevFgOptionSchema,
  QueryProdevReferenceGroupSchema,
  QueryProdevReferenceMemberSchema,
  QueryProdevRmOptionSchema,
  ResponseListProdevAdoptableGroupSchema,
  ResponseListProdevFgOptionSchema,
  ResponseListProdevReferenceGroupSchema,
  ResponseListProdevReferenceMemberSchema,
  ResponseListProdevRmOptionSchema,
  ResponseProdevReferenceBomSchema,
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
  const fg = { fg_slug: "aurora-100", fg_code: "PP100E-AURORA", fg_name: "AURORA 100", suggested_role: "MAIN_BOTTLE" };
  const newRow = {
    kind: "NEW_FG",
    reference_fg_slug: "serenity-100", reference_fg_code: "PP100E-SERENITY", reference_fg_name: "SERENITY 100", reference_role: "MAIN_BOTTLE",
    fg: null, suggested_code: "PP100E-MGB", is_extra: false,
  };
  const adoptedRow = { ...newRow, kind: "ADOPTED", fg, suggested_code: null };
  const noReferenceRow = {
    kind: "ADOPTED", reference_fg_slug: null, reference_fg_code: null, reference_fg_name: null, reference_role: null,
    fg, suggested_code: null, is_extra: false,
  };
  const query = { page: 1, take: 20, reference_group_id: GROUP_ID, abbreviation: "MGB" };
  const list = (items: unknown[]) => ({ items, total: items.length, page: 1, take: 20, query });
  const ok = (items: unknown[]) => ResponseListProdevFgOptionSchema.safeParse(list(items)).success;

  test("rows carry a kind: NEW_FG with a suggested code, or ADOPTED with the group FG", () => {
    expect(ResponseListProdevFgOptionSchema.parse(list([newRow, adoptedRow, { ...adoptedRow, is_extra: true }])).items).toHaveLength(3);
    expect(ok([{ ...newRow, kind: "OTHER" }])).toBe(false);
  });

  test("null reference fields are valid only on an ADOPTED row (AC29)", () => {
    expect(ok([noReferenceRow])).toBe(true);
    expect(ok([{ ...noReferenceRow, kind: "NEW_FG", fg: null, suggested_code: "X-MGB" }])).toBe(false);
    for (const field of ["reference_fg_slug", "reference_fg_name", "reference_role"]) {
      expect(ok([{ ...newRow, [field]: null }])).toBe(false);
    }
  });

  test("a NEW_FG row has no fg and needs a suggested_code; an ADOPTED row has an fg and no suggested_code", () => {
    expect(ok([{ ...newRow, fg }])).toBe(false);
    expect(ok([{ ...newRow, suggested_code: null }])).toBe(false);
    expect(ok([{ ...adoptedRow, fg: null }])).toBe(false);
    expect(ok([{ ...adoptedRow, suggested_code: "PP100E-MGB" }])).toBe(false);
  });

  test("a reference code may be null (an FG without a code) on a row that has a reference", () => {
    expect(ok([{ ...adoptedRow, reference_fg_code: null }])).toBe(true);
  });

  test("a suggested role is a forecast role or null; the suggested code is bounded", () => {
    expect(ok([{ ...adoptedRow, fg: { ...fg, suggested_role: null } }])).toBe(true);
    expect(ok([{ ...adoptedRow, fg: { ...fg, suggested_role: "BIG" } }])).toBe(false);
    expect(ok([{ ...newRow, suggested_code: "x".repeat(101) }])).toBe(false);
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
    expect(ResponseListProdevAdoptableGroupSchema.parse(list).items).toHaveLength(2);
    expect(ResponseListProdevAdoptableGroupSchema.safeParse({ ...list, items: [{ ...item, member_count: -1 }] }).success).toBe(false);
    expect(ResponseListProdevAdoptableGroupSchema.safeParse({ ...list, items: [{ ...item, id: "1" }] }).success).toBe(false);
    const { default_abbreviation: _omit, ...withoutDefault } = item;
    expect(ResponseListProdevAdoptableGroupSchema.safeParse({ ...list, items: [withoutDefault] }).success).toBe(false);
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
    expect(ResponseListProdevReferenceGroupSchema.parse(list).items[0]?.member_count).toBe(4);
    expect(ResponseListProdevReferenceGroupSchema.safeParse({ ...list, items: [{ id: "1", name: "S", member_count: 1 }] }).success).toBe(false);
  });

  test("member preview: param, query take ≤ 100, response with role, status, and sales", () => {
    expect(ParamProdevReferenceGroupSchema.safeParse({ id: GROUP_ID }).success).toBe(true);
    expect(ParamProdevReferenceGroupSchema.safeParse({ id: "x" }).success).toBe(false);
    expect(QueryProdevReferenceMemberSchema.parse({ take: "100" }).take).toBe(100);
    expect(QueryProdevReferenceMemberSchema.safeParse({ take: 101 }).success).toBe(false);
    const memberRow = {
      fg_slug: "serenity-100", fg_code: "PP100E-SERENITY", fg_name: "SERENITY 100", role: "MAIN_BOTTLE", status: "ACTIVE", gender: "UNISEX",
      sales: [{ year: 2026, month: 10, qty: 120 }],
    };
    const list = { items: [memberRow], total: 1, page: 1, take: 20, query: {} };
    expect(ResponseListProdevReferenceMemberSchema.parse(list).items[0]?.sales).toHaveLength(1);
    expect(ResponseListProdevReferenceMemberSchema.safeParse({ ...list, items: [{ ...memberRow, status: "NEW_LAUNCHING" }] }).success).toBe(false);
    const { gender: _omit, ...withoutGender } = memberRow;
    expect(ResponseListProdevReferenceMemberSchema.safeParse({ ...list, items: [withoutGender] }).success).toBe(false);
    expect(ResponseListProdevReferenceMemberSchema.safeParse({ ...list, items: [{ ...memberRow, gender: "ROBOT" }] }).success).toBe(false);
    // FAVOURITE is gone (IM3): the reference member status is ACTIVE only.
    expect(ResponseListProdevReferenceMemberSchema.safeParse({ ...list, items: [{ ...memberRow, role: null, status: "FAVOURITE" }] }).success).toBe(false);
    expect(ResponseListProdevReferenceMemberSchema.safeParse({ ...list, items: [{ ...memberRow, role: null, status: "ACTIVE" }] }).success).toBe(true);
  });
});

describe("reference BOM", () => {
  test("param needs an FG slug with a max", () => {
    expect(ParamProdevReferenceBomSchema.safeParse({ fg_slug: "serenity-100" }).success).toBe(true);
    expect(ParamProdevReferenceBomSchema.safeParse({ fg_slug: "" }).success).toBe(false);
    expect(ParamProdevReferenceBomSchema.safeParse({ fg_slug: "x".repeat(151) }).success).toBe(false);
  });

  test("response lists the lines with the line count", () => {
    const line = { rm_slug: "rm-a", rm_name: "RM A", rm_barcode: "123", rm_unit: "KG", quantity: 2, use_size_calc: true };
    const bom = { fg_slug: "serenity-100", fg_code: "X", fg_name: "SERENITY 100", items: [line], item_count: 1 };
    expect(ResponseProdevReferenceBomSchema.parse(bom).item_count).toBe(1);
    expect(ResponseProdevReferenceBomSchema.safeParse({ ...bom, item_count: -1 }).success).toBe(false);
  });
});

describe("rm-options", () => {
  test("query: paged, search by name or barcode, take ≤ 100", () => {
    expect(QueryProdevRmOptionSchema.parse({ search: "abc", take: "100" })).toMatchObject({ search: "abc", take: 100 });
    expect(QueryProdevRmOptionSchema.safeParse({ take: 101 }).success).toBe(false);
    expect(QueryProdevRmOptionSchema.safeParse({ search: "x".repeat(101) }).success).toBe(false);
  });

  test("response", () => {
    const list = { items: [{ slug: "rm-a", name: "RM A", barcode: null, unit: "KG" }], total: 1, page: 1, take: 20, query: {} };
    expect(ResponseListProdevRmOptionSchema.parse(list).items).toHaveLength(1);
  });
});

import { describe, expect, test } from "bun:test";
import {
  ParamProdevReferenceBomSchema,
  ParamProdevReferenceGroupSchema,
  QueryProdevFgOptionSchema,
  QueryProdevReferenceGroupSchema,
  QueryProdevReferenceMemberSchema,
  QueryProdevRmOptionSchema,
  ResponseListProdevFgOptionSchema,
  ResponseListProdevReferenceGroupSchema,
  ResponseListProdevReferenceMemberSchema,
  ResponseListProdevRmOptionSchema,
  ResponseProdevReferenceBomSchema,
} from "./options.schema.ts";

const GROUP_ID = "0b8c3f0e-1c2d-4e5f-8a9b-0c1d2e3f4a5b";

describe("fg-options query", () => {
  test("accepts no step-2 input, or both group_name and reference_group_id", () => {
    expect(QueryProdevFgOptionSchema.safeParse({}).success).toBe(true);
    expect(QueryProdevFgOptionSchema.safeParse({ group_name: "Aurora", reference_group_id: GROUP_ID }).success).toBe(true);
  });

  test("422 when only one of group_name and reference_group_id is sent (BR1)", () => {
    expect(QueryProdevFgOptionSchema.safeParse({ group_name: "Aurora" }).success).toBe(false);
    expect(QueryProdevFgOptionSchema.safeParse({ reference_group_id: GROUP_ID }).success).toBe(false);
  });

  test("bounds: take 1-100, string max, UUID group, string numbers accepted", () => {
    expect(QueryProdevFgOptionSchema.parse({ page: "2", take: "100" })).toMatchObject({ page: 2, take: 100 });
    for (const query of [{ take: 101 }, { take: 0 }, { page: 0 }, { search: "x".repeat(101) }, { group_name: "x".repeat(101), reference_group_id: GROUP_ID }, { group_name: "A", reference_group_id: "1" }]) {
      expect(QueryProdevFgOptionSchema.safeParse(query).success).toBe(false);
    }
  });
});

describe("fg-options response", () => {
  const fg = { fg_slug: "aurora-100", fg_code: "PP100E-AURORA", fg_name: "AURORA 100", suggested_role: "MAIN_BOTTLE" };
  const list = { items: [fg], total: 1, page: 1, take: 20, query: {} };

  test("returns the FG list and, only with step-2 input, the rows", () => {
    expect(ResponseListProdevFgOptionSchema.parse(list).rows).toBeUndefined();
    const row = {
      reference_fg_slug: "serenity-100", reference_fg_code: "PP100E-SERENITY", reference_fg_name: "SERENITY 100", reference_role: "MAIN_BOTTLE",
      fg, is_extra: false,
    };
    const parsed = ResponseListProdevFgOptionSchema.parse({ ...list, rows: [row, { ...row, fg: null }, { ...row, reference_role: null, is_extra: true }] });
    expect(parsed.rows).toHaveLength(3);
  });

  test("a suggested role is a forecast role or null", () => {
    expect(ResponseListProdevFgOptionSchema.safeParse({ ...list, items: [{ ...fg, suggested_role: null }] }).success).toBe(true);
    expect(ResponseListProdevFgOptionSchema.safeParse({ ...list, items: [{ ...fg, suggested_role: "BIG" }] }).success).toBe(false);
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
      fg_slug: "serenity-100", fg_code: "PP100E-SERENITY", fg_name: "SERENITY 100", role: "MAIN_BOTTLE", status: "ACTIVE",
      sales: [{ year: 2026, month: 10, qty: 120 }],
    };
    const list = { items: [memberRow], total: 1, page: 1, take: 20, query: {} };
    expect(ResponseListProdevReferenceMemberSchema.parse(list).items[0]?.sales).toHaveLength(1);
    expect(ResponseListProdevReferenceMemberSchema.safeParse({ ...list, items: [{ ...memberRow, status: "NEW_LAUNCHING" }] }).success).toBe(false);
    expect(ResponseListProdevReferenceMemberSchema.safeParse({ ...list, items: [{ ...memberRow, role: null, status: "FAVOURITE" }] }).success).toBe(true);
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

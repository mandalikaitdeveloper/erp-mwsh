import { describe, expect, test } from "bun:test";
import {
  QueryRmAnchorGroupPreviewSchema,
  QueryRmAnchorGroupSchema,
  ParamRmAnchorGroupSchema,
  RequestRmAnchorGroupSchema,
  ResponseRmAnchorGroupPreviewSchema,
  ResponseRmAnchorGroupSchema,
} from "./anchor-group.schema.ts";

const validBody = {
  name: "Kertas Absorb 0.6MM",
  anchor_rm_slug: "ka-0-6mm",
  anchor_unit_label: "lembar",
  units_per_pack: 100,
  stock_per_anchor_unit: 0.357142857,
  members: [
    { rm_slug: "ktp-pel", yield_per_anchor_unit: 240 },
    { rm_slug: "ktp-gor", yield_per_anchor_unit: 232 },
  ],
};

const messages = (body: unknown) => {
  const parsed = RequestRmAnchorGroupSchema.safeParse(body);
  return parsed.success ? [] : parsed.error.issues.map((issue) => issue.message);
};

describe("anchor group request contract", () => {
  test("accepts a valid group", () => {
    expect(RequestRmAnchorGroupSchema.safeParse(validBody).success).toBe(true);
  });

  test("trims the name and the unit label", () => {
    const parsed = RequestRmAnchorGroupSchema.parse({ ...validBody, stock_per_anchor_unit: 0.35, name: "  Absorb  ", anchor_unit_label: " lembar " });
    expect(parsed.name).toBe("Absorb");
    expect(parsed.anchor_unit_label).toBe("lembar");
  });

  test("rejects unknown fields (client-computed values)", () => {
    for (const extra of [{ need: 1 }, { sheets: 10 }, { share: 0.5 }]) {
      expect(RequestRmAnchorGroupSchema.safeParse({ ...validBody, stock_per_anchor_unit: 0.35, ...extra }).success).toBe(false);
    }
    expect(RequestRmAnchorGroupSchema.safeParse({
      ...validBody, stock_per_anchor_unit: 0.35,
      members: [{ rm_slug: "a", yield_per_anchor_unit: 1, need: 3 }],
    }).success).toBe(false);
  });

  test("rejects an empty or too long name and label", () => {
    expect(RequestRmAnchorGroupSchema.safeParse({ ...validBody, name: " " }).success).toBe(false);
    expect(RequestRmAnchorGroupSchema.safeParse({ ...validBody, name: "x".repeat(101) }).success).toBe(false);
    expect(RequestRmAnchorGroupSchema.safeParse({ ...validBody, anchor_unit_label: "" }).success).toBe(false);
    expect(RequestRmAnchorGroupSchema.safeParse({ ...validBody, anchor_unit_label: "x".repeat(51) }).success).toBe(false);
  });

  test("units_per_pack is an integer from 1 to 100000", () => {
    const base = { ...validBody, stock_per_anchor_unit: 0.35 };
    for (const units_per_pack of [1, 100, 100000]) {
      expect(RequestRmAnchorGroupSchema.safeParse({ ...base, units_per_pack }).success).toBe(true);
    }
    for (const units_per_pack of [0, -1, 100001, 1.5, "100", Number.NaN]) {
      expect(RequestRmAnchorGroupSchema.safeParse({ ...base, units_per_pack }).success).toBe(false);
    }
  });

  test("stock_per_anchor_unit is above 0, at most 1000000, with at most 9 decimals", () => {
    const base = { ...validBody };
    for (const stock_per_anchor_unit of [0.000000001, 0.357142857, 1, 1000000]) {
      expect(RequestRmAnchorGroupSchema.safeParse({ ...base, stock_per_anchor_unit }).success).toBe(true);
    }
    for (const stock_per_anchor_unit of [0, -0.1, 1000000.000000001, 0.0000000001, Infinity, Number.NaN, "1"]) {
      expect(RequestRmAnchorGroupSchema.safeParse({ ...base, stock_per_anchor_unit }).success).toBe(false);
    }
  });

  test("yield is above 0, at most 1000000, with at most 6 decimals", () => {
    const withYield = (yield_per_anchor_unit: unknown) => RequestRmAnchorGroupSchema.safeParse({
      ...validBody, stock_per_anchor_unit: 0.35, members: [{ rm_slug: "a", yield_per_anchor_unit }],
    }).success;
    for (const value of [0.000001, 232, 1000000]) expect(withYield(value)).toBe(true);
    for (const value of [0, -1, 1000000.000001, 0.0000001, null, undefined, "232", Number.NaN]) expect(withYield(value)).toBe(false);
  });

  test("accepts 1 to 200 members and rejects 0 or 201", () => {
    const base = { ...validBody, stock_per_anchor_unit: 0.35 };
    const members = (count: number) => Array.from({ length: count }, (_, index) => ({ rm_slug: `rm-${index}`, yield_per_anchor_unit: 2 }));
    expect(RequestRmAnchorGroupSchema.safeParse({ ...base, members: members(1) }).success).toBe(true);
    expect(RequestRmAnchorGroupSchema.safeParse({ ...base, members: members(200) }).success).toBe(true);
    expect(RequestRmAnchorGroupSchema.safeParse({ ...base, members: members(0) }).success).toBe(false);
    expect(RequestRmAnchorGroupSchema.safeParse({ ...base, members: members(201) }).success).toBe(false);
  });

  test("rejects a duplicate member RM", () => {
    const issues = messages({
      ...validBody, stock_per_anchor_unit: 0.35,
      members: [{ rm_slug: "a", yield_per_anchor_unit: 2 }, { rm_slug: "a", yield_per_anchor_unit: 3 }],
    });
    expect(issues).toContain("RM anggota tidak boleh duplikat");
  });

  test("rejects the anchor RM among the members", () => {
    const issues = messages({
      ...validBody, stock_per_anchor_unit: 0.35,
      members: [{ rm_slug: "ka-0-6mm", yield_per_anchor_unit: 2 }],
    });
    expect(issues).toContain("RM anchor tidak boleh menjadi anggota");
  });

  test("safety_percentage defaults to 25 when omitted", () => {
    expect(RequestRmAnchorGroupSchema.parse(validBody).safety_percentage).toBe(25);
  });

  test("safety_percentage accepts 0 to 200 and rejects values outside or non-numbers", () => {
    for (const safety_percentage of [0, 25, 12.5, 200]) {
      expect(RequestRmAnchorGroupSchema.parse({ ...validBody, safety_percentage }).safety_percentage).toBe(safety_percentage);
    }
    for (const safety_percentage of [-1, 201, Infinity, Number.NaN, "25", null]) {
      expect(RequestRmAnchorGroupSchema.safeParse({ ...validBody, safety_percentage }).success).toBe(false);
    }
  });

  test("rejects an empty RM slug and a missing anchor", () => {
    expect(RequestRmAnchorGroupSchema.safeParse({ ...validBody, anchor_rm_slug: "" }).success).toBe(false);
    const { anchor_rm_slug: _omit, ...withoutAnchor } = validBody;
    expect(RequestRmAnchorGroupSchema.safeParse(withoutAnchor).success).toBe(false);
  });
});

describe("anchor group query and param contract", () => {
  test("list query converts page and take from the URL and caps take at 100", () => {
    expect(QueryRmAnchorGroupSchema.parse({ page: "2", take: "100", search: " abs " })).toEqual({ page: 2, take: 100, search: "abs" });
    expect(QueryRmAnchorGroupSchema.safeParse({ take: "101" }).success).toBe(false);
    expect(QueryRmAnchorGroupSchema.safeParse({ page: "0" }).success).toBe(false);
    expect(QueryRmAnchorGroupSchema.safeParse({ page: "x" }).success).toBe(false);
  });

  test("param id is a positive integer", () => {
    expect(ParamRmAnchorGroupSchema.parse({ id: "12" }).id).toBe(12);
    for (const id of ["0", "-1", "1.5", "abc"]) expect(ParamRmAnchorGroupSchema.safeParse({ id }).success).toBe(false);
  });

  test("preview query needs a valid month and year", () => {
    expect(QueryRmAnchorGroupPreviewSchema.parse({ month: "10", year: "2026" })).toEqual({ month: 10, year: 2026 });
    expect(QueryRmAnchorGroupPreviewSchema.safeParse({ month: "13", year: "2026" }).success).toBe(false);
    expect(QueryRmAnchorGroupPreviewSchema.safeParse({ month: "0", year: "2026" }).success).toBe(false);
    expect(QueryRmAnchorGroupPreviewSchema.safeParse({ month: "10", year: "1999" }).success).toBe(false);
    expect(QueryRmAnchorGroupPreviewSchema.safeParse({ month: "10" }).success).toBe(false);
  });
});

const item = (overrides: Record<string, unknown> = {}) => ({
  rm_slug: "ka-0-6mm", rm_barcode: "KA-0.6MM", rm_name: "Kertas Absorb 0.6MM",
  role: "ANCHOR", yield_per_anchor_unit: null, ...overrides,
});

const group = (overrides: Record<string, unknown> = {}) => ({
  id: 1, name: "Kertas Absorb 0.6MM", anchor_unit_label: "lembar", units_per_pack: 100,
  stock_per_anchor_unit: 0.357142857, safety_percentage: 25, is_valid: true, invalid_reasons: [],
  items: [item(), item({ rm_slug: "ktp-pel", rm_barcode: "KTP-PEL", rm_name: "Kertas Tester Pel", role: "MEMBER", yield_per_anchor_unit: 240 })],
  updated_by: "admin@example.com", updated_at: "2026-10-21T05:00:00.000Z", ...overrides,
});

describe("anchor group response contract", () => {
  test("parses a group with items", () => {
    const parsed = ResponseRmAnchorGroupSchema.parse(group());
    expect(parsed.items).toHaveLength(2);
    expect(parsed.updated_at).toBeInstanceOf(Date);
  });

  test("keeps invalid reasons and allows a null barcode and updated_by", () => {
    const parsed = ResponseRmAnchorGroupSchema.parse(group({
      is_valid: false, invalid_reasons: ["RM KTP-PEL tidak punya paired FG"], updated_by: null,
      items: [item({ rm_barcode: null })],
    }));
    expect(parsed.invalid_reasons).toEqual(["RM KTP-PEL tidak punya paired FG"]);
    expect(parsed.items[0]!.rm_barcode).toBeNull();
  });

  test("parses safety_percentage and rejects a missing or non-numeric value", () => {
    expect(ResponseRmAnchorGroupSchema.parse(group({ safety_percentage: 12.5 })).safety_percentage).toBe(12.5);
    const { safety_percentage: _omit, ...withoutSafety } = group();
    expect(ResponseRmAnchorGroupSchema.safeParse(withoutSafety).success).toBe(false);
    expect(ResponseRmAnchorGroupSchema.safeParse(group({ safety_percentage: "25" })).success).toBe(false);
  });

  test("rejects an unknown role", () => {
    expect(ResponseRmAnchorGroupSchema.safeParse(group({ items: [item({ role: "OTHER" })] })).success).toBe(false);
  });
});

describe("anchor group preview response contract", () => {
  const preview = {
    group_id: 1, group_name: "Kertas Absorb 0.6MM", month: 10, year: 2026, anchor_unit_label: "lembar",
    members: [{
      rm_slug: "ktp-pel", rm_barcode: "KTP-PEL", rm_name: "Kertas Tester Pel",
      fg_net_demand: 1000, rm_uncovered_need: 1000, yield_per_anchor_unit: 240, sheets: 4.17,
    }],
    anchor: { rm_slug: "ka-0-6mm", rm_barcode: "KA-0.6MM", rm_name: "Kertas Absorb 0.6MM", sheets: 4.17, packs: 0.04, stock_unit_need: 1.49 },
  };

  test("parses a preview", () => {
    expect(ResponseRmAnchorGroupPreviewSchema.safeParse(preview).success).toBe(true);
  });

  test("rejects a non-finite number", () => {
    expect(ResponseRmAnchorGroupPreviewSchema.safeParse({ ...preview, anchor: { ...preview.anchor, sheets: Infinity } }).success).toBe(false);
  });
});

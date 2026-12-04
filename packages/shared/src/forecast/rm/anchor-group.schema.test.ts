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
  reference_packs: 140,
  reference_stock_quantity: 5000,
  minimum_order_packs: 20,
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
    const parsed = RequestRmAnchorGroupSchema.parse({ ...validBody, name: "  Absorb  ", anchor_unit_label: " lembar " });
    expect(parsed.name).toBe("Absorb");
    expect(parsed.anchor_unit_label).toBe("lembar");
  });

  test("rejects unknown fields (client-computed values)", () => {
    for (const extra of [{ need: 1 }, { sheets: 10 }, { share: 0.5 }, { stock_per_anchor_unit: 0.35 }]) {
      expect(RequestRmAnchorGroupSchema.safeParse({ ...validBody, ...extra }).success).toBe(false);
    }
    expect(RequestRmAnchorGroupSchema.safeParse({
      ...validBody,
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
    const base = { ...validBody };
    for (const units_per_pack of [1, 100, 100000]) {
      expect(RequestRmAnchorGroupSchema.safeParse({ ...base, units_per_pack }).success).toBe(true);
    }
    for (const units_per_pack of [0, -1, 100001, 1.5, "100", Number.NaN]) {
      expect(RequestRmAnchorGroupSchema.safeParse({ ...base, units_per_pack }).success).toBe(false);
    }
  });

  test("reference_packs is an integer from 1 to 100000", () => {
    for (const reference_packs of [1, 140, 100000]) {
      expect(RequestRmAnchorGroupSchema.safeParse({ ...validBody, reference_packs }).success).toBe(true);
    }
    for (const reference_packs of [0, -1, 100001, 1.5, "140", null, Number.NaN]) {
      expect(RequestRmAnchorGroupSchema.safeParse({ ...validBody, reference_packs }).success).toBe(false);
    }
    const { reference_packs: _omit, ...without } = validBody;
    expect(RequestRmAnchorGroupSchema.safeParse(without).success).toBe(false);
  });

  test("reference_stock_quantity is above 0, at most 100000000000, with at most 9 decimals", () => {
    for (const reference_stock_quantity of [0.000000001, 35.7142857, 5000, 100_000_000_000]) {
      expect(RequestRmAnchorGroupSchema.safeParse({ ...validBody, reference_stock_quantity }).success).toBe(true);
    }
    for (const reference_stock_quantity of [0, -0.1, 100_000_000_001, 0.0000000001, Infinity, Number.NaN, "5000"]) {
      expect(RequestRmAnchorGroupSchema.safeParse({ ...validBody, reference_stock_quantity }).success).toBe(false);
    }
    const { reference_stock_quantity: _omit, ...without } = validBody;
    expect(RequestRmAnchorGroupSchema.safeParse(without).success).toBe(false);
  });

  test("minimum_order_packs is an integer from 1 to 100000, null, or omitted", () => {
    for (const minimum_order_packs of [1, 20, 100000, null]) {
      expect(RequestRmAnchorGroupSchema.parse({ ...validBody, minimum_order_packs }).minimum_order_packs).toBe(minimum_order_packs);
    }
    const { minimum_order_packs: _omit, ...without } = validBody;
    expect(RequestRmAnchorGroupSchema.safeParse(without).success).toBe(true);
    for (const minimum_order_packs of [0, -1, 100001, 1.5, "20", Number.NaN]) {
      expect(RequestRmAnchorGroupSchema.safeParse({ ...validBody, minimum_order_packs }).success).toBe(false);
    }
  });

  test("yield is above 0, at most 1000000, with at most 6 decimals", () => {
    const withYield = (yield_per_anchor_unit: unknown) => RequestRmAnchorGroupSchema.safeParse({
      ...validBody, members: [{ rm_slug: "a", yield_per_anchor_unit }],
    }).success;
    for (const value of [0.000001, 232, 1000000]) expect(withYield(value)).toBe(true);
    for (const value of [0, -1, 1000000.000001, 0.0000001, null, undefined, "232", Number.NaN]) expect(withYield(value)).toBe(false);
  });

  test("accepts 1 to 200 members and rejects 0 or 201", () => {
    const base = { ...validBody };
    const members = (count: number) => Array.from({ length: count }, (_, index) => ({ rm_slug: `rm-${index}`, yield_per_anchor_unit: 2 }));
    expect(RequestRmAnchorGroupSchema.safeParse({ ...base, members: members(1) }).success).toBe(true);
    expect(RequestRmAnchorGroupSchema.safeParse({ ...base, members: members(200) }).success).toBe(true);
    expect(RequestRmAnchorGroupSchema.safeParse({ ...base, members: members(0) }).success).toBe(false);
    expect(RequestRmAnchorGroupSchema.safeParse({ ...base, members: members(201) }).success).toBe(false);
  });

  test("rejects a duplicate member RM", () => {
    const issues = messages({
      ...validBody,
      members: [{ rm_slug: "a", yield_per_anchor_unit: 2 },{ rm_slug: "a", yield_per_anchor_unit: 3 }],
    });
    expect(issues).toContain("RM anggota tidak boleh duplikat");
  });

  test("rejects the anchor RM among the members", () => {
    const issues = messages({
      ...validBody,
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
  test("list query converts page and take from the URL and caps take at 500", () => {
    expect(QueryRmAnchorGroupSchema.parse({ page: "2", take: "100", search: " abs " })).toEqual({ page: 2, take: 100, search: "abs" });
    expect(QueryRmAnchorGroupSchema.safeParse({ take: "501" }).success).toBe(false);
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
  stock_per_anchor_unit: 0.357142857, reference_packs: 140, reference_stock_quantity: 5000, minimum_order_packs: 20,
  safety_percentage: 25, is_valid: true, invalid_reasons: [],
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

  test("parses the reference fields and a null minimum order", () => {
    const parsed = ResponseRmAnchorGroupSchema.parse(group({ minimum_order_packs: null }));
    expect(parsed.reference_packs).toBe(140);
    expect(parsed.reference_stock_quantity).toBe(5000);
    expect(parsed.minimum_order_packs).toBeNull();
    expect(parsed.stock_per_anchor_unit).toBe(0.357142857);
  });

  test("rejects a response without the reference fields", () => {
    for (const key of ["reference_packs", "reference_stock_quantity", "minimum_order_packs"]) {
      const rest: Record<string, unknown> = { ...group() };
      delete rest[key];
      expect(ResponseRmAnchorGroupSchema.safeParse(rest).success).toBe(false);
    }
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

describe("decimal messages of anchor group fields (BR10, AC16)", () => {
  const messagesOf = (result: { error?: { issues: { message: string }[] } }): string[] => result.error?.issues.map((issue) => issue.message) ?? [];

  test("yield, reference stock, and safety refuse one decimal too many with the same messages", () => {
    const yieldTooLong = RequestRmAnchorGroupSchema.safeParse({ ...validBody, members: [{ rm_slug: "a", yield_per_anchor_unit: 1.0000001 }] });
    expect(messagesOf(yieldTooLong)).toContain("Yield maksimal 6 angka desimal");
    const referenceTooLong = RequestRmAnchorGroupSchema.safeParse({ ...validBody, reference_stock_quantity: 1.0000000001 });
    expect(messagesOf(referenceTooLong)).toContain("Berat maksimal 9 angka desimal");
    const safetyTooLong = RequestRmAnchorGroupSchema.safeParse({ ...validBody, safety_percentage: 12.345 });
    expect(messagesOf(safetyTooLong)).toContain("Safety maksimal 2 angka desimal");
  });

  test("the maximum decimals of each field pass", () => {
    expect(RequestRmAnchorGroupSchema.safeParse({ ...validBody, members: [{ rm_slug: "a", yield_per_anchor_unit: 0.000001 }] }).success).toBe(true);
    expect(RequestRmAnchorGroupSchema.safeParse({ ...validBody, reference_stock_quantity: 0.000000001 }).success).toBe(true);
    expect(RequestRmAnchorGroupSchema.safeParse({ ...validBody, safety_percentage: 12.34 }).success).toBe(true);
  });
});

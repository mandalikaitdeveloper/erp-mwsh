import { describe, expect, test } from "bun:test";
import {
  ParamProdevProjectionSchema,
  QueryProdevProjectionSchema,
  RequestProdevProjectionSchema,
  RequestUpdateProdevProjectionSchema,
  ResponseProdevProjectionListSchema,
  ResponseProdevBomSchema,
  ResponseProdevProjectionDeleteSchema,
  ResponseProdevProjectionSchema,
  ResponseProdevSalesSchema,
} from "./projection.schema.ts";

const GROUP_ID = "0b8c3f0e-1c2d-4e5f-8a9b-0c1d2e3f4a5b";
const REFERENCE_ID = "7d6c5b4a-3f2e-4d1c-9b8a-7f6e5d4c3b2a";

// S9a: items are named by id (ID4); a member recipe line is the item recipe line (BR7).
const gid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const bomItem = { component_item_id: gid(900), quantity: 1.5, use_size_calc: false };
const member = { item_id: gid(1), reference_item_id: gid(2), bom: [bomItem] };
const newMember = { sku: "PW110E-AUR", reference_item_id: gid(2), bom: [bomItem] };
const newGroup = { mode: "NEW", name: "Aurora", abbreviation: "AUR", gender: "UNISEX" };
const adoptGroup = { mode: "ADOPT", group_id: GROUP_ID, gender: "UNISEX" };
const create = {
  group: newGroup,
  reference_group_id: REFERENCE_ID,
  launch_month: 3,
  launch_year: 2027,
  horizon: 6,
  members: [member],
};

const members = (count: number) => Array.from({ length: count }, (_, index) => ({ ...member, item_id: gid(100 + index) }));
const ok = (body: unknown) => RequestProdevProjectionSchema.safeParse(body).success;

describe("Projection create request", () => {
  test("accepts a valid body", () => {
    expect(RequestProdevProjectionSchema.parse(create).members[0]?.bom[0]?.component_item_id).toBe(gid(900));
  });

  test("is strict: unknown fields fail, so the client cannot send role, stock, or status (S10, AB5)", () => {
    for (const extra of [{ status: "FINISHED" }, { stock: 1 }, { open_po: 1 }, { recommendation: 1 }, { created_by: "x" }]) {
      expect(ok({ ...create, ...extra })).toBe(false);
    }
    expect(ok({ ...create, members: [{ ...member, role: "VIAL" }] })).toBe(false);
  });

  test("members: 1 to 20", () => {
    expect(ok({ ...create, members: [] })).toBe(false);
    expect(ok({ ...create, members: members(20) })).toBe(true);
    expect(ok({ ...create, members: members(21) })).toBe(false);
  });

  test("BOM: 1 to 100 lines per FG item, and the item recipe line rules apply by import (S9a BR7, ID7)", () => {
    const items = (count: number) => Array.from({ length: count }, (_, index) => ({ ...bomItem, component_item_id: gid(1000 + index) }));
    expect(ok({ ...create, members: [{ ...member, bom: items(100) }] })).toBe(true);
    expect(ok({ ...create, members: [{ ...member, bom: items(101) }] })).toBe(false);
    expect(ok({ ...create, members: [{ ...member, bom: [] }] })).toBe(false);
    for (const quantity of [0, -1, 0.0000001, 1_000_000_000_000, "1"]) {
      expect(ok({ ...create, members: [{ ...member, bom: [{ ...bomItem, quantity }] }] })).toBe(false);
    }
    expect(ok({ ...create, members: [{ ...member, bom: [{ ...bomItem, component_item_id: "not-a-uuid" }] }] })).toBe(false);
    expect(ok({ ...create, members: [{ ...member, bom: [{ ...bomItem, use_size_calc: undefined }] }] })).toBe(true);
  });

  test("group NEW needs a name, an abbreviation, and a gender; ADOPT needs a group id", () => {
    expect(ok({ ...create, group: newGroup })).toBe(true);
    expect(ok({ ...create, group: adoptGroup, members: [member] })).toBe(true);
    for (const name of [undefined, "", "   "]) expect(ok({ ...create, group: { ...newGroup, name } })).toBe(false);
    for (const abbreviation of [undefined, "", "-AUR", "=AUR"]) expect(ok({ ...create, group: { ...newGroup, abbreviation } })).toBe(false);
    for (const gender of [undefined, "ROBOT"]) expect(ok({ ...create, group: { ...newGroup, gender } })).toBe(false);
    expect(ok({ ...create, group: { mode: "ADOPT" } })).toBe(false);
    for (const gender of [undefined, "ROBOT"]) expect(ok({ ...create, group: { ...adoptGroup, gender }, members: [member] })).toBe(false);
    expect(ok({ ...create, group: { ...adoptGroup, group_id: "not-a-uuid" } })).toBe(false);
    expect(ok({ ...create, group: { mode: "OTHER", name: "Aurora" } })).toBe(false);
  });

  test("the old group_name field is gone, and the group object is strict", () => {
    expect(ok({ ...create, group_name: "Aurora" })).toBe(false);
    expect(ok({ ...create, group: { ...newGroup, group_id: GROUP_ID } })).toBe(false);
    expect(ok({ ...create, group: { ...adoptGroup, name: "Aurora" } })).toBe(false);
  });

  test("member: an adopted FG item by item_id or a new FG item by sku, never both or neither", () => {
    expect(ok({ ...create, members: [member, newMember] })).toBe(true);
    expect(ok({ ...create, members: [{ ...member, sku: "PW110E-AUR" }] })).toBe(false);
    expect(ok({ ...create, members: [{ reference_item_id: gid(2), bom: [bomItem] }] })).toBe(false);
  });

  test("a new FG takes the code only: status, is_others, size, name, params are refused (S10, AB15)", () => {
    for (const extra of [{ status: "ACTIVE" }, { is_others: true }, { size: 100 }, { name: "X" }, { gender: "MALE" }, { z_value: 1.2 }, { lead_time: 3 }, { description: "x" }, { role: "VIAL" }]) {
      expect(ok({ ...create, members: [{ ...newMember, ...extra }] })).toBe(false);
    }
  });

  test("fg_created is never accepted on a member (AB19)", () => {
    expect(ok({ ...create, members: [{ ...member, fg_created: true }] })).toBe(false);
    expect(ok({ ...create, members: [{ ...newMember, fg_created: false }] })).toBe(false);
    expect(ok({ ...create, group_adopted: true })).toBe(false);
  });

  test("a new FG item SKU follows the item SKU rule and its max (S9a BR4)", () => {
    expect(ok({ ...create, members: [{ ...newMember, sku: "x".repeat(100) }] })).toBe(true);
    for (const sku of ["", "   ", "x".repeat(101), "=SUM", "+1", "@a"]) {
      expect(ok({ ...create, members: [{ ...newMember, sku }] })).toBe(false);
    }
  });

  test("two equal SKUs in one body fail on both rows (S9a BR4)", () => {
    const result = RequestProdevProjectionSchema.safeParse({
      ...create,
      members: [newMember, { ...newMember, sku: "V2E-AUR" }, { ...newMember, reference_item_id: gid(3) }],
    });
    expect(result.success).toBe(false);
    const paths = result.error?.issues.map((issue) => issue.path.join(".")) ?? [];
    expect(paths).toContain("members.0.sku");
    expect(paths).toContain("members.2.sku");
    expect(paths).not.toContain("members.1.sku");
    expect(ok({ ...create, members: [newMember, { ...newMember, sku: "V2E-AUR" }] })).toBe(true);
  });

  test("a body of 21 members fails with the 20 FG cap (AC31)", () => {
    const mixed = [...members(10), ...Array.from({ length: 11 }, (_, index) => ({ ...newMember, sku: `C${index}-AUR` }))];
    expect(ok({ ...create, members: mixed.slice(0, 20) })).toBe(true);
    expect(ok({ ...create, members: mixed })).toBe(false);
  });

  test("every string has a max", () => {
    expect(ok({ ...create, group: { ...newGroup, name: "x".repeat(100) } })).toBe(true);
    expect(ok({ ...create, group: { ...newGroup, name: "x".repeat(101) } })).toBe(false);
    expect(ok({ ...create, group: { ...newGroup, abbreviation: "x".repeat(101) } })).toBe(false);
    expect(ok({ ...create, members: [{ ...member, item_id: "not-a-uuid" }] })).toBe(false);
    expect(ok({ ...create, members: [{ ...member, reference_item_id: "not-a-uuid" }] })).toBe(false);
    expect(ok({ ...create, members: [{ ...member, item_id: "" }] })).toBe(false);
  });

  test("horizon 1-12, launch month 1-12, launch year 2000-2100, whole numbers only", () => {
    for (const [field, good, bad] of [
      ["horizon", [1, 12], [0, 13, 1.5]],
      ["launch_month", [1, 12], [0, 13, 1.5]],
      ["launch_year", [2000, 2100], [1999, 2101, 2027.5]],
    ] as const) {
      for (const value of good) expect(ok({ ...create, [field]: value })).toBe(true);
      for (const value of bad) expect(ok({ ...create, [field]: value })).toBe(false);
    }
  });

  test("does not coerce a string to a number, and the reference group id must be a UUID", () => {
    expect(ok({ ...create, horizon: "6" })).toBe(false);
    expect(ok({ ...create, reference_group_id: "not-a-uuid" })).toBe(false);
    expect(ok({ ...create, reference_group_id: undefined })).toBe(false);
  });
});

describe("Projection update request", () => {
  test("needs a version (BR22)", () => {
    expect(RequestUpdateProdevProjectionSchema.safeParse(create).success).toBe(false);
    expect(RequestUpdateProdevProjectionSchema.safeParse({ ...create, version: 0 }).success).toBe(false);
    expect(RequestUpdateProdevProjectionSchema.safeParse({ ...create, version: 1.5 }).success).toBe(false);
    expect(RequestUpdateProdevProjectionSchema.parse({ ...create, version: 2 }).version).toBe(2);
  });

  test("is strict and keeps the member and BOM caps", () => {
    expect(RequestUpdateProdevProjectionSchema.safeParse({ ...create, version: 1, extra: 1 }).success).toBe(false);
    expect(RequestUpdateProdevProjectionSchema.safeParse({ ...create, version: 1, members: members(21) }).success).toBe(false);
  });
});

describe("Projection param and list query", () => {
  test("param needs a UUID id", () => {
    expect(ParamProdevProjectionSchema.parse({ id: GROUP_ID }).id).toBe(GROUP_ID);
    expect(ParamProdevProjectionSchema.safeParse({ id: "1" }).success).toBe(false);
  });

  test("accepts the documented params and string numbers from the URL", () => {
    const parsed = QueryProdevProjectionSchema.parse({ page: "2", take: "50", search: "aur", status: "OPEN", sortBy: "launch", sortOrder: "asc" });
    expect(parsed).toEqual({ page: 2, take: 50, search: "aur", status: "OPEN", sortBy: "launch", sortOrder: "asc" });
    expect(QueryProdevProjectionSchema.parse({})).toEqual({ page: 1, take: 25, sortBy: "created_at", sortOrder: "desc" });
  });

  test("rejects take 0 and 501, page 0, an unknown status, an unknown sort, and a long search", () => {
    for (const query of [{ take: 0 }, { take: 501 }, { page: 0 }, { status: "DONE" }, { sortBy: "name" }, { sortOrder: "up" }, { search: "x".repeat(101) }]) {
      expect(QueryProdevProjectionSchema.safeParse(query).success).toBe(false);
    }
  });
});

describe("Projection responses", () => {
  const dates = { created_at: "2026-11-05T00:00:00.000Z", updated_at: new Date("2026-11-05T00:00:00.000Z") };
  const row = {
    id: GROUP_ID,
    group_id: "aaaaaaaa-1c2d-4e5f-8a9b-0c1d2e3f4a5b",
    group_name: "Aurora",
    reference_group_id: REFERENCE_ID,
    reference_group_name: "Serenity",
    launch_month: 3,
    launch_year: 2027,
    horizon: 6,
    status: "OPEN",
    group_adopted: false,
    version: 1,
    member_count: 1,
    work_order_count: 0,
    draft_work_order_count: 0,
    has_forecast: false,
    finished_at: null,
    finished_by: null,
    created_by: "a@b.c",
    updated_by: null,
    ...dates,
  };
  const memberRow = {
    item_id: gid(1), sku: "PP100E-AURORA", name: "AURORA 100", role: "MAIN_BOTTLE",
    reference_item_id: gid(2), reference_sku: "PP100E-SERENITY", reference_name: "SERENITY 100",
    fg_created: true,
  };

  test("one schema serves the list item and the detail; members only on the detail", () => {
    expect(ResponseProdevProjectionSchema.parse(row).members).toBeUndefined();
    expect(ResponseProdevProjectionSchema.parse({ ...row, members: [memberRow] }).members).toHaveLength(1);
    expect(ResponseProdevProjectionSchema.parse(row).created_at).toBeInstanceOf(Date);
  });

  test("default_abbreviation and gender: optional on a list item, present on the detail (N10)", () => {
    expect(ResponseProdevProjectionSchema.safeParse(row).success).toBe(true);
    for (const default_abbreviation of [null, "AUR"]) {
      const parsed = ResponseProdevProjectionSchema.parse({ ...row, members: [memberRow], default_abbreviation, gender: "WOMEN" });
      expect(parsed.default_abbreviation).toBe(default_abbreviation);
      expect(parsed.gender).toBe("WOMEN");
    }
    expect(ResponseProdevProjectionSchema.safeParse({ ...row, gender: "ROBOT" }).success).toBe(false);
    expect(ResponseProdevProjectionSchema.safeParse({ ...row, default_abbreviation: 5 }).success).toBe(false);
  });

  test("the detail carries group_adopted and, per member, fg_created", () => {
    expect(ResponseProdevProjectionSchema.parse({ ...row, group_adopted: true }).group_adopted).toBe(true);
    expect(ResponseProdevProjectionSchema.parse({ ...row, members: [memberRow] }).members?.[0]?.fg_created).toBe(true);
    const { group_adopted: _omit, ...withoutFlag } = row;
    expect(ResponseProdevProjectionSchema.safeParse(withoutFlag).success).toBe(false);
    const { fg_created: _omitMember, ...memberWithoutFlag } = memberRow;
    expect(ResponseProdevProjectionSchema.safeParse({ ...row, members: [memberWithoutFlag] }).success).toBe(false);
    expect(ResponseProdevProjectionSchema.safeParse({ ...row, group_adopted: "yes" }).success).toBe(false);
  });

  test("status is OPEN or FINISHED; numbers stay numbers", () => {
    expect(ResponseProdevProjectionSchema.safeParse({ ...row, status: "FINISHED", finished_at: dates.created_at, finished_by: "a@b.c" }).success).toBe(true);
    expect(ResponseProdevProjectionSchema.safeParse({ ...row, status: "DONE" }).success).toBe(false);
    expect(ResponseProdevProjectionSchema.safeParse({ ...row, horizon: "6" }).success).toBe(false);
  });

  test("list wraps items with the paging fields and the echoed query", () => {
    const list = { items: [row], total: 1, page: 1, take: 20, query: { page: 1, take: 25, sortBy: "created_at", sortOrder: "desc" } };
    expect(ResponseProdevProjectionListSchema.parse(list).items).toHaveLength(1);
    expect(ResponseProdevProjectionListSchema.safeParse({ ...list, total: -1 }).success).toBe(false);
  });

  test("delete response is a message", () => {
    expect(ResponseProdevProjectionDeleteSchema.parse({ message: "ok" }).message).toBe("ok");
  });

  test("sales response: months per member, 12 at most", () => {
    const months = (count: number) => Array.from({ length: count }, (_, index) => ({ year: 2026, month: (index % 12) + 1, qty: 10 }));
    const sales = (count: number) => ({ members: [{ item_id: gid(1), sku: "X", name: "AURORA 100", months: months(count) }] });
    expect(ResponseProdevSalesSchema.safeParse(sales(12)).success).toBe(true);
    expect(ResponseProdevSalesSchema.safeParse(sales(13)).success).toBe(false);
  });

  test("BOM response: lines per member", () => {
    const line = {
      component_item_id: gid(900), component_sku: "RM-A", component_name: "RM A", component_unit: "KG", component_type: "RM",
      quantity: 1.5, unit_id: null, unit: "KG", use_size_calc: false, valid: true, invalid_reason: null,
    };
    const bom = { members: [{ item_id: gid(1), sku: "X", name: "AURORA 100", items: [line] }] };
    expect(ResponseProdevBomSchema.parse(bom).members[0]?.items).toHaveLength(1);
    expect(ResponseProdevBomSchema.safeParse({ members: [{ ...bom.members[0], items: [{ ...line, quantity: "1" }] }] }).success).toBe(false);
  });
});

describe("S9a projection contract on items (BR3, BR4, BR7, BR19)", () => {
  const ITEM = "00000000-0000-4000-8000-000000000001";
  const REF = "00000000-0000-4000-8000-000000000002";
  const COMP = "00000000-0000-4000-8000-000000000003";
  const bom = [{ component_item_id: COMP, quantity: 1, unit_id: null, use_size_calc: true }];
  const body = (members: unknown[]) => ({
    group: { mode: "NEW", name: "MAGNETISM", abbreviation: "MAG", gender: "WOMEN" },
    reference_group_id: REF, launch_month: 1, launch_year: 2027, horizon: 3, members,
  });

  test("a new member is { sku, reference_item_id, bom } and an adopted one { item_id, reference_item_id, bom }", () => {
    const parsed = RequestProdevProjectionSchema.parse(body([
      { sku: "PW110E-MAG", reference_item_id: REF, bom },
      { item_id: ITEM, reference_item_id: REF, bom },
    ]));
    expect(parsed.members).toHaveLength(2);
  });

  test("slug fields and copied attributes are refused (AB1, ID4)", () => {
    expect(RequestProdevProjectionSchema.safeParse(body([{ code: "PW110E-MAG", reference_fg_slug: "x", bom }])).success).toBe(false);
    expect(RequestProdevProjectionSchema.safeParse(body([{ sku: "PW110E-MAG", reference_item_id: REF, bom, size: 110 }])).success).toBe(false);
  });

  test("two new members with one SKU fail at each row path (BR4)", () => {
    const result = RequestProdevProjectionSchema.safeParse(body([
      { sku: "PW110E-MAG", reference_item_id: REF, bom },
      { sku: "PW110E-MAG", reference_item_id: REF, bom },
    ]));
    expect(result.success).toBe(false);
    expect(result.error?.issues.map((issue) => issue.path.join("."))).toEqual(["members.0.sku", "members.1.sku"]);
  });

  test("a member recipe is the item recipe line with use_size_calc, at most 100 lines (BR7, ID7)", () => {
    const line = { component_item_id: COMP, quantity: 1 };
    expect(RequestProdevProjectionSchema.safeParse(body([{ sku: "A-MAG", reference_item_id: REF, bom: Array.from({ length: 100 }, () => line) }])).success).toBe(true);
    expect(RequestProdevProjectionSchema.safeParse(body([{ sku: "A-MAG", reference_item_id: REF, bom: Array.from({ length: 101 }, () => line) }])).success).toBe(false);
    expect(RequestProdevProjectionSchema.safeParse(body([{ sku: "A-MAG", reference_item_id: REF, bom: [{ rm_slug: "x", quantity: 1 }] }])).success).toBe(false);
  });

  test("a response member names the item and its reference by id, SKU, and name (BR19)", () => {
    const member = { item_id: ITEM, sku: "PW110E-MAG", name: "MAGNETISM", role: "MAIN_BOTTLE", reference_item_id: REF, reference_sku: "PW110E-HOL", reference_name: "HOLY", fg_created: true };
    expect(ResponseProdevSalesSchema.safeParse({ members: [{ item_id: ITEM, sku: "PW110E-MAG", name: "MAGNETISM", months: [] }] }).success).toBe(true);
    expect(ResponseProdevBomSchema.safeParse({ members: [{ item_id: ITEM, sku: "PW110E-MAG", name: "MAGNETISM", items: [] }] }).success).toBe(true);
    const detail = ResponseProdevProjectionSchema.shape.members.unwrap().element;
    expect(detail.safeParse(member).success).toBe(true);
    expect(detail.safeParse({ ...member, fg_slug: "x" }).success).toBe(true);
    expect(detail.parse({ ...member, fg_slug: "x" })).not.toHaveProperty("fg_slug");
  });
});

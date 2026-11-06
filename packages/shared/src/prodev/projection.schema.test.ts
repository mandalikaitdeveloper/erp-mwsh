import { describe, expect, test } from "bun:test";
import {
  ParamProdevProjectionSchema,
  QueryProdevProjectionSchema,
  RequestProdevProjectionSchema,
  RequestUpdateProdevProjectionSchema,
  ResponseListProdevProjectionSchema,
  ResponseProdevBomSchema,
  ResponseProdevProjectionDeleteSchema,
  ResponseProdevProjectionSchema,
  ResponseProdevSalesSchema,
} from "./projection.schema.ts";

const GROUP_ID = "0b8c3f0e-1c2d-4e5f-8a9b-0c1d2e3f4a5b";
const REFERENCE_ID = "7d6c5b4a-3f2e-4d1c-9b8a-7f6e5d4c3b2a";

const bomItem = { rm_slug: "rm-a", quantity: 1.5, use_size_calc: false };
const member = { fg_slug: "aurora-100", reference_fg_slug: "serenity-100", bom: [bomItem] };
const create = {
  group_name: "Aurora",
  reference_group_id: REFERENCE_ID,
  launch_month: 3,
  launch_year: 2027,
  horizon: 6,
  members: [member],
};

const members = (count: number) => Array.from({ length: count }, (_, index) => ({ ...member, fg_slug: `fg-${index}` }));
const ok = (body: unknown) => RequestProdevProjectionSchema.safeParse(body).success;

describe("Projection create request", () => {
  test("accepts a valid body", () => {
    expect(RequestProdevProjectionSchema.parse(create).members[0]?.bom[0]?.rm_slug).toBe("rm-a");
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

  test("BOM: 1 to 200 items per FG, and the rules of the Recipe item apply by import", () => {
    const items = (count: number) => Array.from({ length: count }, (_, index) => ({ ...bomItem, rm_slug: `rm-${index}` }));
    expect(ok({ ...create, members: [{ ...member, bom: items(200) }] })).toBe(true);
    expect(ok({ ...create, members: [{ ...member, bom: items(201) }] })).toBe(false);
    expect(ok({ ...create, members: [{ ...member, bom: [] }] })).toBe(false);
    for (const quantity of [0, -1, 0.0000001, 1_000_000_000_000, "1"]) {
      expect(ok({ ...create, members: [{ ...member, bom: [{ ...bomItem, quantity }] }] })).toBe(false);
    }
    expect(ok({ ...create, members: [{ ...member, bom: [{ ...bomItem, rm_slug: "x".repeat(256) }] }] })).toBe(false);
    expect(ok({ ...create, members: [{ ...member, bom: [{ ...bomItem, use_size_calc: undefined }] }] })).toBe(true);
  });

  test("every string has a max", () => {
    expect(ok({ ...create, group_name: "x".repeat(100) })).toBe(true);
    expect(ok({ ...create, group_name: "x".repeat(101) })).toBe(false);
    expect(ok({ ...create, group_name: "   " })).toBe(false);
    expect(ok({ ...create, members: [{ ...member, fg_slug: "x".repeat(151) }] })).toBe(false);
    expect(ok({ ...create, members: [{ ...member, reference_fg_slug: "x".repeat(151) }] })).toBe(false);
    expect(ok({ ...create, members: [{ ...member, fg_slug: "" }] })).toBe(false);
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
    expect(QueryProdevProjectionSchema.parse({})).toEqual({ page: 1, take: 20, sortBy: "created_at", sortOrder: "desc" });
  });

  test("rejects take 0 and 101, page 0, an unknown status, an unknown sort, and a long search", () => {
    for (const query of [{ take: 0 }, { take: 101 }, { page: 0 }, { status: "DONE" }, { sortBy: "name" }, { sortOrder: "up" }, { search: "x".repeat(101) }]) {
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
    fg_slug: "aurora-100", fg_code: "PP100E-AURORA", fg_name: "AURORA 100", role: "MAIN_BOTTLE",
    reference_fg_slug: "serenity-100", reference_fg_code: "PP100E-SERENITY", reference_fg_name: "SERENITY 100",
  };

  test("one schema serves the list item and the detail; members only on the detail", () => {
    expect(ResponseProdevProjectionSchema.parse(row).members).toBeUndefined();
    expect(ResponseProdevProjectionSchema.parse({ ...row, members: [memberRow] }).members).toHaveLength(1);
    expect(ResponseProdevProjectionSchema.parse(row).created_at).toBeInstanceOf(Date);
  });

  test("status is OPEN or FINISHED; numbers stay numbers", () => {
    expect(ResponseProdevProjectionSchema.safeParse({ ...row, status: "FINISHED", finished_at: dates.created_at, finished_by: "a@b.c" }).success).toBe(true);
    expect(ResponseProdevProjectionSchema.safeParse({ ...row, status: "DONE" }).success).toBe(false);
    expect(ResponseProdevProjectionSchema.safeParse({ ...row, horizon: "6" }).success).toBe(false);
  });

  test("list wraps items with the paging fields and the echoed query", () => {
    const list = { items: [row], total: 1, page: 1, take: 20, query: { page: 1, take: 20, sortBy: "created_at", sortOrder: "desc" } };
    expect(ResponseListProdevProjectionSchema.parse(list).items).toHaveLength(1);
    expect(ResponseListProdevProjectionSchema.safeParse({ ...list, total: -1 }).success).toBe(false);
  });

  test("delete response is a message", () => {
    expect(ResponseProdevProjectionDeleteSchema.parse({ message: "ok" }).message).toBe("ok");
  });

  test("sales response: months per member, 12 at most", () => {
    const months = (count: number) => Array.from({ length: count }, (_, index) => ({ year: 2026, month: (index % 12) + 1, qty: 10 }));
    const sales = (count: number) => ({ members: [{ fg_slug: "aurora-100", fg_code: "X", fg_name: "AURORA 100", months: months(count) }] });
    expect(ResponseProdevSalesSchema.safeParse(sales(12)).success).toBe(true);
    expect(ResponseProdevSalesSchema.safeParse(sales(13)).success).toBe(false);
  });

  test("BOM response: lines per member", () => {
    const line = { rm_slug: "rm-a", rm_name: "RM A", rm_barcode: null, rm_unit: "KG", quantity: 1.5, use_size_calc: false };
    const bom = { members: [{ fg_slug: "aurora-100", fg_code: "X", fg_name: "AURORA 100", items: [line] }] };
    expect(ResponseProdevBomSchema.parse(bom).members[0]?.items).toHaveLength(1);
    expect(ResponseProdevBomSchema.safeParse({ members: [{ ...bom.members[0], items: [{ ...line, quantity: "1" }] }] }).success).toBe(false);
  });
});

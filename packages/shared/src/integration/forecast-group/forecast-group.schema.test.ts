import { describe, expect, test } from "bun:test";
import { LIST_WINDOW_MESSAGE } from "../../lib/boundary.js";
import { FG_STATUS, FORECAST_ROLE } from "../../enums.js";
import {
  INTEGRATION_FORECAST_GROUP_MEMBERS_MAX,
  INTEGRATION_FORECAST_GROUP_PAGE_MAX_TAKE,
  QueryIntegrationForecastGroupPageSchema,
  ResponseIntegrationForecastGroupMemberSchema,
  ResponseIntegrationForecastGroupPageSchema,
  ResponseIntegrationForecastGroupSectionSchema,
  type QueryIntegrationForecastGroupPageDTO,
  type ResponseIntegrationForecastGroupMemberDTO,
  type ResponseIntegrationForecastGroupPageDTO,
  type ResponseIntegrationForecastGroupSectionDTO,
} from "./forecast-group.schema.js";

const GROUP_ID = "0b6f1c1e-6a4b-4f7e-9a51-2f0f4c8e9d10";

const member = (overrides: Record<string, unknown> = {}): Record<string, unknown> => ({
  code: "FG-001", name: "Rose EDP 100 ml", role: "MAIN_BOTTLE", status: "ACTIVE",
  ...overrides,
});

describe("ResponseIntegrationForecastGroupMemberSchema slug", () => {
  test("refuses a member with a slug key", () => {
    expect(ResponseIntegrationForecastGroupMemberSchema.safeParse(member({ slug: "rose-edp-100" })).success).toBe(false);
  });

  test("accepts a member without a slug key", () => {
    expect(ResponseIntegrationForecastGroupMemberSchema.safeParse(member()).success).toBe(true);
  });
});

const groupSection = (overrides: Record<string, unknown> = {}): Record<string, unknown> => ({
  kind: "GROUP", id: GROUP_ID, name: "Rose", member_count: 1, members: [member()],
  ...overrides,
});

const ungroupedSection = (overrides: Record<string, unknown> = {}): Record<string, unknown> => ({
  kind: "UNGROUPED", id: null, name: null, member_count: 1, members: [member({ role: null })],
  ...overrides,
});

const page = (overrides: Record<string, unknown> = {}): Record<string, unknown> => ({
  items: [groupSection(), ungroupedSection()], total: 2, page: 1, take: 25,
  ...overrides,
});

describe("QueryIntegrationForecastGroupPageSchema", () => {
  test("applies defaults for an empty query", () => {
    const parsed: QueryIntegrationForecastGroupPageDTO = QueryIntegrationForecastGroupPageSchema.parse({});
    expect(parsed).toEqual({ page: 1, take: 25 });
  });

  test("accepts string query values from the URL", () => {
    expect(QueryIntegrationForecastGroupPageSchema.parse({ page: "3", take: "50", search: "  rose " }))
      .toEqual({ page: 3, take: 50, search: "rose" });
  });

  test("accepts take 1 to 100 and rejects values outside them", () => {
    expect(INTEGRATION_FORECAST_GROUP_PAGE_MAX_TAKE).toBe(100);
    expect(QueryIntegrationForecastGroupPageSchema.parse({ take: "1" }).take).toBe(1);
    expect(QueryIntegrationForecastGroupPageSchema.parse({ take: "100" }).take).toBe(100);
    for (const take of ["0", "101", "-1", "2.5", "abc", "", "Infinity"]) {
      expect(QueryIntegrationForecastGroupPageSchema.safeParse({ take }).success).toBe(false);
    }
  });

  test("rejects page below one and non-integer page", () => {
    for (const page of ["0", "-1", "1.5", "abc", ""]) {
      expect(QueryIntegrationForecastGroupPageSchema.safeParse({ page }).success).toBe(false);
    }
  });

  test("accepts a list window up to 10000 and rejects one above it (AB3)", () => {
    expect(QueryIntegrationForecastGroupPageSchema.safeParse({ page: "10000", take: "1" }).success).toBe(true);
    for (const query of [{ page: "10001", take: "1" }, { page: "101", take: "100" }, { page: "401" }]) {
      const result = QueryIntegrationForecastGroupPageSchema.safeParse(query);
      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.error.issues[0]?.path).toEqual(["page"]);
        expect(result.error.issues[0]?.message).toBe(LIST_WINDOW_MESSAGE);
      }
    }
    // take 100: the last page inside the window is 100. The default take 25 counts too: page 400 passes.
    expect(QueryIntegrationForecastGroupPageSchema.safeParse({ page: "100", take: "100" }).success).toBe(true);
    expect(QueryIntegrationForecastGroupPageSchema.safeParse({ page: "400" }).success).toBe(true);
  });

  test("rejects an exponent, an unsafe integer, and a 400-digit page on page (AB2)", () => {
    for (const page of ["1e9", "9007199254740993", "9".repeat(400)]) {
      const result = QueryIntegrationForecastGroupPageSchema.safeParse({ page, take: "1" });
      expect(result.success).toBe(false);
      if (!result.success) expect(result.error.issues.some((issue) => issue.path[0] === "page")).toBe(true);
    }
  });

  test("omits a blank search, trims the rest, and limits it to 100 characters", () => {
    expect(QueryIntegrationForecastGroupPageSchema.parse({ search: "" }).search).toBeUndefined();
    expect(QueryIntegrationForecastGroupPageSchema.parse({ search: "   " }).search).toBeUndefined();
    expect(QueryIntegrationForecastGroupPageSchema.parse({ search: ` ${"a".repeat(100)} ` }).search).toBe("a".repeat(100));
    expect(QueryIntegrationForecastGroupPageSchema.safeParse({ search: "a".repeat(101) }).success).toBe(false);
  });

  test("rejects every extra key", () => {
    for (const extra of [{ sortBy: "name" }, { cursor: "abc" }, { trash: "true" }, { kind: "GROUP" }, { unknown: "x" }]) {
      const result = QueryIntegrationForecastGroupPageSchema.safeParse(extra);
      expect(result.success).toBe(false);
      if (!result.success) expect(result.error.issues[0]?.code).toBe("unrecognized_keys");
    }
  });
});

describe("ResponseIntegrationForecastGroupMemberSchema", () => {
  test("accepts every forecast role, a null role, and every FG status", () => {
    for (const role of [...FORECAST_ROLE, null]) {
      expect(ResponseIntegrationForecastGroupMemberSchema.safeParse(member({ role })).success).toBe(true);
    }
    for (const status of FG_STATUS) {
      const parsed: ResponseIntegrationForecastGroupMemberDTO = ResponseIntegrationForecastGroupMemberSchema.parse(member({ status }));
      expect(parsed.status).toBe(status);
    }
  });

  test("rejects an unknown role or status and a missing role", () => {
    expect(ResponseIntegrationForecastGroupMemberSchema.safeParse(member({ role: "TESTER" })).success).toBe(false);
    expect(ResponseIntegrationForecastGroupMemberSchema.safeParse(member({ status: "DELETED" })).success).toBe(false);
    const { role: _role, ...withoutRole } = member();
    expect(ResponseIntegrationForecastGroupMemberSchema.safeParse(withoutRole).success).toBe(false);
  });

  test("rejects extra keys such as id, deleted_at, issuance, and percentage (BR5, AC7)", () => {
    for (const extra of [{ id: 1 }, { deleted_at: null }, { issuance: 10 }, { percentage: 5 }, { version: 1 }]) {
      expect(ResponseIntegrationForecastGroupMemberSchema.safeParse(member(extra)).success).toBe(false);
    }
  });
});

describe("ResponseIntegrationForecastGroupSectionSchema", () => {
  test("accepts a GROUP section with id and name and an UNGROUPED section with both null", () => {
    const group: ResponseIntegrationForecastGroupSectionDTO = ResponseIntegrationForecastGroupSectionSchema.parse(groupSection());
    expect(group.kind).toBe("GROUP");
    const ungrouped = ResponseIntegrationForecastGroupSectionSchema.parse(ungroupedSection());
    expect(ungrouped).toMatchObject({ kind: "UNGROUPED", id: null, name: null });
  });

  test("rejects a GROUP section without id or name", () => {
    expect(ResponseIntegrationForecastGroupSectionSchema.safeParse(groupSection({ id: null })).success).toBe(false);
    expect(ResponseIntegrationForecastGroupSectionSchema.safeParse(groupSection({ name: null })).success).toBe(false);
  });

  test("rejects an UNGROUPED section with an id or a name", () => {
    expect(ResponseIntegrationForecastGroupSectionSchema.safeParse(ungroupedSection({ id: GROUP_ID })).success).toBe(false);
    expect(ResponseIntegrationForecastGroupSectionSchema.safeParse(ungroupedSection({ name: "Tanpa grup" })).success).toBe(false);
  });

  test("rejects a non-UUID id and an unknown kind", () => {
    expect(ResponseIntegrationForecastGroupSectionSchema.safeParse(groupSection({ id: "12" })).success).toBe(false);
    expect(ResponseIntegrationForecastGroupSectionSchema.safeParse(groupSection({ kind: "OTHER" })).success).toBe(false);
  });

  test("accepts an empty members list with a full member_count (BR14)", () => {
    expect(ResponseIntegrationForecastGroupSectionSchema.safeParse(groupSection({ members: [], member_count: 800 })).success).toBe(true);
  });

  test("rejects more members than member_count, and a negative or fractional member_count", () => {
    expect(ResponseIntegrationForecastGroupSectionSchema.safeParse(groupSection({ member_count: 0 })).success).toBe(false);
    expect(ResponseIntegrationForecastGroupSectionSchema.safeParse(groupSection({ member_count: -1, members: [] })).success).toBe(false);
    expect(ResponseIntegrationForecastGroupSectionSchema.safeParse(groupSection({ member_count: 1.5 })).success).toBe(false);
  });

  test("accepts 500 members and rejects 501", () => {
    expect(INTEGRATION_FORECAST_GROUP_MEMBERS_MAX).toBe(500);
    const members = Array.from({ length: 501 }, (_, index) => member({ code: `FG-${index}` }));
    expect(ResponseIntegrationForecastGroupSectionSchema.safeParse(groupSection({ members: members.slice(0, 500), member_count: 900 })).success).toBe(true);
    expect(ResponseIntegrationForecastGroupSectionSchema.safeParse(groupSection({ members, member_count: 900 })).success).toBe(false);
  });

  test("rejects extra keys such as version, deleted_at, issuance, warning, and actor (BR5, AC7)", () => {
    for (const extra of [
      { version: 1 }, { deleted_at: null }, { issuance_qty: 10 }, { percentage: 5 }, { warning: "x" },
      { eligible: true }, { updated_by: "a@b.c" }, { name_key: "rose" },
    ]) {
      expect(ResponseIntegrationForecastGroupSectionSchema.safeParse(groupSection(extra)).success).toBe(false);
    }
  });
});

describe("ResponseIntegrationForecastGroupPageSchema", () => {
  test("accepts a page of sections and an empty out-of-range page", () => {
    const parsed: ResponseIntegrationForecastGroupPageDTO = ResponseIntegrationForecastGroupPageSchema.parse(page());
    expect(parsed.items).toHaveLength(2);
    expect(ResponseIntegrationForecastGroupPageSchema.safeParse(page({ items: [], total: 2, page: 9 })).success).toBe(true);
  });

  test("rejects more items than take or total", () => {
    expect(ResponseIntegrationForecastGroupPageSchema.safeParse(page({ take: 1 })).success).toBe(false);
    expect(ResponseIntegrationForecastGroupPageSchema.safeParse(page({ total: 1 })).success).toBe(false);
  });

  test("rejects take above 100 and extra keys such as query or server_time", () => {
    expect(ResponseIntegrationForecastGroupPageSchema.safeParse(page({ take: 101 })).success).toBe(false);
    expect(ResponseIntegrationForecastGroupPageSchema.safeParse(page({ query: {} })).success).toBe(false);
    expect(ResponseIntegrationForecastGroupPageSchema.safeParse(page({ server_time: "2026-11-19T00:00:00.000Z" })).success).toBe(false);
  });
});

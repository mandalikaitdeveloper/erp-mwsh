import { expect, test } from "bun:test";
import { QueryIntegrationCatalogSchema, encodeIntegrationCatalogCursor, integrationCatalogPageOf, integrationCodeList, integrationOutletCode } from "./catalog.schema.js";
import { ResponseIntegrationFGSchema } from "./fg/fg.schema.js";
import { ResponseIntegrationOutletSchema } from "./outlet/outlet.schema.js";

test("take defaults to 100 and is capped at 500", () => {
  expect(QueryIntegrationCatalogSchema.parse({})).toEqual({ take: 100 });
  expect(QueryIntegrationCatalogSchema.parse({ take: "500" })).toEqual({ take: 500 });
  expect(QueryIntegrationCatalogSchema.safeParse({ take: "501" }).success).toBe(false);
});

test("full cursor round-trips without updated_since", () => {
  const cursor = encodeIntegrationCatalogCursor({ mode: "full", slug: "edp-rose-30ml" });
  expect(cursor).toMatch(/^[A-Za-z0-9_-]+$/);
  expect(QueryIntegrationCatalogSchema.parse({ cursor }).cursor).toEqual({ mode: "full", slug: "edp-rose-30ml" });
});

test("incremental cursor round-trips with updated_since", () => {
  const cursor = encodeIntegrationCatalogCursor({ mode: "incremental", updated_at: new Date("2026-10-15T01:02:03.456Z"), slug: "edp-rose-30ml" });
  const parsed = QueryIntegrationCatalogSchema.parse({ updated_since: "2026-10-01T00:00:00+07:00", cursor });
  expect(parsed.updated_since?.toISOString()).toBe("2026-09-30T17:00:00.000Z");
  expect(parsed.cursor).toEqual({ mode: "incremental", updated_at: new Date("2026-10-15T01:02:03.456Z"), slug: "edp-rose-30ml" });
});

test("codes is a unique comma list (1–100) and search is trimmed", () => {
  expect(QueryIntegrationCatalogSchema.parse({ codes: "FG-001, FG-002", search: " rose " })).toEqual({ codes: ["FG-001", "FG-002"], search: "rose", take: 100 });
  expect(QueryIntegrationCatalogSchema.safeParse({ codes: "FG-001,FG-001" }).success).toBe(false);
  expect(QueryIntegrationCatalogSchema.safeParse({ codes: " , " }).success).toBe(false);
  expect(QueryIntegrationCatalogSchema.safeParse({ codes: Array.from({ length: 101 }, (_, i) => `C${i}`).join(",") }).success).toBe(false);
});

test("cursor mode must match the sync mode; tampered cursors, page and unknown params are rejected", () => {
  const full = encodeIntegrationCatalogCursor({ mode: "full", slug: "a" });
  const inc = encodeIntegrationCatalogCursor({ mode: "incremental", updated_at: new Date(), slug: "a" });
  expect(QueryIntegrationCatalogSchema.safeParse({ updated_since: "2026-10-01T00:00:00Z", cursor: full }).success).toBe(false);
  expect(QueryIntegrationCatalogSchema.safeParse({ cursor: inc }).success).toBe(false);
  expect(QueryIntegrationCatalogSchema.safeParse({ cursor: "not-a-cursor" }).success).toBe(false);
  expect(QueryIntegrationCatalogSchema.safeParse({ page: "2" }).success).toBe(false);
  expect(QueryIntegrationCatalogSchema.safeParse({ updated_since: "kemarin" }).success).toBe(false);
  expect(QueryIntegrationCatalogSchema.safeParse({ updated_sinse: "2026-10-01T00:00:00Z" }).success).toBe(false);
});

const fg = {
  slug: "edp-rose-30ml", code: "FG-001", name: "EDP Rose", gender: "WOMEN", status: "ACTIVE", size: 30,
  category: "EDP", unit: "PCS", description: null, is_others: false,
  created_at: "2026-10-15T00:00:00.000Z", updated_at: "2026-10-15T00:00:00.000Z", deleted_at: null,
};

test("FG item is strict and excludes internal fields", () => {
  expect(ResponseIntegrationFGSchema.safeParse(fg).success).toBe(true);
  for (const extra of [{ id: "uuid" }, { updated_by: "a" }, { forecast_param: null }, { forecast_group: null }]) {
    expect(ResponseIntegrationFGSchema.safeParse({ ...fg, ...extra }).success).toBe(false);
  }
});

test("outlet item is strict and excludes supplies", () => {
  const outlet = {
    slug: "kemang", code: "OUT-01", name: "Kemang", type: "RETAIL", phone: null, address: null,
    latitude: -6.26, longitude: 106.81, created_at: "2026-10-15T00:00:00.000Z", updated_at: "2026-10-15T00:00:00.000Z", deleted_at: null,
  };
  expect(ResponseIntegrationOutletSchema.safeParse(outlet).success).toBe(true);
  expect(ResponseIntegrationOutletSchema.safeParse({ ...outlet, supplies: [] }).success).toBe(false);
});

test("page envelope is exactly { items, next_cursor, server_time }", () => {
  const page = integrationCatalogPageOf(ResponseIntegrationFGSchema);
  const server_time = "2026-10-15T00:00:00.000Z";
  expect(page.safeParse({ items: [fg], next_cursor: null, server_time }).success).toBe(true);
  expect(page.safeParse({ items: [fg], next_cursor: "abc", server_time }).success).toBe(true);
  expect(page.safeParse({ items: [fg], next_cursor: null }).success).toBe(false);
  expect(page.safeParse({ items: [fg], next_cursor: null, server_time, total: 1 }).success).toBe(false);
});

test("codes is capped by total length so it never hits the global 2000-char query limit (review I1)", () => {
  const ok = Array.from({ length: 100 }, (_, i) => `C${String(i).padStart(2, "0")}`.padEnd(18, "x")).join(","); // 100×18 + 99 = 1899
  expect(ok.length).toBeLessThanOrEqual(1900);
  expect(QueryIntegrationCatalogSchema.safeParse({ codes: ok }).success).toBe(true);
  const tooLong = Array.from({ length: 100 }, (_, i) => `C${String(i).padStart(2, "0")}`.padEnd(21, "x")).join(",");
  expect(tooLong.length).toBeGreaterThan(1900);
  const result = QueryIntegrationCatalogSchema.safeParse({ codes: tooLong });
  expect(result.success).toBe(false);
});

test("cursor accepts slugs up to the outlet column width (255) and rejects longer (review M3)", () => {
  const slug255 = "s".repeat(255);
  const cursor = encodeIntegrationCatalogCursor({ mode: "full", slug: slug255 });
  expect(QueryIntegrationCatalogSchema.parse({ cursor }).cursor).toEqual({ mode: "full", slug: slug255 });
  expect(QueryIntegrationCatalogSchema.safeParse({ cursor: encodeIntegrationCatalogCursor({ mode: "full", slug: "s".repeat(256) }) }).success).toBe(false);
});


test("integrationCodeList names its field in every message (spec A14)", () => {
  const list = integrationCodeList("fg_codes");
  expect(list.parse(" A , B ")).toEqual(["A", "B"]);
  expect(list.safeParse("A,A").error?.issues[0]?.message).toBe("fg_codes tidak boleh duplikat");
  expect(list.safeParse(" , ").error?.issues[0]?.message).toBe("fg_codes minimal 1");
  expect(list.safeParse(Array.from({ length: 101 }, (_, i) => `C${i}`).join(",")).error?.issues[0]?.message).toBe("fg_codes maksimal 100");
  expect(list.safeParse("x".repeat(1901)).error?.issues[0]?.message).toBe("fg_codes maksimal 1900 karakter total");
});

test("integrationOutletCode rejects control characters and keeps the trim", () => {
  const schema = integrationOutletCode("code");
  for (const bad of ["ITSTK\u0000X", "ITSTK\tX", "ITSTK\nX", "ITSTK\u007fX"]) {
    expect(schema.safeParse(bad).success, JSON.stringify(bad)).toBe(false);
  }
  expect(schema.safeParse("ITSTK\u0000X").error?.issues[0]?.message).toBe("code tidak boleh berisi karakter kontrol");
  expect(schema.parse("ITSTK#1")).toBe("ITSTK#1");
  expect(schema.parse(" ITSTK#1 ")).toBe("ITSTK#1");
});

test("catalog codes keeps its messages after the helper extraction", () => {
  expect(QueryIntegrationCatalogSchema.safeParse({ codes: "A,A" }).error?.issues[0]?.message).toBe("codes tidak boleh duplikat");
});

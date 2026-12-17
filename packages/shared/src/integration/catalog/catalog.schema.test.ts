import { expect, test } from "bun:test";
import {
  IntegrationCatalogFgCursorSchema, QueryIntegrationCatalogSchema, QueryIntegrationFGCatalogSchema,
  encodeIntegrationCatalogCursor, encodeIntegrationCatalogFgCursor, integrationCatalogPageOf, integrationCodeList, integrationOutletCode,
} from "./catalog.schema.js";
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

const b64url = (value: unknown): string =>
  btoa(encodeURIComponent(JSON.stringify(value))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const CURSOR_MESSAGE = "Cursor tidak valid";

test("FG cursor round-trips in full mode, keyed by SKU", () => {
  const cursor = encodeIntegrationCatalogFgCursor({ mode: "full", sku: "GOR-30" });
  expect(cursor).toMatch(/^[A-Za-z0-9_-]+$/);
  expect(JSON.parse(decodeURIComponent(atob(cursor.replace(/-/g, "+").replace(/_/g, "/"))))).toEqual({ m: "fg-full", k: "GOR-30" });
  expect(IntegrationCatalogFgCursorSchema.parse(cursor)).toEqual({ mode: "full", sku: "GOR-30" });
  expect(QueryIntegrationFGCatalogSchema.parse({ cursor }).cursor).toEqual({ mode: "full", sku: "GOR-30" });
});

test("FG cursor round-trips in incremental mode, keyed by (updated_at, SKU)", () => {
  const updated_at = new Date("2026-10-15T01:02:03.456Z");
  const cursor = encodeIntegrationCatalogFgCursor({ mode: "incremental", updated_at, sku: "GOR-30" });
  expect(JSON.parse(decodeURIComponent(atob(cursor.replace(/-/g, "+").replace(/_/g, "/"))))).toEqual({ m: "fg-inc", u: "2026-10-15T01:02:03.456Z", k: "GOR-30" });
  const parsed = QueryIntegrationFGCatalogSchema.parse({ updated_since: "2026-10-01T00:00:00Z", cursor });
  expect(parsed.cursor).toEqual({ mode: "incremental", updated_at, sku: "GOR-30" });
});

test("FG cursor accepts a SKU up to 100 characters and rejects 101 (items.sku width)", () => {
  const sku = "S".repeat(100);
  expect(IntegrationCatalogFgCursorSchema.parse(encodeIntegrationCatalogFgCursor({ mode: "full", sku }))).toEqual({ mode: "full", sku });
  expect(IntegrationCatalogFgCursorSchema.safeParse(encodeIntegrationCatalogFgCursor({ mode: "full", sku: "S".repeat(101) })).success).toBe(false);
});

test("FG cursor refuses the old full and incremental payloads and plain text with 'Cursor tidak valid' (AC5)", () => {
  const old = [
    b64url({ m: "full", s: "edp-rose-30ml" }),
    b64url({ m: "inc", u: "2026-10-15T01:02:03.456Z", s: "edp-rose-30ml" }),
    "abc",
  ];
  for (const cursor of old) {
    const direct = IntegrationCatalogFgCursorSchema.safeParse(cursor);
    expect(direct.success, cursor).toBe(false);
    expect(direct.error?.issues[0]?.message).toBe(CURSOR_MESSAGE);
    const feed = QueryIntegrationFGCatalogSchema.safeParse({ cursor });
    expect(feed.success, cursor).toBe(false);
    expect(feed.error?.issues[0]?.message).toBe(CURSOR_MESSAGE);
  }
});

test("the outlet catalog cursor does not accept an FG cursor, and the FG feed does not accept an outlet cursor", () => {
  const fgCursor = encodeIntegrationCatalogFgCursor({ mode: "full", sku: "GOR-30" });
  expect(QueryIntegrationCatalogSchema.safeParse({ cursor: fgCursor }).error?.issues[0]?.message).toBe(CURSOR_MESSAGE);
  const outletCursor = encodeIntegrationCatalogCursor({ mode: "full", slug: "kemang" });
  expect(QueryIntegrationFGCatalogSchema.safeParse({ cursor: outletCursor }).error?.issues[0]?.message).toBe(CURSOR_MESSAGE);
});

test("FG feed query keeps take, codes, search, and the mode rule of the outlet query", () => {
  expect(QueryIntegrationFGCatalogSchema.parse({})).toEqual({ take: 100 });
  expect(QueryIntegrationFGCatalogSchema.parse({ codes: "GOR-30, GOR-50", search: " rose ", take: "500" }))
    .toEqual({ codes: ["GOR-30", "GOR-50"], search: "rose", take: 500 });
  expect(QueryIntegrationFGCatalogSchema.safeParse({ take: "501" }).success).toBe(false);
  expect(QueryIntegrationFGCatalogSchema.safeParse({ codes: "A,A" }).error?.issues[0]?.message).toBe("codes tidak boleh duplikat");
  expect(QueryIntegrationFGCatalogSchema.safeParse({ updated_since: "kemarin" }).success).toBe(false);
  expect(QueryIntegrationFGCatalogSchema.safeParse({ page: "2" }).success).toBe(false);
  expect(QueryIntegrationFGCatalogSchema.safeParse({ status: "ACTIVE" }).success).toBe(false);
  const full = encodeIntegrationCatalogFgCursor({ mode: "full", sku: "A" });
  const inc = encodeIntegrationCatalogFgCursor({ mode: "incremental", updated_at: new Date(), sku: "A" });
  expect(QueryIntegrationFGCatalogSchema.safeParse({ updated_since: "2026-10-01T00:00:00Z", cursor: full }).success).toBe(false);
  expect(QueryIntegrationFGCatalogSchema.safeParse({ cursor: inc }).success).toBe(false);
});

const fg = {
  code: "FG-001", name: "EDP Rose", gender: "WOMEN", status: "ACTIVE", size: 30,
  category: "EDP", unit: "PCS", description: null, is_others: false,
  created_at: "2026-10-15T00:00:00.000Z", updated_at: "2026-10-15T00:00:00.000Z", deleted_at: null,
};

test("FG item is strict and excludes internal fields", () => {
  expect(ResponseIntegrationFGSchema.safeParse(fg).success).toBe(true);
  for (const extra of [{ slug: "edp-rose-30ml" }, { id: "uuid" }, { updated_by: "a" }, { forecast_param: null }, { forecast_group: null }]) {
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

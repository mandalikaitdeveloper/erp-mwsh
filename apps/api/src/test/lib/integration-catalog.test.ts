import { expect, test } from "bun:test";
import { QueryIntegrationCatalogSchema, QueryIntegrationFGCatalogSchema } from "@erp/shared/integration/catalog/catalog.schema";
import { catalogFilterWhere, catalogListArgs, fullWhere, incrementalWhere, nextPage } from "../../lib/integration-catalog.js";

const since = new Date("2099-01-01T00:00:00.000Z");
const rows = [1, 2, 3].map((i) => ({ updated_at: new Date(`2099-01-01T00:00:0${i}.000Z`), slug: `s${i}` }));
const skuRows = [1, 2, 3].map((i) => ({ updated_at: new Date(`2099-01-01T00:00:0${i}.000Z`), sku: `K${i}` }));

// Outlet catalog: key slug (cursor unchanged, BR3).
test("filter where maps codes and search, and is empty without them", () => {
    expect(catalogFilterWhere("slug", {})).toEqual({});
    expect(catalogFilterWhere("slug", { codes: ["A", "B"], search: "rose" })).toEqual({
        code: { in: ["A", "B"] },
        OR: [{ code: { contains: "rose", mode: "insensitive" } }, { name: { contains: "rose", mode: "insensitive" } }],
    });
});

test("full where hides deleted rows and seeks past the cursor slug", () => {
    expect(fullWhere("slug")).toEqual({ deleted_at: null });
    expect(fullWhere("slug", { mode: "full", slug: "b" })).toEqual({ deleted_at: null, slug: { gt: "b" } });
});

test("incremental where adds the (updated_at, slug) keyset", () => {
    expect(incrementalWhere("slug", since)).toEqual({ updated_at: { gt: since } });
    const cursor = { mode: "incremental" as const, updated_at: new Date("2099-01-01T00:00:05.000Z"), slug: "b" };
    expect(incrementalWhere("slug", since, cursor)).toEqual({
        updated_at: { gt: since },
        OR: [{ updated_at: { gt: cursor.updated_at } }, { updated_at: cursor.updated_at, slug: { gt: "b" } }],
    });
});

test("pages emit a mode-specific cursor only when an extra row exists", () => {
    const now = new Date("2026-10-15T00:00:00.000Z");
    const full = nextPage("slug", rows, 2, (r) => r.slug, "full", now);
    expect(full.items).toEqual(["s1", "s2"]);
    expect(full.server_time).toBe(now);
    expect(QueryIntegrationCatalogSchema.parse({ cursor: full.next_cursor }).cursor).toEqual({ mode: "full", slug: "s2" });
    const inc = nextPage("slug", rows, 2, (r) => r.slug, "incremental", now);
    expect(QueryIntegrationCatalogSchema.parse({ updated_since: since.toISOString(), cursor: inc.next_cursor }).cursor)
        .toEqual({ mode: "incremental", updated_at: rows[1]!.updated_at, slug: "s2" });
    expect(nextPage("slug", rows.slice(0, 2), 2, (r) => r.slug, "full", now).next_cursor).toBeNull();
});

test("list args choose where/order/take per mode and combine filters with AND", () => {
    const full = catalogListArgs("slug", QueryIntegrationCatalogSchema.parse({ take: "2", codes: "A" }));
    expect(full).toEqual({ mode: "full", where: { AND: [{ deleted_at: null }, { code: { in: ["A"] } }] }, orderBy: [{ slug: "asc" }], take: 3 });
    const inc = catalogListArgs("slug", QueryIntegrationCatalogSchema.parse({ updated_since: since.toISOString() }));
    expect(inc).toEqual({ mode: "incremental", where: { AND: [{ updated_at: { gt: since } }, {}] }, orderBy: [{ updated_at: "asc" }, { slug: "asc" }], take: 101 });
});

// FG catalog: key sku (S11 BR1–BR3).
test("sku filter matches the SKU for codes, and the SKU or the name for search", () => {
    expect(catalogFilterWhere("sku", {})).toEqual({});
    expect(catalogFilterWhere("sku", { codes: ["GOR-30"], search: "gor" })).toEqual({
        sku: { in: ["GOR-30"] },
        OR: [{ sku: { contains: "gor", mode: "insensitive" } }, { name: { contains: "gor", mode: "insensitive" } }],
    });
});

test("sku full where seeks past the cursor SKU and sku incremental where adds the (updated_at, sku) keyset", () => {
    expect(fullWhere("sku", { mode: "full", sku: "K2" })).toEqual({ deleted_at: null, sku: { gt: "K2" } });
    const cursor = { mode: "incremental" as const, updated_at: new Date("2099-01-01T00:00:05.000Z"), sku: "K2" };
    expect(incrementalWhere("sku", since, cursor)).toEqual({
        updated_at: { gt: since },
        OR: [{ updated_at: { gt: cursor.updated_at } }, { updated_at: cursor.updated_at, sku: { gt: "K2" } }],
    });
});

test("sku list args order by sku, or by (updated_at, sku)", () => {
    const full = catalogListArgs("sku", QueryIntegrationFGCatalogSchema.parse({ take: "2", codes: "A" }));
    expect(full).toEqual({ mode: "full", where: { AND: [{ deleted_at: null }, { sku: { in: ["A"] } }] }, orderBy: [{ sku: "asc" }], take: 3 });
    const inc = catalogListArgs("sku", QueryIntegrationFGCatalogSchema.parse({ updated_since: since.toISOString() }));
    expect(inc.orderBy).toEqual([{ updated_at: "asc" }, { sku: "asc" }]);
});

test("sku pages emit the FG cursor, which the outlet cursor schema refuses (BR3)", () => {
    const now = new Date("2026-10-15T00:00:00.000Z");
    const full = nextPage("sku", skuRows, 2, (r) => r.sku, "full", now);
    expect(full.items).toEqual(["K1", "K2"]);
    expect(QueryIntegrationFGCatalogSchema.parse({ cursor: full.next_cursor }).cursor).toEqual({ mode: "full", sku: "K2" });
    expect(QueryIntegrationCatalogSchema.safeParse({ cursor: full.next_cursor }).success).toBe(false);
    const inc = nextPage("sku", skuRows, 2, (r) => r.sku, "incremental", now);
    expect(QueryIntegrationFGCatalogSchema.parse({ updated_since: since.toISOString(), cursor: inc.next_cursor }).cursor)
        .toEqual({ mode: "incremental", updated_at: skuRows[1]!.updated_at, sku: "K2" });
    expect(nextPage("sku", skuRows.slice(0, 2), 2, (r) => r.sku, "full", now).next_cursor).toBeNull();
});

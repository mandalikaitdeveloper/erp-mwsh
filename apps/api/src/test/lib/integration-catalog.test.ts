import { expect, test } from "bun:test";
import { QueryIntegrationCatalogSchema } from "@erp/shared/integration/catalog/catalog.schema";
import { catalogFgQuery, catalogFilterWhere, catalogListArgs, escapeLike, fullWhere, incrementalWhere, nextPage } from "../../lib/integration-catalog.js";

const since = new Date("2099-01-01T00:00:00.000Z");
const rows = [1, 2, 3].map((i) => ({ updated_at: new Date(`2099-01-01T00:00:0${i}.000Z`), slug: `s${i}` }));

test("filter where maps codes and search, and is empty without them", () => {
    expect(catalogFilterWhere({})).toEqual({});
    expect(catalogFilterWhere({ codes: ["A", "B"], search: "rose" })).toEqual({
        code: { in: ["A", "B"] },
        OR: [{ code: { contains: "rose", mode: "insensitive" } }, { name: { contains: "rose", mode: "insensitive" } }],
    });
});

test("full where hides deleted rows and seeks past the cursor slug", () => {
    expect(fullWhere()).toEqual({ deleted_at: null });
    expect(fullWhere({ mode: "full", slug: "b" })).toEqual({ deleted_at: null, slug: { gt: "b" } });
});

test("incremental where adds the (updated_at, slug) keyset", () => {
    expect(incrementalWhere(since)).toEqual({ updated_at: { gt: since } });
    const cursor = { mode: "incremental" as const, updated_at: new Date("2099-01-01T00:00:05.000Z"), slug: "b" };
    expect(incrementalWhere(since, cursor)).toEqual({
        updated_at: { gt: since },
        OR: [{ updated_at: { gt: cursor.updated_at } }, { updated_at: cursor.updated_at, slug: { gt: "b" } }],
    });
});

test("pages emit a mode-specific cursor only when an extra row exists", () => {
    const now = new Date("2026-10-15T00:00:00.000Z");
    const full = nextPage(rows, 2, (r) => r.slug, "full", now);
    expect(full.items).toEqual(["s1", "s2"]);
    expect(full.server_time).toBe(now);
    expect(QueryIntegrationCatalogSchema.parse({ cursor: full.next_cursor }).cursor).toEqual({ mode: "full", slug: "s2" });
    const inc = nextPage(rows, 2, (r) => r.slug, "incremental", now);
    expect(QueryIntegrationCatalogSchema.parse({ updated_since: since.toISOString(), cursor: inc.next_cursor }).cursor)
        .toEqual({ mode: "incremental", updated_at: rows[1]!.updated_at, slug: "s2" });
    expect(nextPage(rows.slice(0, 2), 2, (r) => r.slug, "full", now).next_cursor).toBeNull();
});

test("list args choose where/order/take per mode and combine filters with AND", () => {
    const full = catalogListArgs(QueryIntegrationCatalogSchema.parse({ take: "2", codes: "A" }));
    expect(full).toEqual({ mode: "full", where: { AND: [{ deleted_at: null }, { code: { in: ["A"] } }] }, orderBy: [{ slug: "asc" }], take: 3 });
    const inc = catalogListArgs(QueryIntegrationCatalogSchema.parse({ updated_since: since.toISOString() }));
    expect(inc).toEqual({ mode: "incremental", where: { AND: [{ updated_at: { gt: since } }, {}] }, orderBy: [{ updated_at: "asc" }, { slug: "asc" }], take: 101 });
});

test("escapeLike makes LIKE wildcards literal", () => {
    expect(escapeLike("50%_off\\x")).toBe("50\\%\\_off\\\\x");
    expect(escapeLike("plain")).toBe("plain");
});

test("fg catalog query: full mode reads live FG only and pages by slug", () => {
    const full = catalogFgQuery(QueryIntegrationCatalogSchema.parse({ take: "2", codes: "A,B", search: "ro_se" }));
    expect(full.mode).toBe("full");
    expect(full.sql.sql).not.toContain("item_catalog_tombstones");
    expect(full.sql.values).toContain("%ro\\_se%");
    expect(full.sql.values).toContainEqual(["A", "B"]);
    expect(full.sql.values.at(-1)).toBe(3);
});

test("fg catalog query: incremental mode merges tombstones and keeps the keyset values", () => {
    const incremental = catalogFgQuery(QueryIntegrationCatalogSchema.parse({ updated_since: since.toISOString() }));
    expect(incremental.mode).toBe("incremental");
    expect(incremental.sql.sql).toContain("item_catalog_tombstones");
    expect(incremental.sql.values).toContainEqual(since);
    expect(incremental.sql.values.at(-1)).toBe(101);
});

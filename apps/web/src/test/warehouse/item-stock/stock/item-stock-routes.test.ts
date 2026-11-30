/** @vitest-environment jsdom */
import type { SearchSchemaInput } from "@tanstack/react-router";
import { describe, expect, it } from "vitest";
import { Route as FgRoute } from "@/app/(application)/warehouse/item-stock/fg/index";
import { Route as RmRoute } from "@/app/(application)/warehouse/item-stock/rm/index";

type ItemStockRoute = typeof FgRoute | typeof RmRoute;

const ROUTES: ReadonlyArray<readonly [string, ItemStockRoute]> = [
    ["FG", FgRoute],
    ["RM", RmRoute],
];

/** The validateSearch of a route with a raw URL search. The router passes numbers as parsed JSON. */
function validateSearchOf(route: ItemStockRoute, raw: Record<string, unknown>): Record<string, unknown> {
    const validate = route.options.validateSearch;
    if (typeof validate !== "function") throw new Error("Expected the item stock validateSearch function");
    return validate(raw as Record<string, unknown> & SearchSchemaInput) as Record<string, unknown>;
}

describe.each(ROUTES)("%s item stock route validateSearch (FD04)", (_label, route) => {
    it("keeps every valid key of the URL", () => {
        const search = validateSearchOf(route, {
            search: "GOR",
            period_month: "2026-11",
            period_month_to: "2026-12",
            location_slug: "gfg-sby",
            stock_condition: "REJECT",
            tab: "ringkasan",
            page: 2,
            take: 50,
            sortBy: "total_qty",
            sortOrder: "desc",
        });

        expect(search).toMatchObject({
            search: "GOR",
            period_month: "2026-11",
            period_month_to: "2026-12",
            location_slug: "gfg-sby",
            stock_condition: "REJECT",
            tab: "ringkasan",
            page: 2,
            take: 50,
            sortBy: "total_qty",
            sortOrder: "desc",
        });
    });

    it("falls back to the default of each invalid key and keeps its valid siblings", () => {
        const search = validateSearchOf(route, {
            search: "GOR",
            period_month: "2026-13",
            tab: "arsip",
            page: "abc",
            take: 500,
            stock_condition: "XYZ",
        });

        expect(search).toMatchObject({ search: "GOR", tab: "daftar", page: 1, take: 25 });
        expect(search.period_month).toBeUndefined();
        expect(search.stock_condition).toBeUndefined();
    });

    it("reads a number-like search text as text, so ?search=30 gives \"30\"", () => {
        expect(validateSearchOf(route, { search: 30 })).toMatchObject({ search: "30" });
    });

    it("reads a digit-only location slug as text", () => {
        expect(validateSearchOf(route, { location_slug: 123 })).toMatchObject({ location_slug: "123" });
    });

    it("drops a key that the route does not know", () => {
        const search = validateSearchOf(route, { foo: "bar", search: "GOR" });

        expect(search).not.toHaveProperty("foo");
        expect(search).toMatchObject({ search: "GOR" });
    });
});

/** @vitest-environment jsdom */
import { createStore } from "jotai";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { requirePermission } from "@/features/auth/require-permission";
import { currentUserAtom } from "@/features/auth/auth.store";
import type { AuthUser } from "@/features/auth/auth.schema";
import {
    ItemStockRouteSearchSchema,
    applyStockSearchPatch,
    countStockFilters,
    rangeLimitMessageOf,
    stockFilterResetPatch,
    stockTitleOf,
    sortPatchOf,
    toDaftarQuery,
    toRingkasanQuery,
    validateItemStockSearch,
    type ItemStockSearch,
} from "@/features/warehouse/item-stock/stock/stock-state";
import { currentPeriodMonth, periodMonthRange } from "@erp/shared/lib/period-month";
import { PERMISSIONS } from "@/shared/permissions";

function makeUser(overrides: Partial<AuthUser> = {}): AuthUser {
    return {
        id: "u1",
        email: "a@b.com",
        status: "ACTIVE",
        role: "STAFF",
        permissions: [],
        profile: { first_name: "Mika", last_name: null, photo: null },
        ...overrides,
    };
}

/** The search of the route after validateSearch with the URL of the list. */
function searchOf(raw: Record<string, unknown> = {}): ItemStockSearch {
    return ItemStockRouteSearchSchema.parse(raw);
}

describe("ItemStockRouteSearchSchema", () => {
    it("defaults the tab to Daftar, the page to 1, and the take to 25", () => {
        const search = searchOf({});
        expect(search.tab).toBe("daftar");
        expect(search.page).toBe(1);
        expect(search.take).toBe(25);
    });

    it("falls back to Daftar for an unknown tab value", () => {
        expect(searchOf({ tab: "arsip" }).tab).toBe("daftar");
    });

    it("keeps the Ringkasan range and the filters of the URL", () => {
        const search = searchOf({ tab: "ringkasan", period_month: "2026-10", period_month_to: "2026-11" });
        expect(search.tab).toBe("ringkasan");
        expect(search.period_month).toBe("2026-10");
        expect(search.period_month_to).toBe("2026-11");
    });

    it("leaves both months out of a URL that has none, so a Daftar URL stays clean (ui.md → URL state)", () => {
        const search = searchOf({});
        expect(search.period_month).toBeUndefined();
        expect(search.period_month_to).toBeUndefined();
    });

    it("drops a month after the current month and keeps the other keys (FD04)", () => {
        const search = validateItemStockSearch({ tab: "ringkasan", period_month: "2099-01", location_slug: "gfg-sby" });
        expect(search.period_month).toBeUndefined();
        expect(search.tab).toBe("ringkasan");
        expect(search.location_slug).toBe("gfg-sby");
    });

    it("drops an end month before the start and keeps the start (FD04)", () => {
        const search = validateItemStockSearch({ period_month: "2026-11", period_month_to: "2026-10", page: 2 });
        expect(search.period_month).toBe("2026-11");
        expect(search.period_month_to).toBeUndefined();
        expect(search.page).toBe(2);
    });

    it("keeps every key when only the end month is set and the start defaults (no reset to defaults)", () => {
        const search = validateItemStockSearch({ period_month_to: "2026-10", location_slug: "gfg-sby", page: 2 });
        expect(search.location_slug).toBe("gfg-sby");
        expect(search.page).toBe(2);
    });
});

describe("applyStockSearchPatch", () => {
    it("removes a key whose patch value is undefined", () => {
        const prev = searchOf({ location_slug: "gfg-sby", stock_condition: "REJECT", page: 2 });
        const next = applyStockSearchPatch(prev, { location_slug: undefined, page: 1 });
        expect(next).not.toHaveProperty("location_slug");
        expect(next.stock_condition).toBe("REJECT");
        expect(next.page).toBe(1);
    });

    it("sets the value of a key in the patch and keeps the other keys", () => {
        const next = applyStockSearchPatch(searchOf({ tab: "daftar" }), { tab: "ringkasan" });
        expect(next.tab).toBe("ringkasan");
    });
});

describe("stockFilterResetPatch", () => {
    it("clears Lokasi and Kondisi and returns the page to 1", () => {
        const prev = searchOf({ location_slug: "gfg-sby", stock_condition: "REJECT", page: 3 });
        const next = applyStockSearchPatch(prev, stockFilterResetPatch());
        expect(next).not.toHaveProperty("location_slug");
        expect(next).not.toHaveProperty("stock_condition");
        expect(next.page).toBe(1);
    });
});

describe("countStockFilters", () => {
    it("counts Lokasi and Kondisi when each has a value", () => {
        expect(countStockFilters(searchOf({ location_slug: "gfg-sby", stock_condition: "GOOD" }))).toBe(2);
    });

    it("counts nothing for the search text and the month", () => {
        expect(countStockFilters(searchOf({ search: "GOR", period_month: "2026-11" }))).toBe(0);
    });
});

describe("toDaftarQuery", () => {
    it("sends the filters and paging, and no month, tab, or Ringkasan range (BR5)", () => {
        const query = toDaftarQuery(searchOf({
            tab: "daftar",
            search: "GOR",
            period_month: "2026-11",
            location_slug: "gfg-sby",
            stock_condition: "REJECT",
            page: 2,
            take: 25,
            period_month_to: "2026-11",
        }));
        expect(query).not.toHaveProperty("period_month");
        expect(query).not.toHaveProperty("period_month_to");
        expect(query).toEqual({
            search: "GOR",
            location_slug: "gfg-sby",
            stock_condition: "REJECT",
            page: 2,
            take: 25,
            sortBy: "group",
            sortOrder: "asc",
        });
    });
});

describe("toRingkasanQuery", () => {
    it("sends the month range and the search, and sorts by SKU when the URL sorts by total", () => {
        const query = toRingkasanQuery(searchOf({
            tab: "ringkasan",
            period_month: "2026-10",
            period_month_to: "2026-11",
            sortBy: "total_qty",
            sortOrder: "desc",
        }));
        expect(query.period_month).toBe("2026-10");
        expect(query.period_month_to).toBe("2026-11");
        expect(query.sortBy).toBe("sku");
        expect(query.sortOrder).toBe("desc");
    });
});

describe("toRingkasanQuery month range (FD04)", () => {
    beforeEach(() => {
        vi.useFakeTimers();
    });
    afterEach(() => {
        vi.useRealTimers();
    });

    it("sets the end month to the start month when the end is before the start", () => {
        const search = { ...searchOf({ tab: "ringkasan", period_month: "2026-11" }), period_month_to: "2026-10" };
        expect(toRingkasanQuery(search).period_month_to).toBe("2026-11");
    });

    it("sets the end month to the start month when the range is longer than 12 months", () => {
        const search = { ...searchOf({ tab: "ringkasan", period_month: "2026-01" }), period_month_to: "2027-01" };
        expect(toRingkasanQuery(search).period_month_to).toBe("2026-01");
    });

    it("keeps a range of exactly 12 months", () => {
        const search = { ...searchOf({ tab: "ringkasan", period_month: "2026-01" }), period_month_to: "2026-12" };
        expect(toRingkasanQuery(search).period_month_to).toBe("2026-12");
    });

    it("checks the end month against the defaulted start month", () => {
        // 2026-10-31T18:00:00Z is 2026-11-01 01:00 in Jakarta, so the start defaults to 2026-11.
        vi.setSystemTime(new Date("2026-10-31T18:00:00Z"));
        const search = searchOf({ tab: "ringkasan", period_month_to: "2026-10" });
        expect(toRingkasanQuery(search)).toMatchObject({ period_month: "2026-11", period_month_to: "2026-11" });
    });
});

describe("periodMonthRange (Ringkasan columns)", () => {
    it("lists every month from the first to the last, inclusive", () => {
        expect(periodMonthRange("2026-10", "2026-12")).toEqual(["2026-10", "2026-11", "2026-12"]);
    });

    it("crosses a year end", () => {
        expect(periodMonthRange("2026-11", "2027-01")).toEqual(["2026-11", "2026-12", "2027-01"]);
    });

    it("gives no month when the start is after the end, so the query is clamped first", () => {
        expect(periodMonthRange("2026-12", "2026-11")).toEqual([]);
    });
});

describe("currentPeriodMonth", () => {
    beforeEach(() => {
        vi.useFakeTimers();
    });
    afterEach(() => {
        vi.useRealTimers();
    });

    it("gives the month of Asia/Jakarta, not the UTC month", () => {
        // 2026-10-31T18:00:00Z is 2026-11-01 01:00 in Jakarta (UTC+7).
        vi.setSystemTime(new Date("2026-10-31T18:00:00Z"));
        expect(currentPeriodMonth()).toBe("2026-11");
    });
});

describe("requirePermission on the item stock routes (FQ04)", () => {
    it("redirects a user without the FG read key", () => {
        const store = createStore();
        store.set(currentUserAtom, makeUser({ permissions: [PERMISSIONS.warehouse.itemStockRmRead] }));
        expect(() => requirePermission(store, PERMISSIONS.warehouse.itemStockFgRead)).toThrow();
    });

    it("passes a user with the FG read key", () => {
        const store = createStore();
        store.set(currentUserAtom, makeUser({ permissions: [PERMISSIONS.warehouse.itemStockFgRead] }));
        expect(() => requirePermission(store, PERMISSIONS.warehouse.itemStockFgRead)).not.toThrow();
    });
});

describe("stockTitleOf (BR20)", () => {
    // One source for the page title, the back link of the Kartu Stok, and the menu entry text.
    it("names the FG screen Stok Finish Goods", () => {
        expect(stockTitleOf("fg")).toBe("Stok Finish Goods");
    });

    it("names the RM screen Stok Raw Material", () => {
        expect(stockTitleOf("rm")).toBe("Stok Raw Material");
    });
});

describe("rangeLimitMessageOf (Ringkasan picker, DS-M02)", () => {
    it("gives the limit text for a range of 13 months", () => {
        expect(rangeLimitMessageOf("2026-01", "2027-01")).toBe("Rentang bulan maksimal 12 bulan.");
    });

    it("gives no text for a range of exactly 12 months", () => {
        expect(rangeLimitMessageOf("2026-01", "2026-12")).toBeUndefined();
    });

    it("gives no text when the end is before the start, which the screen handles as before", () => {
        expect(rangeLimitMessageOf("2026-11", "2026-10")).toBeUndefined();
    });
});

describe("default sort", () => {
  it("uses group for both lists without a URL sort and toggles SKU", () => {
    const search = validateItemStockSearch({});
    expect(toDaftarQuery(search).sortBy).toBe("group");
    expect(toRingkasanQuery(search).sortBy).toBe("group");
    const first = sortPatchOf(["sku", "name"], search, "sku");
    expect(first).toEqual({ sortBy: "sku", sortOrder: "asc", page: 1 });
    expect(sortPatchOf(["sku", "name"], { ...search, ...first }, "sku")).toEqual({ sortBy: "sku", sortOrder: "desc", page: 1 });
});
});

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { QueryItemStockCardSchema } from "@erp/shared/warehouse/item-stock/stock/stock.schema";
import {
    ItemStockCardSearchSchema,
    applyCardSearchPatch,
    toCardQuery,
    validateItemStockCardSearch,
} from "@/features/warehouse/item-stock/card/card-state";

// The default month reads the current Asia/Jakarta month, so the clock is pinned (L183).
// 2026-12-01T05:00:00Z is 2026-12-01 12:00 in Jakarta.
beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-01T05:00:00Z"));
});

afterEach(() => {
    vi.useRealTimers();
});

describe("validateItemStockCardSearch (ui.md → List state in the URL)", () => {
    it("defaults the condition to GOOD, the page to 1, and the take to 25; Warehouse and months stay unset", () => {
        const search = validateItemStockCardSearch({});
        expect(search).toMatchObject({ stock_condition: "GOOD", page: 1, take: 25 });
        expect(search.location_slug).toBeUndefined();
        expect(search.period_month).toBeUndefined();
        expect(search.period_month_to).toBeUndefined();
    });

    it("keeps the filters, the range, and the window of the URL", () => {
        const search = validateItemStockCardSearch({
            location_slug: "gfg-sby",
            stock_condition: "REJECT",
            period_month: "2026-10",
            period_month_to: "2026-12",
            page: 2,
            take: 50,
        });
        expect(search).toEqual({
            location_slug: "gfg-sby",
            stock_condition: "REJECT",
            period_month: "2026-10",
            period_month_to: "2026-12",
            page: 2,
            take: 50,
        });
    });

    it("falls back to the default for an invalid condition and keeps the other keys (FD04)", () => {
        const search = validateItemStockCardSearch({ stock_condition: "BROKEN", location_slug: "gfg-sby" });
        expect(search.stock_condition).toBe("GOOD");
        expect(search.location_slug).toBe("gfg-sby");
    });

    it("reads a digits-only Warehouse slug as text", () => {
        expect(validateItemStockCardSearch({ location_slug: 30 }).location_slug).toBe("30");
    });

    it("drops a month after the current month and keeps the other keys", () => {
        const search = validateItemStockCardSearch({ period_month: "2027-01", location_slug: "gfg-sby" });
        expect(search.period_month).toBeUndefined();
        expect(search.location_slug).toBe("gfg-sby");
    });

    it("drops an end month before the start and keeps the start and the page", () => {
        const search = validateItemStockCardSearch({ period_month: "2026-11", period_month_to: "2026-10", page: 2 });
        expect(search.period_month).toBe("2026-11");
        expect(search.period_month_to).toBeUndefined();
        expect(search.page).toBe(2);
    });

    it("drops an end month that makes the range longer than 12 months (BR17)", () => {
        const search = validateItemStockCardSearch({ period_month: "2025-11", period_month_to: "2026-12" });
        expect(search.period_month).toBe("2025-11");
        expect(search.period_month_to).toBeUndefined();
    });

    it("keeps every other key when only the start month is older than the defaulted end by over 12 months", () => {
        const search = validateItemStockCardSearch({ period_month: "2025-01", location_slug: "gfg-sby", page: 2 });
        expect(search.location_slug).toBe("gfg-sby");
        expect(search.page).toBe(2);
    });

    it("drops a page beyond the list window of ADR 0013", () => {
        const search = validateItemStockCardSearch({ page: 500, take: 25, location_slug: "gfg-sby" });
        expect(search.page).toBe(1);
        expect(search.location_slug).toBe("gfg-sby");
    });

    it("returns every known key and drops an unknown key (FD04, L324)", () => {
        const search = validateItemStockCardSearch({ tab: "ringkasan", bogus: 1 });
        expect(Object.keys(search).sort()).toEqual(
            ["location_slug", "page", "period_month", "period_month_to", "stock_condition", "take"],
        );
    });
});

describe("toCardQuery", () => {
    it("defaults both months to the current month and leaves the Warehouse out when it is unset (BR17)", () => {
        const query = toCardQuery(validateItemStockCardSearch({}));
        expect(query).toStrictEqual({ stock_condition: "GOOD", period_month: "2026-12", period_month_to: "2026-12", page: 1, take: 25 });
        expect(query).not.toHaveProperty("location_slug");
    });

    it("sends the Warehouse, the condition, the range, and the window of the URL", () => {
        const query = toCardQuery(validateItemStockCardSearch({
            location_slug: "gfg-sby",
            stock_condition: "HOLD",
            period_month: "2026-10",
            period_month_to: "2026-11",
            page: 3,
            take: 10,
        }));
        expect(query).toStrictEqual({
            location_slug: "gfg-sby",
            stock_condition: "HOLD",
            period_month: "2026-10",
            period_month_to: "2026-11",
            page: 3,
            take: 10,
        });
    });

    it("sets the end month to the start month when the end is missing", () => {
        expect(toCardQuery(validateItemStockCardSearch({ period_month: "2026-10" }))).toMatchObject({
            period_month: "2026-10",
            period_month_to: "2026-10",
        });
    });

    it("sets the end month to the start month when the end is before the start or the range is over 12 months", () => {
        const before = { ...validateItemStockCardSearch({ period_month: "2026-11" }), period_month_to: "2026-10" };
        expect(toCardQuery(before).period_month_to).toBe("2026-11");
        const over = { ...validateItemStockCardSearch({ period_month: "2025-01" }), period_month_to: "2026-12" };
        expect(toCardQuery(over).period_month_to).toBe("2025-01");
    });

    it("keeps a range of exactly 12 months", () => {
        const search = { ...validateItemStockCardSearch({ period_month: "2026-01" }), period_month_to: "2026-12" };
        expect(toCardQuery(search).period_month_to).toBe("2026-12");
    });

    it("gives a query that the shared Kartu Stok query schema accepts unchanged", () => {
        const query = toCardQuery(validateItemStockCardSearch({ location_slug: "gfg-sby", period_month: "2026-10" }));
        expect(QueryItemStockCardSchema.parse(query)).toEqual(query);
    });
});

describe("applyCardSearchPatch", () => {
    const prev = ItemStockCardSearchSchema.parse({ location_slug: "gfg-sby", stock_condition: "GOOD", page: 3 });

    it("returns the page to 1 when a filter changes", () => {
        const next = applyCardSearchPatch(prev, { stock_condition: "REJECT" });
        expect(next).toMatchObject({ stock_condition: "REJECT", page: 1, location_slug: "gfg-sby" });
    });

    it("keeps the page that the patch names", () => {
        expect(applyCardSearchPatch(prev, { page: 4 }).page).toBe(4);
    });

    it("removes a key whose patch value is undefined", () => {
        const next = applyCardSearchPatch(prev, { location_slug: undefined });
        expect(next).not.toHaveProperty("location_slug");
        expect(next.page).toBe(1);
    });

    it("sets the range and returns the page to 1", () => {
        const next = applyCardSearchPatch(prev, { period_month: "2026-10", period_month_to: "2026-12" });
        expect(next).toMatchObject({ period_month: "2026-10", period_month_to: "2026-12", page: 1 });
    });
});

import { describe, expect, it } from "vitest";
import { parseSalesAnalyticsSearch } from "@/features/forecast/sales-analytics/sales-analytics-search.schema";
import { toListQuery, toSelectionQuery } from "@/features/forecast/sales-analytics/sales-analytics-state";

const DEFAULTS = { tab: "all", sort_by: "total_quantity", sort_order: "desc", page: 1, take: 25 };

describe("parseSalesAnalyticsSearch", () => {
    it("fills the defaults when the URL has no params (ui.md → List state)", () => {
        expect(parseSalesAnalyticsSearch({})).toEqual(DEFAULTS);
    });

    it("keeps the tab, the search, the period, and the paging from the URL", () => {
        const parsed = parseSalesAnalyticsSearch({
            tab: "hampers",
            search: "aurora",
            start_year: 2026,
            start_month: 1,
            end_year: 2026,
            end_month: 3,
            sort_by: "name",
            sort_order: "asc",
            page: 2,
            take: 50,
        });

        expect(parsed).toEqual({
            tab: "hampers",
            search: "aurora",
            start_year: 2026,
            start_month: 1,
            end_year: 2026,
            end_month: 3,
            sort_by: "name",
            sort_order: "asc",
            page: 2,
            take: 50,
        });
    });

    it("accepts numbers written as strings", () => {
        expect(parseSalesAnalyticsSearch({ page: "3", take: "10" })).toMatchObject({ page: 3, take: 10 });
    });

    it("keeps channel_codes as the comma string of the URL, without spaces", () => {
        expect(parseSalesAnalyticsSearch({ channel_codes: "SHOPEE, TOKPED" })).toMatchObject({ channel_codes: "SHOPEE,TOKPED" });
    });

    it("does not throw for a partial period (BR33)", () => {
        expect(() => parseSalesAnalyticsSearch({ start_year: 2026, start_month: 1 })).not.toThrow();
    });

    it("does not throw for an end before the start or a range over 24 months (BR33)", () => {
        expect(() => parseSalesAnalyticsSearch({ start_year: 2026, start_month: 3, end_year: 2026, end_month: 1 })).not.toThrow();
        expect(() => parseSalesAnalyticsSearch({ start_year: 2024, start_month: 1, end_year: 2026, end_month: 1 })).not.toThrow();
    });

    it("falls back to the defaults for an unknown tab, a bad sort key, and a page size over 100, and drops an unknown param (BR33)", () => {
        const valid = parseSalesAnalyticsSearch({});
        expect(parseSalesAnalyticsSearch({ tab: "semua" })).toEqual(valid);
        expect(parseSalesAnalyticsSearch({ sort_by: "price" })).toEqual(valid);
        expect(parseSalesAnalyticsSearch({ take: 101 })).toEqual(valid);
        expect(parseSalesAnalyticsSearch({ foo: "bar" })).toEqual(valid);
    });
});

describe("sales analytics URL state mappers", () => {
    const search = parseSalesAnalyticsSearch({
        tab: "hampers",
        search: "aurora",
        start_year: 2026,
        start_month: 1,
        end_year: 2026,
        end_month: 3,
        channel_codes: "SHOPEE",
        sort_by: "name",
        sort_order: "asc",
        page: 2,
        take: 50,
    });

    it("maps the search to the list query with every field", () => {
        expect(toListQuery(search)).toEqual(search);
    });

    it("keeps only the filter fields for the report selection (sort and paging stay out)", () => {
        expect(toSelectionQuery(search)).toEqual({
            tab: "hampers",
            search: "aurora",
            start_year: 2026,
            start_month: 1,
            end_year: 2026,
            end_month: 3,
            channel_codes: "SHOPEE",
        });
    });
});

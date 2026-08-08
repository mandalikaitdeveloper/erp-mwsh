import { describe, expect, it, vi } from "vitest";
import { QueryClient } from "@tanstack/react-query";

vi.mock("@/features/forecast/rm/rm.service", () => ({
    list: vi.fn(),
}));

import * as forecastRmService from "@/features/forecast/rm/rm.service";
import { forecastRmQueries, forecastRmKeys, normalizeForecastRmQuery } from "@/features/forecast/rm/rm.queries";

const listMock = vi.mocked(forecastRmService.list);

const params = {
    page: 2,
    take: 50,
    sortBy: "need_produce" as const,
    sortOrder: "desc" as const,
    horizon: 6,
    start_month: 1,
    start_year: 2026,
};

describe("forecastRmKeys", () => {
    it("builds a stable list key with params, isolated from FG's 'forecast' namespace", () => {
        expect(forecastRmKeys.list(params)).toEqual(["forecast-rm", "list", params]);
    });
});

describe("forecastRmQueries", () => {
    it("delegates list to the service through the query client", async () => {
        listMock.mockResolvedValueOnce({ items: [], total: 0, page: 2, take: 50, query: params } as never);

        const queryClient = new QueryClient({
            defaultOptions: { queries: { retry: false } },
        });
        await queryClient.fetchQuery(forecastRmQueries.list(params));
        expect(listMock).toHaveBeenCalledWith(params);
    });
});

describe("normalizeForecastRmQuery", () => {
    it("applies defaults from a fixed date without mutating the caller", () => {
        const input = {};
        expect(normalizeForecastRmQuery(input, new Date("2026-07-15T00:00:00Z"))).toEqual({
            page: 1,
            take: 25,
            sortBy: "code",
            sortOrder: "asc",
            horizon: 4,
            start_month: 7,
            start_year: 2026,
            recipe_sales_months: 3,
            recipe_horizon_months: 1,
        });
        expect(input).toEqual({});
    });

    it("preserves caller-supplied fields over defaults", () => {
        expect(normalizeForecastRmQuery({ page: 3, sortBy: "need_produce", sortOrder: "desc", horizon: 6, start_month: 1, start_year: 2026, recipe_sales_months: 6, recipe_horizon_months: 2 }, new Date("2026-07-15T00:00:00Z"))).toEqual({
            page: 3,
            take: 25,
            sortBy: "need_produce",
            sortOrder: "desc",
            horizon: 6,
            start_month: 1,
            start_year: 2026,
            recipe_sales_months: 6,
            recipe_horizon_months: 2,
        });
    });
});

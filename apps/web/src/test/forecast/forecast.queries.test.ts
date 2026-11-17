import { describe, expect, it, vi } from "vitest";
import { QueryClient } from "@tanstack/react-query";

vi.mock("@/features/forecast/forecast.service", () => ({
    list: vi.fn(),
}));

import * as forecastService from "@/features/forecast/forecast.service";
import { forecastQueries, forecastKeys, normalizeForecastQuery } from "@/features/forecast/forecast.queries";

const listMock = vi.mocked(forecastService.list);

const params = {
    page: 2,
    take: 50,
    sortBy: "need_produce" as const,
    sortOrder: "desc" as const,
    horizon: 6,
    start_month: 1,
    start_year: 2026,
};

describe("forecastKeys", () => {
    it("builds a stable list key with params", () => {
        expect(forecastKeys.list(params)).toEqual(["forecast", "list", params]);
    });
});

describe("forecastQueries", () => {
    it("delegates list to the service through the query client", async () => {
        listMock.mockResolvedValueOnce({ items: [], total: 0, page: 2, take: 50, query: params } as never);

        const queryClient = new QueryClient({
            defaultOptions: { queries: { retry: false } },
        });
        await queryClient.fetchQuery(forecastQueries.list(params));
        expect(listMock).toHaveBeenCalledWith(params);
    });
});

describe("normalizeForecastQuery", () => {
    it("applies defaults from a fixed date without mutating the caller", () => {
        const input = {};
        expect(normalizeForecastQuery(input, new Date("2026-07-15T00:00:00Z"))).toEqual({
            page: 1,
            take: 25,
            sortBy: "code",
            sortOrder: "asc",
            start_month: 7,
            start_year: 2026,
        });
        // BR18: no default horizon goes into the URL, so a missing horizon stays apart from 4.
        expect(normalizeForecastQuery(input, new Date("2026-07-15T00:00:00Z"))).not.toHaveProperty("horizon");
        expect(input).toEqual({});
    });

    it("preserves caller-supplied fields over defaults", () => {
        expect(normalizeForecastQuery({ page: 3, sortBy: "need_produce", sortOrder: "desc", horizon: 6, start_month: 1, start_year: 2026 }, new Date("2026-07-15T00:00:00Z"))).toEqual({
            page: 3,
            take: 25,
            sortBy: "need_produce",
            sortOrder: "desc",
            horizon: 6,
            start_month: 1,
            start_year: 2026,
        });
    });
});

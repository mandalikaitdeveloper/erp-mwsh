import { describe, expect, it, vi } from "vitest";
import { QueryClient } from "@tanstack/react-query";

vi.mock("@/features/forecast/forecast.service", () => ({
    list: vi.fn(),
}));

import * as forecastService from "@/features/forecast/forecast.service";
import {
    forecastOthersQueries,
    forecastOthersKeys,
    normalizeForecastOthersQuery,
} from "@/features/forecast/others/others.queries";

const listMock = vi.mocked(forecastService.list);

describe("normalizeForecastOthersQuery", () => {
    it("always forces is_others to true", () => {
        expect(normalizeForecastOthersQuery({}).is_others).toBe(true);
        expect(normalizeForecastOthersQuery({ is_others: false }).is_others).toBe(true);
    });

    it("applies the same defaults as the RM page", () => {
        const now = new Date(2026, 2, 15);
        const result = normalizeForecastOthersQuery({}, now);
        expect(result.page).toBe(1);
        expect(result.take).toBe(25);
        expect(result.sortBy).toBe("code");
        expect(result.sortOrder).toBe("asc");
        expect(result.horizon).toBe(4);
        expect(result.start_month).toBe(3);
        expect(result.start_year).toBe(2026);
    });

    it("keeps values the user already chose", () => {
        const result = normalizeForecastOthersQuery({ page: 3, take: 50, horizon: 6 });
        expect(result.page).toBe(3);
        expect(result.take).toBe(50);
        expect(result.horizon).toBe(6);
    });
});

describe("forecastOthersKeys", () => {
    it("uses a namespace separate from forecast-rm so the two pages do not share cache", () => {
        const params = { is_others: true, page: 1 };
        expect(forecastOthersKeys.list(params)).toEqual(["forecast-others", "list", params]);
    });
});

describe("forecastOthersQueries", () => {
    it("delegates list to the FG forecast service with the Others filter", async () => {
        const params = { is_others: true, page: 1, take: 25 };
        listMock.mockResolvedValueOnce({ items: [], total: 0, page: 1, take: 25, query: params } as never);

        const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
        await queryClient.fetchQuery(forecastOthersQueries.list(params));
        expect(listMock).toHaveBeenCalledWith(expect.objectContaining(params));
    });
});

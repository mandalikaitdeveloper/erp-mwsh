// @vitest-environment jsdom
import { afterEach, describe, expect, test, vi } from "vitest";
import { QueryClient } from "@tanstack/react-query";
import { ApiClientError } from "@/lib/api";
import type { QueryForecastDTO } from "@erp/shared/forecast/forecast.schema";

const forecastServiceMock = vi.hoisted(() => ({ list: vi.fn() }));
const settingsServiceMock = vi.hoisted(() => ({ getGlobalSettings: vi.fn() }));
vi.mock("@/features/forecast/forecast.service", () => forecastServiceMock);
vi.mock("@/features/forecast/settings/settings.service", () => settingsServiceMock);

import { Route } from "@/app/(application)/forecast/index";
import { forecastKeys } from "@/features/forecast/forecast.queries";

const NOW = new Date("2026-07-15T00:00:00Z");

function validateSearch(raw: Record<string, unknown>): QueryForecastDTO {
    const validate = Route.options.validateSearch;
    if (typeof validate !== "function") throw new Error("Expected the forecast validateSearch function");
    return validate(raw) as QueryForecastDTO;
}

// The loader reads only `context.queryClient` and `deps.search`; the rest of the router context is not built here.
function runLoader(queryClient: QueryClient, search: QueryForecastDTO) {
    const loader = Route.options.loader;
    if (typeof loader !== "function") throw new Error("Expected the forecast loader function");
    return loader({ context: { queryClient }, deps: { search } } as never);
}

// The params `useForecastTableState` builds for the same URL (apps/web/src/features/forecast/use.forecast.ts).
function tableParams(search: QueryForecastDTO, horizon: number): QueryForecastDTO {
    return {
        page: search.page ?? 1,
        take: search.take ?? 25,
        search: search.search ?? undefined,
        sortBy: search.sortBy ?? "code",
        sortOrder: search.sortOrder ?? "asc",
        horizon,
        start_month: search.start_month ?? undefined,
        start_year: search.start_year ?? undefined,
        status: search.status,
        category_slug: search.category_slug,
        size: search.size,
        gender: search.gender,
        month: search.month,
        year: search.year,
    };
}

function makeClient(): QueryClient {
    return new QueryClient({ defaultOptions: { queries: { retry: false } } });
}

describe("Forecast FG route (BR18: the URL horizon of this viewer)", () => {
    afterEach(() => {
        vi.useRealTimers();
        vi.resetAllMocks();
    });

    test("validateSearch keeps no default horizon and keeps a URL horizon", () => {
        vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
        expect(validateSearch({})).not.toHaveProperty("horizon");
        expect(validateSearch({ horizon: "3", start_month: "3", start_year: "2027" })).toMatchObject({ horizon: 3, start_month: 3, start_year: 2027 });
    });

    test("lists with the URL horizon over the shared horizon, under the table query key", async () => {
        vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
        settingsServiceMock.getGlobalSettings.mockResolvedValue({ fg_horizon_months: 6 });
        forecastServiceMock.list.mockResolvedValue({ items: [], total: 0, page: 1, take: 25 });
        const queryClient = makeClient();
        const search = validateSearch({ horizon: "3", start_month: "3", start_year: "2027" });

        await runLoader(queryClient, search);

        expect(forecastServiceMock.list).toHaveBeenCalledTimes(1);
        expect(forecastServiceMock.list.mock.calls[0]?.[0]).toMatchObject({ horizon: 3, start_month: 3, start_year: 2027 });
        // The table reads the same cache entry, so the page sends no second list request.
        expect(queryClient.getQueryData(forecastKeys.list(tableParams(search, 3)))).toBeDefined();
    });

    test("lists with the shared horizon when the URL has none", async () => {
        vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
        settingsServiceMock.getGlobalSettings.mockResolvedValue({ fg_horizon_months: 6 });
        forecastServiceMock.list.mockResolvedValue({ items: [], total: 0, page: 1, take: 25 });
        const queryClient = makeClient();
        const search = validateSearch({});

        await runLoader(queryClient, search);

        expect(forecastServiceMock.list).toHaveBeenCalledTimes(1);
        expect(forecastServiceMock.list.mock.calls[0]?.[0]).toMatchObject({ horizon: 6, start_month: 7, start_year: 2026 });
        expect(queryClient.getQueryData(forecastKeys.list(tableParams(search, 6)))).toBeDefined();
    });

    test("a settings failure on the first load still reaches the route error, also with a URL horizon", async () => {
        settingsServiceMock.getGlobalSettings.mockRejectedValue(new ApiClientError(500, "boom"));
        const queryClient = makeClient();

        await expect(runLoader(queryClient, validateSearch({ horizon: "3" }))).rejects.toMatchObject({ status: 500 });
        expect(forecastServiceMock.list).not.toHaveBeenCalled();
    });
});

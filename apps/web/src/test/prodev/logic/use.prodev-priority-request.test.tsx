/** @vitest-environment jsdom */
import { QueryClient, QueryClientProvider, useQuery } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const router = vi.hoisted(() => ({ navigate: vi.fn(), search: {} as Record<string, unknown> }));
const api = vi.hoisted(() => ({ apiFetch: vi.fn() }));

vi.mock("@tanstack/react-router", async (importOriginal) => {
    const actual = await importOriginal<typeof import("@tanstack/react-router")>();
    return { ...actual, useNavigate: () => router.navigate, useSearch: () => router.search };
});

vi.mock("@/lib/api", async (importOriginal) => {
    const actual = await importOriginal<typeof import("@/lib/api")>();
    return { ...actual, apiFetch: api.apiFetch };
});

import { Route } from "@/app/(application)/prodev/$id";
import { projectionQueries } from "@/features/prodev/projection.queries";
import { useProdevRecommendationState } from "@/features/prodev/use.projection";

const PROJECTION_ID = "0f6d6d8e-2f0a-4d0e-9d4e-3f8f2f0a1c11";

function wrapper({ children }: { children: ReactNode }) {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

/** Runs the real `validateSearch` of the route on a raw URL, mounts the state hook on it, and reads the request. */
async function requestFor(rawSearch: Record<string, unknown>): Promise<Record<string, unknown>> {
    const validateSearch = Route.options.validateSearch as (search: Record<string, unknown>) => Record<string, unknown>;
    router.search = validateSearch(rawSearch);
    const { result } = renderHook(
        () => {
            const state = useProdevRecommendationState();
            useQuery(projectionQueries.recommendation(PROJECTION_ID, state.queryParams));
            return state;
        },
        { wrapper },
    );
    await waitFor(() => expect(api.apiFetch).toHaveBeenCalledTimes(1));
    expect(result.current).toBeDefined();
    const [path, options] = api.apiFetch.mock.calls[0] as [string, { searchParams: Record<string, unknown> }];
    expect(path).toBe(`/prodev/projections/${PROJECTION_ID}/recommendation`);
    return options.searchParams;
}

beforeEach(() => {
    router.search = {};
    api.apiFetch.mockResolvedValue({ items: [], total: 0, page: 1, take: 25 });
});

afterEach(() => {
    vi.clearAllMocks();
});

describe("Prodev Recommendation request: the URL to the Priority filter (AC3, BR2, P2-R4-F2)", () => {
    it("sends priority, month, and year for a Priority with a full valid period", async () => {
        const params = await requestFor({ tab: "rekomendasi", priority: "PRIORITY", month: "3", year: "2027" });

        expect(params).toMatchObject({ priority: "PRIORITY", month: 3, year: 2027 });
    });

    it("sends no priority for a Priority with no period (the API answers 400 to it, api.md:203)", async () => {
        const params = await requestFor({ tab: "rekomendasi", priority: "PRIORITY" });

        expect(params).not.toHaveProperty("priority");
    });

    it("sends no priority for a Priority with only month", async () => {
        const params = await requestFor({ tab: "rekomendasi", priority: "NON_PRIORITY", month: "3" });

        expect(params).not.toHaveProperty("priority");
    });

    it("sends no priority for a Priority with only year", async () => {
        const params = await requestFor({ tab: "rekomendasi", priority: "NON_PRIORITY", year: "2027" });

        expect(params).not.toHaveProperty("priority");
    });

    it("sends the request of today for a URL without priority", async () => {
        const params = await requestFor({ tab: "rekomendasi", page: "2", take: "50", search: "botol" });

        expect(params).toEqual({ page: 2, take: 50, search: "botol" });
    });
});

describe("Prodev Recommendation Priority state (AC3, FD04)", () => {
    it("types the patch of priority with the contract type and writes the period with it, page back to 1", () => {
        router.search = { tab: "rekomendasi", page: 3 };
        const { result } = renderHook(() => useProdevRecommendationState(), { wrapper });

        act(() => result.current.setPriority("PRIORITY"));

        const options = router.navigate.mock.calls[0]?.[0] as { search: (prev: Record<string, unknown>) => Record<string, unknown> };
        expect(options.search({ tab: "rekomendasi", page: 3 })).toEqual({
            tab: "rekomendasi",
            page: 1,
            priority: "PRIORITY",
            month: result.current.period.month,
            year: result.current.period.year,
        });
        expect(result.current.priority).toBeUndefined();
    });

    // T61 r1 (R1-R1-F9, FD04, BR2): with a Priority filter the period changes the result set, so the page goes back to 1.
    it("a new period with a Priority filter writes the period and sends the page back to 1", () => {
        router.search = { tab: "rekomendasi", page: 3, priority: "PRIORITY", month: "1", year: "2027" };
        const { result } = renderHook(() => useProdevRecommendationState(), { wrapper });

        act(() => result.current.setPeriod({ month: 2, year: 2027 }));

        const options = router.navigate.mock.calls[0]?.[0] as { search: (prev: Record<string, unknown>) => Record<string, unknown> };
        expect(options.search({ tab: "rekomendasi", page: 3, priority: "PRIORITY", month: 1, year: 2027 })).toEqual({
            tab: "rekomendasi", page: 1, priority: "PRIORITY", month: 2, year: 2027,
        });
    });

    it("a new period without a Priority filter keeps the page (it sets only a new Work Order)", () => {
        router.search = { tab: "rekomendasi", page: 3 };
        const { result } = renderHook(() => useProdevRecommendationState(), { wrapper });

        act(() => result.current.setPeriod({ month: 2, year: 2027 }));

        const options = router.navigate.mock.calls[0]?.[0] as { search: (prev: Record<string, unknown>) => Record<string, unknown> };
        expect(options.search({ tab: "rekomendasi", page: 3 })).toEqual({ tab: "rekomendasi", page: 3, month: 2, year: 2027 });
    });

    it("clears the filter and resets the page, and keeps the period", () => {
        router.search = { tab: "rekomendasi", page: 3, priority: "PRIORITY", month: "3", year: "2027" };
        const { result } = renderHook(() => useProdevRecommendationState(), { wrapper });
        expect(result.current.priority).toBe("PRIORITY");

        act(() => result.current.setPriority(undefined));

        const options = router.navigate.mock.calls[0]?.[0] as { search: (prev: Record<string, unknown>) => Record<string, unknown> };
        expect(options.search({ tab: "rekomendasi", page: 3, priority: "PRIORITY", month: 3, year: 2027 })).toEqual({
            tab: "rekomendasi",
            page: 1,
            priority: undefined,
            month: 3,
            year: 2027,
        });
    });
});

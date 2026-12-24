// @vitest-environment jsdom
import { describe, expect, test, vi } from "vitest";
import { act, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createStore, Provider } from "jotai";
import type { ReactNode } from "react";
import { ApiClientError } from "@/lib/api";
import { errorAtom, notificationAtom } from "@/shared/store";

const fresh = { id: "r1", base: "IDR" as const, rates: { USD: 16250, CNY: 2250, EUR: 17600, JPY: 109 }, fetched_at: new Date("2026-11-14T01:15:00Z"), stale: false };
const serviceMock = vi.hoisted(() => ({ getRates: vi.fn(), refreshRates: vi.fn() }));
vi.mock("@/features/master/exchange-rate/exchange-rate.service", () => serviceMock);

import { useActionRefreshExchangeRates, useExchangeRates } from "@/features/master/exchange-rate/use.exchange-rate";
import { exchangeRateQueries } from "@/features/master/exchange-rate/exchange-rate.queries";
import {
    blockerCleared,
    expectRecommendationReadsFetchedAgain,
    expectRecommendationReadsNotFetchedAgain,
    expectUnitBlockers,
    observeRecommendationReads,
} from "@/test/forecast/recommendation/recommendation-reads";

const setup = () => {
    const queryClient = new QueryClient();
    const store = createStore();
    const wrapper = ({ children }: { children: ReactNode }) => (
        <Provider store={store}><QueryClientProvider client={queryClient}>{children}</QueryClientProvider></Provider>
    );
    return { queryClient, store, wrapper };
};

describe("useActionRefreshExchangeRates", () => {
    test("calls the refresh service once and writes the response into the rates query", async () => {
        serviceMock.refreshRates.mockReset();
        serviceMock.refreshRates.mockResolvedValue(fresh);
        const { queryClient, store, wrapper } = setup();
        const { result } = renderHook(() => useActionRefreshExchangeRates(), { wrapper });

        await act(async () => { result.current.mutate(); });

        await waitFor(() => expect(result.current.isSuccess).toBe(true));
        expect(serviceMock.refreshRates).toHaveBeenCalledTimes(1);
        expect(queryClient.getQueryData(exchangeRateQueries.rates().queryKey)).toEqual(fresh);
        expect(store.get(notificationAtom)).toMatchObject({ title: "Kurs Valuta", message: "Kurs diperbarui dari Bank Indonesia" });
    });

    test("a failed refresh (429 or 5xx) reaches the user through the global error toast (FD03)", async () => {
        serviceMock.refreshRates.mockReset();
        serviceMock.refreshRates.mockRejectedValue(new ApiClientError(429, "Too many requests"));
        const { queryClient, store, wrapper } = setup();
        const { result } = renderHook(() => useActionRefreshExchangeRates(), { wrapper });

        await act(async () => { result.current.mutate(); });

        await waitFor(() => expect(result.current.isError).toBe(true));
        expect(store.get(errorAtom)).toMatchObject({ message: "Too many requests" });
        expect(queryClient.getQueryData(exchangeRateQueries.rates().queryKey)).toBeUndefined();
    });

    test("a rate refresh fetches the Recommendation unit again, so RATE_MISSING goes away, with history, Sheet list, and totals (T19, BR24)", async () => {
        serviceMock.refreshRates.mockReset();
        serviceMock.refreshRates.mockResolvedValue(fresh);
        const { queryClient, wrapper } = setup();
        const reads = observeRecommendationReads(queryClient, blockerCleared("RATE_MISSING"));
        await reads.ready();
        await expectUnitBlockers(reads, ["RATE_MISSING"]);
        const { result } = renderHook(() => useActionRefreshExchangeRates(), { wrapper });

        await act(async () => { await result.current.mutateAsync(); });

        await expectRecommendationReadsFetchedAgain(reads);
        await expectUnitBlockers(reads, []);
        reads.stop();
    });

    test("a failed rate refresh fetches no Recommendation read again", async () => {
        serviceMock.refreshRates.mockReset();
        serviceMock.refreshRates.mockRejectedValue(new ApiClientError(503, "Bank Indonesia tidak menjawab"));
        const { queryClient, wrapper } = setup();
        const reads = observeRecommendationReads(queryClient);
        await reads.ready();
        const { result } = renderHook(() => useActionRefreshExchangeRates(), { wrapper });

        await act(async () => { await result.current.mutateAsync().catch(() => undefined); });

        expectRecommendationReadsNotFetchedAgain(reads);
        reads.stop();
    });
});

describe("exchangeRateQueries.rates (shared by purchase screens)", () => {
    test("sets no retry of its own, so every reader keeps its QueryClient default", () => {
        expect(exchangeRateQueries.rates().retry).toBeUndefined();
    });
});

describe("useExchangeRates retry scope", () => {
    const withClient = () => {
        // The app default retries other failures; retryDelay 0 keeps the test fast.
        const queryClient = new QueryClient({ defaultOptions: { queries: { retry: 2, retryDelay: 0 } } });
        const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
        return wrapper;
    };

    test("on the exchange rate screen a 503 is not retried", async () => {
        serviceMock.getRates.mockReset();
        serviceMock.getRates.mockRejectedValue(new ApiClientError(503, "Exchange rate unavailable"));
        const { result } = renderHook(() => useExchangeRates({ onScreen: true }), { wrapper: withClient() });

        await waitFor(() => expect(result.current.error).toBeTruthy());
        expect(serviceMock.getRates).toHaveBeenCalledTimes(1);
    });

    test("other readers keep their QueryClient retry default", async () => {
        serviceMock.getRates.mockReset();
        serviceMock.getRates.mockRejectedValue(new ApiClientError(503, "Exchange rate unavailable"));
        const { result } = renderHook(() => useExchangeRates(), { wrapper: withClient() });

        await waitFor(() => expect(result.current.error).toBeTruthy());
        expect(serviceMock.getRates).toHaveBeenCalledTimes(3);
    });
});

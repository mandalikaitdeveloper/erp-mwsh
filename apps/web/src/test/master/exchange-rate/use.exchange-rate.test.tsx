// @vitest-environment jsdom
import { describe, expect, test, vi } from "vitest";
import { act, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";

const fresh = { id: "r1", base: "IDR" as const, rates: { USD: 16250, CNY: 2250, EUR: 17600, JPY: 109 }, fetched_at: new Date("2026-11-14T01:15:00Z"), stale: false };
const serviceMock = vi.hoisted(() => ({ getRates: vi.fn(), refreshRates: vi.fn() }));
vi.mock("@/features/master/exchange-rate/exchange-rate.service", () => serviceMock);

import { useActionRefreshExchangeRates } from "@/features/master/exchange-rate/use.exchange-rate";
import { exchangeRateQueries } from "@/features/master/exchange-rate/exchange-rate.queries";

describe("useActionRefreshExchangeRates", () => {
    test("calls the refresh service once and writes the response into the rates query", async () => {
        serviceMock.refreshRates.mockResolvedValue(fresh);
        const queryClient = new QueryClient();
        const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
        const { result } = renderHook(() => useActionRefreshExchangeRates(), { wrapper });

        await act(async () => { result.current.mutate(); });

        await waitFor(() => expect(result.current.isSuccess).toBe(true));
        expect(serviceMock.refreshRates).toHaveBeenCalledTimes(1);
        expect(queryClient.getQueryData(exchangeRateQueries.rates().queryKey)).toEqual(fresh);
    });
});

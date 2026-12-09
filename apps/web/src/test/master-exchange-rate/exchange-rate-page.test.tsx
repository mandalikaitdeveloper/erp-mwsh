/** @vitest-environment jsdom */
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiClientError } from "@/lib/api";

// AC37: the exchange rate page keeps its data, its 503 empty state, and its loader after the
// page moved from the route file to the feature folder (FA01). The hook module is mocked (FQ03).
const state = vi.hoisted(() => ({ hook: vi.fn(), refresh: vi.fn() }));
vi.mock("@/components/providers/page-title", () => ({ usePageTitle: vi.fn() }));
vi.mock("@/features/master/exchange-rate/use.exchange-rate", () => ({
    useExchangeRates: state.hook,
    useActionRefreshExchangeRates: () => ({ mutate: state.refresh, isPending: false }),
}));
vi.mock("@/components/auth/can", () => ({ Can: () => null }));

import { ExchangeRatePage } from "@/features/master/exchange-rate/components/exchange-rate-page";
import { Route } from "@/app/(application)/master/exchange-rate/index";

afterEach(cleanup);

describe("ExchangeRatePage", () => {
    it("shows the empty state and dashes when the answer is 503", () => {
        state.hook.mockReturnValue({ rates: undefined, isLoading: false, error: new ApiClientError(503, "Service Unavailable") });
        render(<ExchangeRatePage />);
        expect(screen.getByText("Data kurs belum tersedia")).toBeTruthy();
        expect(screen.getAllByText("—")).toHaveLength(4);
    });

    it("shows the four rates when data exists", () => {
        state.hook.mockReturnValue({
            rates: { rates: { USD: 16000, CNY: 2200, EUR: 17500, JPY: 105 }, fetched_at: new Date("2026-12-01T01:00:00Z"), stale: true },
            isLoading: false,
            error: null,
        });
        render(<ExchangeRatePage />);
        expect(screen.queryByText("Data kurs belum tersedia")).toBeNull();
        expect(screen.getByText("Rp 16.000")).toBeTruthy();
        expect(screen.getByText("Stale")).toBeTruthy();
    });
});

describe("exchange rate route loader", () => {
    it("returns null on 503 and rethrows other errors", async () => {
        const loader = Route.options.loader;
        if (typeof loader !== "function") throw new Error("Missing loader");
        const failing = (error: Error) => ({ query: () => Promise.reject(error) });
        const run = (error: Error) => loader({ context: { queryClient: failing(error) } } as never);
        await expect(run(new ApiClientError(503, "none"))).resolves.toBeNull();
        await expect(run(new ApiClientError(500, "boom"))).rejects.toMatchObject({ status: 500 });
    });
});

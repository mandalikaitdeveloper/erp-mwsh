// @vitest-environment jsdom
import { describe, expect, test, vi, beforeEach } from "vitest";
import { QueryClient } from "@tanstack/react-query";
import { ApiClientError } from "@/lib/api";

const serviceMock = vi.hoisted(() => ({ getRates: vi.fn(), refreshRates: vi.fn() }));
vi.mock("@/features/master/exchange-rate/exchange-rate.service", () => serviceMock);

import { Route } from "@/app/(application)/master/exchange-rate/index";

// The loader reads only `context.queryClient`; the rest of the router context is not built here.
const runLoader = (queryClient: QueryClient) => {
    const loader = Route.options.loader;
    if (typeof loader !== "function") throw new Error("Expected the exchange rate loader function");
    return loader({ context: { queryClient } } as never);
};

describe("exchange rate route loader (finding 1: no POST on navigation or preload)", () => {
    beforeEach(() => {
        serviceMock.getRates.mockReset();
        serviceMock.refreshRates.mockReset();
    });

    test("a 503 (no rates stored yet) resolves to null and never calls refresh", async () => {
        serviceMock.getRates.mockRejectedValue(new ApiClientError(503, "Exchange rate unavailable"));
        const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });

        await expect(runLoader(queryClient)).resolves.toBeNull();
        expect(serviceMock.refreshRates).not.toHaveBeenCalled();
    });

    test("a 503 is not retried: it means no rate is stored yet, not a transient failure", async () => {
        serviceMock.getRates.mockRejectedValue(new ApiClientError(503, "Exchange rate unavailable"));
        // The app default retries other failures twice; the rates query must override it for 503.
        const queryClient = new QueryClient({ defaultOptions: { queries: { retry: 2, retryDelay: 0 } } });

        await runLoader(queryClient);
        expect(serviceMock.getRates).toHaveBeenCalledTimes(1);
    });

    test("any other error still reaches the route error component", async () => {
        serviceMock.getRates.mockRejectedValue(new ApiClientError(500, "boom"));
        const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });

        await expect(runLoader(queryClient)).rejects.toMatchObject({ status: 500 });
        expect(serviceMock.refreshRates).not.toHaveBeenCalled();
    });
});

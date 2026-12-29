/** @vitest-environment jsdom */
import { beforeEach, describe, expect, test, vi } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";

const service = vi.hoisted(() => ({ read: vi.fn() }));
vi.mock("@/features/forecast/recommendation/purchase-estimate/purchase-estimate.service", () => service);

import { usePurchaseEstimate } from "@/features/forecast/recommendation/purchase-estimate/use.purchase-estimate";
import { ESTIMATE_QUERY, estimateResponse } from "./purchase-estimate.fixtures";

let client: QueryClient;
const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;

beforeEach(() => {
    client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    service.read.mockReset();
});

describe("usePurchaseEstimate", () => {
    test("reads the estimate of the unit once", async () => {
        service.read.mockResolvedValue(estimateResponse);
        const { result } = renderHook(() => usePurchaseEstimate(ESTIMATE_QUERY), { wrapper });
        await waitFor(() => expect(result.current.isSuccess).toBe(true));
        expect(result.current.data).toBe(estimateResponse);
        expect(service.read.mock.calls).toEqual([[ESTIMATE_QUERY]]);
    });

    test("reads again when the month changes", async () => {
        service.read.mockResolvedValue(estimateResponse);
        const { result, rerender } = renderHook(({ month }) => usePurchaseEstimate({ ...ESTIMATE_QUERY, month }), { wrapper, initialProps: { month: 3 } });
        await waitFor(() => expect(result.current.isSuccess).toBe(true));
        rerender({ month: 4 });
        await waitFor(() => expect(service.read).toHaveBeenCalledTimes(2));
        expect(service.read.mock.calls[1]).toEqual([{ ...ESTIMATE_QUERY, month: 4 }]);
    });

    test("surfaces a failed read as an error state", async () => {
        service.read.mockRejectedValue(new Error("boom"));
        const { result } = renderHook(() => usePurchaseEstimate(ESTIMATE_QUERY), { wrapper });
        await waitFor(() => expect(result.current.isError).toBe(true));
    });
});

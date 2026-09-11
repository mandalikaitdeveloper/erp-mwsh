/** @vitest-environment jsdom */
import { describe, test, expect, vi } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";

const upsertSafetyPercentageMock = vi.fn();
vi.mock("@/features/forecast/rm/rm.service", () => ({
    list: vi.fn().mockResolvedValue({ items: [], total: 0, page: 1, take: 25, query: {} }),
    manualUpdate: vi.fn(),
    upsertSafetyRatio: vi.fn(),
    upsertSafetyPercentage: (...args: unknown[]) => upsertSafetyPercentageMock(...args),
}));
// Pola yang sama dengan use.rm.test.tsx: atom notifikasi/error tidak relevan
// untuk assertion di sini, jadi useSetAtom di-stub agar test tidak butuh store.
vi.mock("jotai", async (importOriginal) => {
    const actual = await importOriginal<typeof import("jotai")>();
    return { ...actual, useSetAtom: () => vi.fn() };
});
vi.mock("@tanstack/react-router", () => ({
    useNavigate: () => vi.fn(),
    useSearch: () => ({}),
}));

import { useFormForecastOthersSafetyPercentage } from "@/features/forecast/others/use.others";

describe("useFormForecastOthersSafetyPercentage", () => {
    test("invalidates both the Others and the RM cache namespaces", async () => {
        upsertSafetyPercentageMock.mockResolvedValue({ message: "ok" });

        const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
        const invalidateSpy = vi.spyOn(queryClient, "invalidateQueries");
        const wrapper = ({ children }: { children: ReactNode }) => (
            <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
        );

        const { result } = renderHook(() => useFormForecastOthersSafetyPercentage(), { wrapper });
        result.current.mutate({ rm_slug: "box-kemasan", safety_percentage: 25 });

        await waitFor(() => expect(result.current.isSuccess).toBe(true));

        const invalidatedKeys = invalidateSpy.mock.calls.map((call) => JSON.stringify(call[0]));
        expect(invalidatedKeys.some((key) => key.includes("forecast-others"))).toBe(true);
        expect(invalidatedKeys.some((key) => key.includes("forecast-rm"))).toBe(true);
    });
});

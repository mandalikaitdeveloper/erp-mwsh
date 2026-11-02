/** @vitest-environment jsdom */
import { beforeEach, describe, expect, test, vi } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import * as poService from "@/features/purchase/po/po.service";
import { usePendingApprovalCount, usePurchaseSettings } from "@/features/purchase/po/use.po";

vi.mock("@/features/purchase/po/po.service");
const service = vi.mocked(poService);

function wrapper({ children }: { children: ReactNode }) {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

beforeEach(() => vi.resetAllMocks());

describe("usePurchaseSettings (s2-F4, s2-F7)", () => {
    test("until the server answers the mode is unknown: fallback for display, not ready for submit", () => {
        service.getPurchaseSettings.mockReturnValue(new Promise(() => undefined));
        const { result } = renderHook(() => usePurchaseSettings(true), { wrapper });
        expect(result.current).toMatchObject({ poApprovalEnabled: true, isReady: false, isLoading: true, isError: false });
    });

    test("a server answer makes the mode known", async () => {
        service.getPurchaseSettings.mockResolvedValue({ po_approval_enabled: false });
        const { result } = renderHook(() => usePurchaseSettings(true), { wrapper });
        await waitFor(() => expect(result.current.isReady).toBe(true));
        expect(result.current.poApprovalEnabled).toBe(false);
    });

    test("an error keeps the fallback, is not ready, and exposes retry", async () => {
        service.getPurchaseSettings.mockRejectedValue(new Error("down"));
        const { result } = renderHook(() => usePurchaseSettings(true), { wrapper });
        await waitFor(() => expect(result.current.isError).toBe(true));
        expect(result.current).toMatchObject({ poApprovalEnabled: true, isReady: false });
        expect(typeof result.current.refetch).toBe("function");
    });

    test("a user without the read permission never calls the settings route", () => {
        const { result } = renderHook(() => usePurchaseSettings(false), { wrapper });
        expect(service.getPurchaseSettings).not.toHaveBeenCalled();
        expect(result.current.isReady).toBe(false);
    });
});

describe("usePendingApprovalCount (s2-F5)", () => {
    test("loading is not a zero count", () => {
        service.listApprovals.mockReturnValue(new Promise(() => undefined));
        const { result } = renderHook(() => usePendingApprovalCount(true), { wrapper });
        expect(result.current).toMatchObject({ status: "pending", count: null });
    });

    test("an error is not a zero count", async () => {
        service.listApprovals.mockRejectedValue(new Error("down"));
        const { result } = renderHook(() => usePendingApprovalCount(true), { wrapper });
        await waitFor(() => expect(result.current.status).toBe("error"));
        expect(result.current.count).toBeNull();
    });

    test("a successful answer gives the total", async () => {
        service.listApprovals.mockResolvedValue({ items: [], total: 0 } as never);
        const { result } = renderHook(() => usePendingApprovalCount(true), { wrapper });
        await waitFor(() => expect(result.current.status).toBe("success"));
        expect(result.current.count).toBe(0);
    });
});

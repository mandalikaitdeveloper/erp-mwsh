/** @vitest-environment jsdom */
import { QueryClient, QueryClientProvider, focusManager } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/features/warehouse/my-tasks/my-tasks.service", () => ({
    count: vi.fn(),
}));

// The route pathname is read through the router; the test sets it per render.
const route = vi.hoisted(() => ({ pathname: "/warehouse" }));
vi.mock("@tanstack/react-router", async (importOriginal) => ({
    ...(await importOriginal<typeof import("@tanstack/react-router")>()),
    useRouterState: (options: { select: (state: { location: { pathname: string } }) => string }) =>
        options.select({ location: { pathname: route.pathname } }),
}));

import * as myTasksService from "@/features/warehouse/my-tasks/my-tasks.service";
import { useMyTasksCount } from "@/features/warehouse/my-tasks/use.my-tasks";

function makeWrapper() {
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const wrapper = ({ children }: { children: ReactNode }) => (
        <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );
    return { queryClient, wrapper };
}

afterEach(() => {
    focusManager.setFocused(undefined);
    vi.clearAllMocks();
});

describe("useMyTasksCount (AC22, BR17)", () => {
    it("AC22 shows the transfer count 1 and no opname count when the API answers only transfer", async () => {
        vi.mocked(myTasksService.count).mockResolvedValueOnce({ transfer: 1 });
        const { wrapper } = makeWrapper();

        const { result } = renderHook(() => useMyTasksCount(true), { wrapper });

        await waitFor(() => expect(result.current.transfer).toBe(1));
        expect(result.current.opname).toBeNull();
    });

    it("AC22 shows no badge value while the count loads", () => {
        vi.mocked(myTasksService.count).mockReturnValueOnce(new Promise(() => undefined));
        const { wrapper } = makeWrapper();

        const { result } = renderHook(() => useMyTasksCount(true), { wrapper });

        expect(result.current.transfer).toBeNull();
        expect(result.current.opname).toBeNull();
    });

    it("AC22 shows no badge value when the count request fails", async () => {
        vi.mocked(myTasksService.count).mockRejectedValueOnce(new Error("Request gagal (500)"));
        const { wrapper } = makeWrapper();

        const { result } = renderHook(() => useMyTasksCount(true), { wrapper });

        await waitFor(() => expect(result.current.status).toBe("error"));
        expect(result.current.transfer).toBeNull();
        expect(result.current.opname).toBeNull();
    });

    it("AC22 keeps the count 0 so the menu shows no badge for it", async () => {
        vi.mocked(myTasksService.count).mockResolvedValueOnce({ transfer: 0, opname: 0 });
        const { wrapper } = makeWrapper();

        const { result } = renderHook(() => useMyTasksCount(true), { wrapper });

        await waitFor(() => expect(result.current.transfer).toBe(0));
        expect(result.current.opname).toBe(0);
    });

    it("BR17 stays off and makes no request when the actor lacks a read key (enabled false)", () => {
        const { wrapper } = makeWrapper();

        const { result } = renderHook(() => useMyTasksCount(false), { wrapper });

        expect(myTasksService.count).not.toHaveBeenCalled();
        expect(result.current.status).toBe("pending");
        expect(result.current.transfer).toBeNull();
    });

    it("A3 refetches the count when the browser window gets focus", async () => {
        vi.mocked(myTasksService.count).mockResolvedValue({ transfer: 1 });
        const { wrapper } = makeWrapper();

        const { result } = renderHook(() => useMyTasksCount(true), { wrapper });
        await waitFor(() => expect(result.current.transfer).toBe(1));
        expect(myTasksService.count).toHaveBeenCalledTimes(1);

        act(() => {
            focusManager.setFocused(false);
            focusManager.setFocused(true);
        });

        await waitFor(() => expect(myTasksService.count).toHaveBeenCalledTimes(2));
    });

    it("F2 shows no badge after a failed refetch that follows a success", async () => {
        vi.mocked(myTasksService.count).mockResolvedValueOnce({ transfer: 1, opname: 2 });
        const { queryClient, wrapper } = makeWrapper();

        const { result } = renderHook(() => useMyTasksCount(true), { wrapper });
        await waitFor(() => expect(result.current.transfer).toBe(1));

        vi.mocked(myTasksService.count).mockRejectedValueOnce(new Error("Request gagal (500)"));
        await act(async () => {
            await queryClient.invalidateQueries({ queryKey: ["warehouse.my-tasks"] });
        });

        await waitFor(() => expect(result.current.status).toBe("error"));
        expect(result.current.transfer).toBeNull();
        expect(result.current.opname).toBeNull();
    });

    it("A3 refetches the count when the route pathname changes, without a second request for the same path", async () => {
        route.pathname = "/warehouse";
        vi.mocked(myTasksService.count).mockResolvedValue({ transfer: 1 });
        const { wrapper } = makeWrapper();

        const { result, rerender } = renderHook(() => useMyTasksCount(true), { wrapper });
        await waitFor(() => expect(result.current.transfer).toBe(1));
        expect(myTasksService.count).toHaveBeenCalledTimes(1);

        rerender();
        expect(myTasksService.count).toHaveBeenCalledTimes(1);

        route.pathname = "/warehouse/stock-opname";
        rerender();

        await waitFor(() => expect(myTasksService.count).toHaveBeenCalledTimes(2));
        expect(myTasksService.count).toHaveBeenCalledTimes(2);
        route.pathname = "/warehouse";
    });

    it("A3 keys the count by pathname, so the new page reads its own cache entry", async () => {
        route.pathname = "/warehouse";
        vi.mocked(myTasksService.count).mockResolvedValue({ transfer: 1 });
        const { queryClient, wrapper } = makeWrapper();

        const { result, rerender } = renderHook(() => useMyTasksCount(true), { wrapper });
        await waitFor(() => expect(result.current.transfer).toBe(1));

        route.pathname = "/warehouse/stock-opname";
        rerender();

        await waitFor(() => expect(myTasksService.count).toHaveBeenCalledTimes(2));
        expect(queryClient.getQueryData(["warehouse.my-tasks", "count", "/warehouse/stock-opname"])).toEqual({
            transfer: 1,
        });
        route.pathname = "/warehouse";
    });

    it("A3 keeps the last count while the count for the next pathname loads (no badge flicker)", async () => {
        route.pathname = "/warehouse";
        vi.mocked(myTasksService.count)
            .mockResolvedValueOnce({ transfer: 1 })
            .mockReturnValueOnce(new Promise(() => undefined));
        const { wrapper } = makeWrapper();

        const { result, rerender } = renderHook(() => useMyTasksCount(true), { wrapper });
        await waitFor(() => expect(result.current.transfer).toBe(1));

        route.pathname = "/warehouse/stock-opname";
        rerender();

        await waitFor(() => expect(myTasksService.count).toHaveBeenCalledTimes(2));
        expect(result.current.transfer).toBe(1);
        route.pathname = "/warehouse";
    });

    it("A3 makes no request on a pathname change while the actor lacks a read key", () => {
        route.pathname = "/warehouse";
        const { wrapper } = makeWrapper();

        const { rerender } = renderHook(() => useMyTasksCount(false), { wrapper });
        route.pathname = "/warehouse/stock-opname";
        rerender();

        expect(myTasksService.count).not.toHaveBeenCalled();
        route.pathname = "/warehouse";
    });
});

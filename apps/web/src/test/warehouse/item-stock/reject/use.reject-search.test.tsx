/** @vitest-environment jsdom */
import { act, renderHook } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { useRejectSearch } from "@/features/warehouse/item-stock/reject/use.reject-search";

const router = vi.hoisted(() => ({ navigate: vi.fn() }));
vi.mock("@tanstack/react-router", async (original) => ({
    ...(await original<object>()),
    useSearch: () => ({ page: 3, take: 25, sortBy: "created_at", sortOrder: "desc", search: "old" }),
    useNavigate: () => router.navigate,
}));

it("debounces search and resets the page in the URL", () => {
    vi.useFakeTimers();
    const { result, unmount } = renderHook(() => useRejectSearch());
    act(() => result.current.input.setValue("  new  "));
    expect(router.navigate).not.toHaveBeenCalled();
    act(() => vi.advanceTimersByTime(500));
    expect(router.navigate).toHaveBeenCalledOnce();
    const updater = router.navigate.mock.calls[0][0].search;
    expect(updater({ page: 3, take: 25, sortBy: "created_at", sortOrder: "desc", search: "old" })).toMatchObject({ page: 1, search: "new" });
    unmount();
    vi.useRealTimers();
});

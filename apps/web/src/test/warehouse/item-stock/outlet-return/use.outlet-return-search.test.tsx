/** @vitest-environment jsdom */
import { act, renderHook } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { useOutletReturnSearch } from "@/features/warehouse/item-stock/outlet-return/use.outlet-return-search";

const router = vi.hoisted(() => ({ navigate: vi.fn() }));
vi.mock("@tanstack/react-router", async (original) => ({
    ...(await original<object>()),
    useSearch: () => ({ page: 3, take: 25, search: "old" }),
    useNavigate: () => router.navigate,
}));

it("debounces the search into the URL and resets the page", () => {
    vi.useFakeTimers();
    const { result, unmount } = renderHook(() => useOutletReturnSearch());
    act(() => result.current.input.setValue("  new  "));
    expect(router.navigate).not.toHaveBeenCalled();
    act(() => vi.advanceTimersByTime(500));
    expect(router.navigate).toHaveBeenCalledOnce();
    const updater = router.navigate.mock.calls[0][0].search;
    expect(updater({ page: 3, take: 25, search: "old" })).toMatchObject({ page: 1, search: "new" });
    unmount();
    vi.useRealTimers();
});

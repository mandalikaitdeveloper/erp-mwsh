/** @vitest-environment jsdom */
import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
const router = vi.hoisted(() => ({ search: {} as Record<string, unknown>, navigate: vi.fn() }));
vi.mock("@/features/forecast/components/forecast-filter-dialog", () => ({
    ForecastFilterDialog: () => null,
}));
vi.mock("@tanstack/react-router", () => ({ useSearch: () => router.search, useNavigate: () => router.navigate }));
import { useGroupTableState, useHistoryTableState } from "@/features/forecast/settings/use.settings";
import { useForecastOthersTableState } from "@/features/forecast/others/use.others";
import { useForecastTableState } from "@/features/forecast/use.forecast";
const cases: { name: string; key: string; hook: () => { search: string; setSearch: (value: string) => void } }[] = [
    { name: "General", key: "search", hook: useForecastTableState },
    { name: "Others", key: "search", hook: useForecastOthersTableState },
    { name: "Groups", key: "search", hook: useGroupTableState },
    { name: "History", key: "actor", hook: () => { const state = useHistoryTableState(); return { ...state, search: state.actor, setSearch: state.setActor }; } },
];
beforeEach(() => { vi.useFakeTimers(); router.navigate.mockReset(); });
afterEach(() => vi.useRealTimers());
describe.each(cases)("$name URL navigation", ({ key, hook }) => {
    test("preserves page 3 on mount and refresh without navigating", () => {
        router.search = { page: 3, [key]: "A", action: "UPDATE" };
        const { rerender } = renderHook(hook);
        act(() => vi.advanceTimersByTime(600)); rerender();
        expect(router.navigate).not.toHaveBeenCalled();
    });
    test("resets page once after a real input change and preserves filters", () => {
        router.search = { page: 3, [key]: "A", action: "UPDATE" };
        router.navigate.mockImplementation(({ search }: { search: (prev: Record<string, unknown>) => Record<string, unknown> }) => { router.search = search(router.search); });
        const { result, rerender } = renderHook(hook);
        act(() => result.current.setSearch("typed"));
        act(() => vi.advanceTimersByTime(499)); expect(router.navigate).not.toHaveBeenCalled();
        act(() => vi.advanceTimersByTime(1)); rerender(); act(() => vi.advanceTimersByTime(600));
        expect(router.search).toMatchObject({ [key]: "typed", page: 1, action: "UPDATE" });
        expect(router.navigate).toHaveBeenCalledTimes(1);
    });
    test("typing immediately after external navigation never echoes the old debounce", () => {
        router.search = { page: 3, [key]: "A", action: "UPDATE" };
        router.navigate.mockImplementation(({ search }: { search: (prev: Record<string, unknown>) => Record<string, unknown> }) => { router.search = search(router.search); });
        const { result, rerender } = renderHook(hook);
        router.search = { page: 4, [key]: "B", action: "UPDATE" }; rerender();
        act(() => result.current.setSearch("C"));
        act(() => vi.advanceTimersByTime(499)); expect(router.navigate).not.toHaveBeenCalled();
        act(() => vi.advanceTimersByTime(1)); rerender();
        expect(router.search).toMatchObject({ [key]: "C", page: 1, action: "UPDATE" });
        expect(router.navigate).toHaveBeenCalledOnce();
    });

    test("external navigation cancels pending typing, clears URL, and accepts new typing", () => {
        router.search = { page: 3, [key]: "A", action: "UPDATE" };
        router.navigate.mockImplementation(({ search }: { search: (prev: Record<string, unknown>) => Record<string, unknown> }) => { router.search = search(router.search); });
        const { result, rerender } = renderHook(hook);
        act(() => result.current.setSearch("pending"));
        act(() => vi.advanceTimersByTime(100));
        router.search = { page: 4, [key]: "B", action: "UPDATE" }; rerender();
        expect(result.current.search).toBe("B"); act(() => vi.advanceTimersByTime(600)); rerender();
        expect(router.navigate).not.toHaveBeenCalled();
        router.search = { page: 5, action: "UPDATE" }; rerender(); act(() => vi.advanceTimersByTime(600));
        expect(result.current.search).toBe(""); expect(router.navigate).not.toHaveBeenCalled();
        act(() => result.current.setSearch("new")); act(() => vi.advanceTimersByTime(500)); rerender();
        expect(router.search).toMatchObject({ [key]: "new", page: 1, action: "UPDATE" });
        expect(router.navigate).toHaveBeenCalledTimes(1);
    });
});

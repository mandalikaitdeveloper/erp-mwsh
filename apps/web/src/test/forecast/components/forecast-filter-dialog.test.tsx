/** @vitest-environment jsdom */
import { describe, expect, test, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";

class ResizeObserverMock { observe() {} unobserve() {} disconnect() {} }
vi.stubGlobal("ResizeObserver", ResizeObserverMock);
vi.mock("@/features/master/fg-category/use.fg-category-picker", () => ({
    useFGCategorySelector: () => ({ options: [{ value: "edp", label: "EDP" }], isLoading: false, isError: false, refetch: vi.fn() }),
}));
vi.mock("@/features/master/size/use.size-picker", () => ({
    useSizeSelector: () => ({ options: [{ value: "100", label: "100 ml" }], isLoading: false, isError: false, refetch: vi.fn() }),
}));

import { ForecastFilterDialog, countForecastFilters } from "@/features/forecast/components/forecast-filter-dialog";

const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={new QueryClient()}>{children}</QueryClientProvider>
);

describe("ForecastFilterDialog", () => {
    test("counts only set filters", () => {
        expect(countForecastFilters({})).toBe(0);
        expect(countForecastFilters({ category_slug: "edp", size: undefined, gender: "MEN" })).toBe(2);
    });

    test("shows the active count on the trigger and resets all filters", () => {
        const onReset = vi.fn();
        render(<ForecastFilterDialog values={{ category_slug: "edp", gender: "WOMEN" }} onApply={vi.fn()} onReset={onReset} />, { wrapper });
        const trigger = screen.getByRole("button", { name: "Filter produk" });
        expect(trigger.textContent).toContain("2");
        fireEvent.click(trigger);
        fireEvent.click(screen.getByRole("button", { name: /Reset Semua/ }));
        expect(onReset).toHaveBeenCalledTimes(1);
    });

    test("applies the draft only on Terapkan", () => {
        const onApply = vi.fn();
        render(<ForecastFilterDialog values={{}} onApply={onApply} onReset={vi.fn()} />, { wrapper });
        fireEvent.click(screen.getByRole("button", { name: "Filter produk" }));
        expect(screen.getByRole("dialog")).toBeDefined();
        fireEvent.click(screen.getByRole("button", { name: /Terapkan/ }));
        expect(onApply).toHaveBeenCalledWith({});
    });
});

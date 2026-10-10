// @vitest-environment jsdom
import { expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useState, type ReactNode } from "react";
vi.mock("@/features/master/fg-category/use.fg-category-picker", () => ({ useFGCategorySelector: () => ({ data: { items: [] } }) }));
vi.mock("@/features/outlet/use.outlet-picker", () => ({ useOutletSelector: () => ({ options: [] }) }));
vi.mock("@/components/auth/can", () => ({ Can: ({ children }: { children: ReactNode }) => children }));
vi.mock("@/components/providers/page-title", () => ({ usePageTitle: vi.fn() }));
vi.mock("@/features/outlet/safety-stock/use.safety-stock", () => ({ useOutletSafetyStockDetail: () => ({ isPending: false, isError: false, isFetching: false }), useOutletSafetyStockSummary: () => ({ isPending: false, isError: false, isFetching: false }) }));
import { SafetyStockScopePanel } from "@/features/outlet/safety-stock/components/scope-panel";
import { normalizeSafetyStockSearch } from "@/features/outlet/safety-stock/safety-stock-state";
import { DEFAULT_SAFETY_STOCK_PREFS, writePreferences } from "@/features/outlet/safety-stock/safety-stock-preferences";
import { OutletSafetyStockPage } from "@/features/outlet/safety-stock/components";
it("search applies automatically and a URL reset clears the visible draft", async () => {
    const query = normalizeSafetyStockSearch({}, DEFAULT_SAFETY_STOCK_PREFS);
    const onChange = vi.fn();
    const props = { query, onChange, onReset: vi.fn(), summary: true };
    const view = render(<SafetyStockScopePanel {...props} />);
    const search = screen.getByLabelText("Cari produk FG");
    fireEvent.change(search, { target: { value: "Parfum" } });
    expect(onChange).not.toHaveBeenCalled();
    await waitFor(() => expect(onChange).toHaveBeenCalledWith({ search: "Parfum" }));
    view.rerender(<SafetyStockScopePanel {...props} query={{ ...query, search: "Parfum" }} />);
    view.rerender(<SafetyStockScopePanel {...props} query={query} />);
    await waitFor(() => expect((search as HTMLInputElement).value).toBe(""));
    fireEvent.click(screen.getByRole("button", { name: "Filter lanjutan" }));
    expect(screen.queryByLabelText(/Kode Outlet/)).toBeNull();
});
it("reset does not restore categories from the previously loaded preferences", async () => {
    writePreferences({ ...DEFAULT_SAFETY_STOCK_PREFS, status: [...DEFAULT_SAFETY_STOCK_PREFS.status], category_slug: ["old-category"] });
    function Page() {
        const [search, setSearch] = useState<Record<string, string>>({ month: "2", year: "2025", service_level: "80", status: "ACTIVE,FAVOURITE", include_others: "true", page: "1", take: "50", order: "asc" });
        return <OutletSafetyStockPage search={search} navigate={setSearch} />;
    }
    render(<Page />);
    fireEvent.click(await screen.findByRole("button", { name: "Filter lanjutan" }));
    expect(screen.getByRole("button", { name: "1 kategori" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Reset ke Default" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Semua Kategori" })).toBeTruthy());
});

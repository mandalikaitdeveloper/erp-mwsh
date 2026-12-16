// @vitest-environment jsdom
import { expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useState, type ReactNode } from "react";
const itemCategories = vi.hoisted(() => ({ useItemCategories: vi.fn((_search?: string) => ({ data: [{ id: 1, slug: "parfum", name: "Parfum" }, { id: 2, slug: "hampers-lebaran", name: "Hampers Lebaran" }] })) }));
vi.mock("@/features/item/category/use-item-categories", () => itemCategories);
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
it("the status select shows ACTIVE by default and lists the item statuses with the item labels (AC7)", async () => {
    Element.prototype.hasPointerCapture ??= () => false;
    Element.prototype.scrollIntoView ??= () => {};
    const query = normalizeSafetyStockSearch({}, DEFAULT_SAFETY_STOCK_PREFS);
    const onChange = vi.fn();
    render(<SafetyStockScopePanel query={query} onChange={onChange} onReset={vi.fn()} summary />);
    const trigger = screen.getByRole("combobox", { name: "Status FG" });
    expect(trigger.textContent).toContain("Active");
    fireEvent.keyDown(trigger, { key: "ArrowDown" });
    const options = (await screen.findAllByRole("option")).map((option) => option.textContent);
    expect(options).toEqual(["Semua Status", "Active", "New Launching", "Discontinue"]);
    expect(options.join("|")).not.toMatch(/Favourite|Pending|Aktif/);
    fireEvent.click(screen.getByRole("option", { name: "Discontinue" }));
    expect(onChange).toHaveBeenCalledWith({ status: ["DISCONTINUE"] });
});
it("the category combobox lists item categories from useItemCategories and sends the typed search (AC9)", async () => {
    // reason: jsdom has no ResizeObserver; cmdk reads it on mount.
    globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} };
    Element.prototype.scrollIntoView ??= () => {};
    const query = normalizeSafetyStockSearch({}, DEFAULT_SAFETY_STOCK_PREFS);
    const onChange = vi.fn();
    render(<SafetyStockScopePanel query={query} onChange={onChange} onReset={vi.fn()} summary />);
    fireEvent.click(screen.getByRole("button", { name: "Filter lanjutan" }));
    fireEvent.click(screen.getByRole("button", { name: "Semua Kategori" }));
    expect(await screen.findByText("Parfum")).toBeTruthy();
    expect(screen.getByText("Hampers Lebaran")).toBeTruthy();
    fireEvent.click(screen.getByText("Parfum"));
    expect(onChange).toHaveBeenCalledWith({ category_slug: ["parfum"] });
    fireEvent.change(screen.getByPlaceholderText("Cari kategori..."), { target: { value: "ham" } });
    await waitFor(() => expect(itemCategories.useItemCategories).toHaveBeenLastCalledWith("ham"));
});
it("reset does not restore categories from the previously loaded preferences", async () => {
    writePreferences({ ...DEFAULT_SAFETY_STOCK_PREFS, status: [...DEFAULT_SAFETY_STOCK_PREFS.status], category_slug: ["old-category"] });
    function Page() {
        const [search, setSearch] = useState<Record<string, string>>({ month: "2", year: "2025", service_level: "80", status: "ACTIVE", include_others: "true", page: "1", take: "50", order: "asc" });
        return <OutletSafetyStockPage search={search} navigate={setSearch} />;
    }
    render(<Page />);
    fireEvent.click(await screen.findByRole("button", { name: "Filter lanjutan" }));
    expect(screen.getByRole("button", { name: "1 kategori" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Reset ke Default" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Semua Kategori" })).toBeTruthy());
});

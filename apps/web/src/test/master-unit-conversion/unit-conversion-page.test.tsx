/** @vitest-environment jsdom */
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { expect, it, vi } from "vitest";
const state = vi.hoisted(() => ({ search: { tab: "unit" as "unit" | "conversion", search: "KG", conversion_search: "" }, navigate: vi.fn(), openCallbacks: [] as Array<(id?: number) => void> }));
vi.mock("@tanstack/react-router", () => ({ useNavigate: () => state.navigate, useSearch: () => state.search }));
vi.mock("@/components/providers/page-title", () => ({ usePageTitle: vi.fn() }));
vi.mock("@/components/auth/can", () => ({ Can: ({ children }: { children: React.ReactNode }) => children }));
vi.mock("@/features/master/unit/use.unit", () => ({
    useInventoryUnitTableState: () => ({ queryParams: {}, search: "KG", setSearch: vi.fn(), onSort: vi.fn(), setPage: vi.fn(), setPageSize: vi.fn() }),
    useInventoryUnitQuery: () => ({ data: [], meta: { total: 0 }, isLoading: false, isFetching: false }),
    useActionInventoryUnit: () => ({ deleteUnit: { mutate: vi.fn() } }),
}));
vi.mock("@/features/master/unit/components/table/columns", () => ({ UnitColumns: () => [] }));
vi.mock("@/features/master/unit/components/unit-form-dialog", () => ({ UnitFormDialog: () => null }));
vi.mock("@/components/ui/table/data", () => ({ DataTable: () => null }));
vi.mock("@/features/master/unit-conversion/components/unit-conversion-sheet", () => ({ UnitConversionSheet: () => null }));
vi.mock("@/features/master/unit-conversion/components/unit-conversion-list", () => ({ UnitConversionList: ({ search, searchInput, onSearch, onOpen }: { search: string; searchInput: string; onSearch: (value: string) => void; onOpen: (id?: number) => void }) => { state.openCallbacks.push(onOpen); return <input aria-label="Cari konversi" data-committed={search} value={searchInput} onChange={(e) => onSearch(e.target.value)} />; } }));
import { UnitList } from "@/features/master/unit/components";
it("switches the header and navigates the conversion tab without clearing unit search", () => {
    state.search.tab = "unit";
    const view = render(<UnitList />);
    expect(screen.getByRole("button", { name: "Tambah Satuan" })).toBeTruthy();
    fireEvent.mouseDown(screen.getByRole("tab", { name: "Konversi" }), { button: 0 });
    const call = state.navigate.mock.calls.at(-1)?.[0];
    expect(call.search({ search: "KG" })).toMatchObject({ tab: "conversion", search: "KG" });
    state.search.tab = "conversion";
    view.rerender(<UnitList />);
    expect(screen.getByRole("button", { name: "Tambah Konversi" })).toBeTruthy();
});
it("debounces conversion search without changing unit search", async () => {
    state.search.tab = "conversion";
    state.navigate.mockClear();
    render(<UnitList />);
    fireEvent.change(screen.getByLabelText("Cari konversi"), { target: { value: "PACK" } });
    expect(state.navigate).not.toHaveBeenCalled();
    await waitFor(() => expect(state.navigate).toHaveBeenCalled(), { timeout: 2000 });
    const call = state.navigate.mock.calls.at(-1)?.[0];
    expect(call.search({ search: "KG" })).toMatchObject({ search: "KG", conversion_search: "PACK" });
});

it("keeps the open callback stable across a page render", () => {
    state.search.tab = "conversion";
    state.openCallbacks.length = 0;
    const view = render(<UnitList />);
    const first = state.openCallbacks.at(-1);
    view.rerender(<UnitList />);
    expect(state.openCallbacks.at(-1)).toBe(first);
});

it("keeps the committed search unchanged while text is typed or pasted", () => {
    state.search.tab = "conversion";
    state.search.conversion_search = "";
    render(<UnitList />);
    const input = screen.getByLabelText("Cari konversi");
    fireEvent.change(input, { target: { value: "abc" } });
    expect(input.getAttribute("data-committed")).toBe("");
    fireEvent.change(input, { target: { value: "x".repeat(150) } });
    expect(input.getAttribute("data-committed")).toBe("");
});

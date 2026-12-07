/** @vitest-environment jsdom */
import { fireEvent, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createStore, Provider } from "jotai";
import { expect, it, vi } from "vitest";

const table = vi.hoisted(() => ({ setSearch: vi.fn() }));

vi.mock("@/features/master/unit/unit.service", () => ({ deleteUnit: vi.fn() }));
vi.mock("@/features/master/unit/use.unit", async (importOriginal) => ({
    ...await importOriginal<typeof import("@/features/master/unit/use.unit")>(),
    useInventoryUnitTableState: () => ({ queryParams: {}, search: "", setSearch: table.setSearch, onSort: vi.fn(), setPage: vi.fn(), setPageSize: vi.fn() }),
    useInventoryUnitQuery: () => ({ data: [], meta: { total: 0 }, isLoading: false, isFetching: false }),
}));
vi.mock("@tanstack/react-router", () => ({ useNavigate: () => vi.fn(), useSearch: () => ({ tab: "unit" }) }));
vi.mock("@/components/providers/page-title", () => ({ usePageTitle: vi.fn() }));
vi.mock("@/components/auth/can", () => ({ Can: ({ children }: { children: React.ReactNode }) => children }));
vi.mock("@/features/master/unit-conversion/components/unit-conversion-list", () => ({ UnitConversionList: () => null }));
vi.mock("@/features/master/unit-conversion/components/unit-conversion-sheet", () => ({ UnitConversionSheet: () => null }));
vi.mock("@/features/master/unit/components/unit-form-dialog", () => ({
    UnitFormDialog: ({ onCheckData }: { onCheckData: (name: string) => void }) => <button type="button" onClick={() => onCheckData("Box")}>Periksa Data</button>,
}));
import { UnitList } from "@/features/master/unit/components";

it("puts the sent name in the list search when the form asks to check the data (AC11 b)", () => {
    render(<Provider store={createStore()}><QueryClientProvider client={new QueryClient()}><UnitList /></QueryClientProvider></Provider>);

    fireEvent.click(screen.getByRole("button", { name: "Periksa Data" }));

    expect(table.setSearch).toHaveBeenCalledWith("Box");
});

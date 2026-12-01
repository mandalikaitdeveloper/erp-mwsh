/** @vitest-environment jsdom */
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createStore, Provider } from "jotai";
import { expect, it, vi } from "vitest";
import { errorAtom } from "@/shared/store";

vi.mock("@/features/master/unit/unit.service", () => ({ deleteUnit: vi.fn() }));
vi.mock("@/features/master/unit/use.unit", async (importOriginal) => ({
    ...await importOriginal<typeof import("@/features/master/unit/use.unit")>(),
    useInventoryUnitTableState: () => ({ queryParams: {}, search: "", setSearch: vi.fn(), onSort: vi.fn(), setPage: vi.fn(), setPageSize: vi.fn() }),
    useInventoryUnitQuery: () => ({ data: [{ id: 1, name: "ROLL", slug: "roll" }], meta: { total: 1 }, isLoading: false, isFetching: false }),
}));
vi.mock("@tanstack/react-router", () => ({ useNavigate: () => vi.fn(), useSearch: () => ({ tab: "unit" }) }));
vi.mock("@/components/providers/page-title", () => ({ usePageTitle: vi.fn() }));
vi.mock("@/components/auth/can", () => ({ Can: ({ children }: { children: React.ReactNode }) => children }));
vi.mock("@/features/master/unit/components/unit-form-dialog", () => ({ UnitFormDialog: () => null }));
vi.mock("@/features/master/unit-conversion/components/unit-conversion-list", () => ({ UnitConversionList: () => null }));
import * as service from "@/features/master/unit/unit.service";
import { UnitList } from "@/features/master/unit/components";

it("shows the server message when a unit is in use", async () => {
    vi.mocked(service.deleteUnit).mockRejectedValueOnce(new Error("Satuan masih digunakan oleh item"));
    const store = createStore();
    const client = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
    render(<Provider store={store}><QueryClientProvider client={client}><UnitList /></QueryClientProvider></Provider>);
    fireEvent.click(screen.getByRole("button", { name: "Hapus" }));
    fireEvent.click(screen.getByRole("button", { name: "Ya, Hapus" }));
    await waitFor(() => expect(store.get(errorAtom).message).toBe("Satuan masih digunakan oleh item"));
    expect(screen.getByText("ROLL")).toBeTruthy();
});

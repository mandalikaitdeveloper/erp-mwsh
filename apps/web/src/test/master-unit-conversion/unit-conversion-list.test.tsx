/** @vitest-environment jsdom */
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createStore, Provider } from "jotai";
import { errorAtom } from "@/shared/store";
const state = vi.hoisted(() => ({ fetchNextPage: vi.fn(), refetch: vi.fn(), isError: false, permissions: true, items: [] as Array<{ id: number; name: string; base_unit: { id: number; name: string }; unit_count: number; item_count: number; updated_at: Date }> }));
vi.mock("@/features/master/unit-conversion/unit-conversion.service", () => ({ deleteUnitConversion: vi.fn() }));
vi.mock("@/features/master/unit-conversion/use.unit-conversion", async (importOriginal) => ({
    ...await importOriginal<typeof import("@/features/master/unit-conversion/use.unit-conversion")>(),
    useUnitConversionList: () => ({ data: { pages: [{ items: state.items, total: 60 }] }, isLoading: false, isError: state.isError, refetch: state.refetch, hasNextPage: true, isFetchingNextPage: false, fetchNextPage: state.fetchNextPage }),
}));
vi.mock("@/components/auth/can", () => ({ Can: ({ children }: { children: React.ReactNode }) => state.permissions ? children : null }));
vi.mock("@/features/auth/use.permissions", () => ({ usePermissions: () => ({ has: () => state.permissions }) }));
import { UnitConversionList } from "@/features/master/unit-conversion/components/unit-conversion-list";
import * as service from "@/features/master/unit-conversion/unit-conversion.service";

function renderList(search = "", onSearch = vi.fn()) {
    const store = createStore();
    const client = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
    render(<Provider store={store}><QueryClientProvider client={client}><UnitConversionList search={search} onSearch={onSearch} onOpen={vi.fn()} /></QueryClientProvider></Provider>);
    return store;
}

beforeEach(() => { state.items = []; state.isError = false; state.permissions = true; state.fetchNextPage.mockClear(); state.refetch.mockClear(); });
it("shows the empty conversion state", () => {
    renderList();
    expect(screen.getByText("Belum ada konversi satuan.")).toBeTruthy();
});

it("loads the next page and sends search changes to the URL owner", () => {
    state.items = [{ id: 1, name: "Absorb", base_unit: { id: 2, name: "KG" }, unit_count: 2, item_count: 0, updated_at: new Date() }];
    const onSearch = vi.fn();
    renderList("", onSearch);
    fireEvent.change(screen.getByPlaceholderText("Cari nama konversi..."), { target: { value: "absorb" } });
    expect(onSearch).toHaveBeenCalledWith("absorb");
    fireEvent.click(screen.getByRole("button", { name: "Muat lagi" }));
    expect(state.fetchNextPage).toHaveBeenCalled();
});

it("shows the search empty state", () => {
    renderList("absorb");
    expect(screen.getByText("Konversi tidak ditemukan.")).toBeTruthy();
});

it("keeps the row and shows the server message when deletion is rejected", async () => {
    state.items = [{ id: 1, name: "Absorb", base_unit: { id: 2, name: "KG" }, unit_count: 2, item_count: 1, updated_at: new Date() }];
    vi.mocked(service.deleteUnitConversion).mockRejectedValueOnce(new Error("Konversi masih digunakan oleh item"));
    const store = renderList();
    fireEvent.click(screen.getByRole("button", { name: "Hapus" }));
    fireEvent.click(screen.getAllByRole("button", { name: "Hapus" }).at(-1)!);
    await waitFor(() => expect(store.get(errorAtom).message).toBe("Konversi masih digunakan oleh item"));
    expect(screen.getByText("Absorb")).toBeTruthy();
});

it("hides the empty-state create action without create permission", () => {
    state.permissions = false;
    renderList();
    expect(screen.queryByRole("button", { name: "Tambah Konversi" })).toBeNull();
});

it("shows Lihat and hides Hapus without write permissions", () => {
    state.permissions = false;
    state.items = [{ id: 1, name: "Absorb", base_unit: { id: 2, name: "KG" }, unit_count: 2, item_count: 0, updated_at: new Date() }];
    renderList();
    expect(screen.getByRole("button", { name: "Lihat" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Hapus" })).toBeNull();
});

it("offers an outline action in the empty state", () => {
    renderList();
    expect(screen.getByRole("button", { name: "Tambah Konversi" }).classList.contains("border-border")).toBe(true);
});

it("retries a list error", () => {
    state.isError = true;
    renderList();
    fireEvent.click(screen.getByRole("button", { name: "Coba lagi" }));
    expect(state.refetch).toHaveBeenCalled();
});

it("shows Ubah when the user holds update permission", () => {
    state.items = [{ id: 1, name: "Absorb", base_unit: { id: 2, name: "KG" }, unit_count: 2, item_count: 0, updated_at: new Date() }];
    renderList();
    expect(screen.getByRole("button", { name: "Ubah" })).toBeTruthy();
});

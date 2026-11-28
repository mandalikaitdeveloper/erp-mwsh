// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { expect, test, vi } from "vitest";
import { ApiClientError } from "@/lib/api";
import { OutletSupplyDialog } from "@/features/warehouse/outlet-supply/components/outlet-supply-dialog";
import { useFormWarehouseOutletSupply, useOutletSupplyOptions } from "@/features/warehouse/outlet-supply/use.outlet-supply";
import type { ResponseWarehouseDTO } from "@erp/shared/warehouse/warehouse.schema";

vi.mock("@/features/warehouse/outlet-supply/use.outlet-supply", () => ({
    useFormWarehouseOutletSupply: vi.fn(),
    useOutletSupplyOptions: vi.fn(),
}));

vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
Element.prototype.scrollIntoView ??= () => {};

// The Warehouse Pusat SBY already supplies Outlet Satu (1).
const warehouse = {
    slug: "gfg-sby", name: "Pusat SBY", type: ["FINISH_GOODS"], stock_role: "STANDARD", opname_tolerance_pct: 0, address: null,
    latitude: null, longitude: null, updated_by: null, created_at: new Date(), updated_at: new Date(), deleted_at: null,
    outlets: [{ slug: "outlet-1", name: "Outlet Satu", code: "O1", type: "RETAIL", priority: 1 }],
} as unknown as ResponseWarehouseDTO; // reason: mock plumbing; only the fields the dialog reads

// Active Outlets from GET /outlet?take=500. Only the fields the dialog reads.
const outletOption = (slug: string, name: string) => ({ slug, name, code: slug.toUpperCase(), type: "RETAIL", deleted_at: null });
const options = [outletOption("outlet-1", "Outlet Satu"), outletOption("outlet-2", "Outlet Dua")];

function renderDialog(mutateAsync: ReturnType<typeof vi.fn>, onOpenChange = vi.fn(), optionsState: { items: unknown[]; isPending: boolean; isError: boolean } = { items: options, isPending: false, isError: false }, target: ResponseWarehouseDTO = warehouse) {
    vi.mocked(useOutletSupplyOptions).mockReturnValue({
        data: { items: optionsState.items, total: optionsState.items.length, page: 1, take: 500 },
        isPending: optionsState.isPending,
        isError: optionsState.isError,
        isLoading: optionsState.isPending,
        refetch: vi.fn(),
    } as never); // reason: mock plumbing for the query result
    vi.mocked(useFormWarehouseOutletSupply).mockReturnValue({ mutateAsync, isPending: false } as never); // reason: mock plumbing
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
    const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
    return render(<OutletSupplyDialog open warehouse={target} onOpenChange={onOpenChange} />, { wrapper });
}

test("AC10: saves the full Outlet set with the added Outlet, and keeps the current Outlet", async () => {
    const mutateAsync = vi.fn().mockResolvedValue({ slug: "gfg-sby" });
    const onOpenChange = vi.fn();
    renderDialog(mutateAsync, onOpenChange);

    expect(await screen.findByText("Outlet Satu")).toBeDefined();
    fireEvent.click(screen.getByRole("combobox"));
    fireEvent.click(await screen.findByRole("option", { name: /Outlet Dua/ }));
    fireEvent.keyDown(document, { key: "Escape" });
    fireEvent.click(screen.getByRole("button", { name: "Simpan" }));

    await waitFor(() => expect(mutateAsync).toHaveBeenCalledWith({ outlet_slugs: ["outlet-1", "outlet-2"] }));
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
});

test("AC11: a 400 WAREHOUSE_OUTLET_SUPPLY_INVALID shows its message at the Outlet field and keeps the dialog open", async () => {
    const message = "Outlet Satu hanya disuplai gudang ini. Tambahkan gudang lain di form Outlet dulu.";
    const mutateAsync = vi.fn().mockRejectedValue(new ApiClientError(400, message, { code: "WAREHOUSE_OUTLET_SUPPLY_INVALID", message }));
    const onOpenChange = vi.fn();
    renderDialog(mutateAsync, onOpenChange);

    fireEvent.click(await screen.findByRole("button", { name: "Simpan" }));

    expect(await screen.findByText(message)).toBeDefined();
    expect(onOpenChange).not.toHaveBeenCalledWith(false);
});

test("shows the helper text and the loading state while the Outlet options load", async () => {
    // No Outlet is linked yet, so the placeholder shows (a linked Outlet would show as its chip).
    renderDialog(vi.fn(), vi.fn(), { items: [], isPending: true, isError: false }, { ...warehouse, outlets: [] });

    expect(screen.getByText("Outlet baru memakai gudang ini sebagai prioritas terakhir. Urutan prioritas diatur di form Outlet.")).toBeDefined();
    expect(screen.getByText("Memuat...")).toBeDefined();
    expect(screen.getByRole("combobox").hasAttribute("disabled")).toBe(true);
});

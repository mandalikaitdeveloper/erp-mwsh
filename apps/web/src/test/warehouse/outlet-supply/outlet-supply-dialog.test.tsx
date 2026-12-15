// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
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
    latitude: null, longitude: null, updated_by: null, created_at: new Date(), updated_at: new Date(), deleted_at: null, main_kind: null,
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

    expect(within(await screen.findByRole("list", { name: "Outlet terpilih" })).getByText("Outlet Satu")).toBeDefined();
    fireEvent.click(screen.getByRole("combobox"));
    fireEvent.click(await screen.findByRole("option", { name: /Outlet Dua/ }));
    fireEvent.keyDown(document, { key: "Escape" });
    fireEvent.click(screen.getByRole("button", { name: "Simpan" }));

    await waitFor(() => expect(mutateAsync).toHaveBeenCalledWith({ outlet_slugs: ["outlet-1", "outlet-2"], primary_outlet_slugs: [] }));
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

// Cibubur (gfg-cbb) supplies Outlet Dua (O2) at priority 3, as in AC33.
const cibubur = {
    ...warehouse,
    slug: "gfg-cbb",
    name: "Cibubur",
    outlets: [{ slug: "outlet-2", name: "Outlet Dua", code: "O2", type: "RETAIL", priority: 3 }],
} as unknown as ResponseWarehouseDTO; // reason: mock plumbing; only the fields the dialog reads

test("shows the helper text and the loading state while the Outlet options load", async () => {
    // No Outlet is linked yet, so the placeholder shows (a linked Outlet would show as its chip).
    renderDialog(vi.fn(), vi.fn(), { items: [], isPending: true, isError: false }, { ...warehouse, outlets: [] });

    expect(screen.getByText("Outlet baru memakai gudang ini sebagai prioritas terakhir. Pilih Jadikan utama agar gudang ini menjadi prioritas 1 outlet itu.")).toBeDefined();
    expect(screen.getByText("Memuat...")).toBeDefined();
    expect(screen.getByRole("combobox").hasAttribute("disabled")).toBe(true);
});

test("AC33: Jadikan utama on O2 sends O2 in primary_outlet_slugs and marks it Akan jadi utama", async () => {
    const mutateAsync = vi.fn().mockResolvedValue({ slug: "gfg-cbb" });
    renderDialog(mutateAsync, vi.fn(), { items: options, isPending: false, isError: false }, cibubur);

    const rows = within(await screen.findByRole("list", { name: "Outlet terpilih" }));
    fireEvent.click(rows.getByRole("button", { name: "Jadikan utama Outlet Dua" }));

    expect(rows.getByText("Akan jadi utama")).toBeDefined();
    expect(rows.queryByRole("button", { name: "Jadikan utama Outlet Dua" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Simpan" }));
    await waitFor(() => expect(mutateAsync).toHaveBeenCalledWith({ outlet_slugs: ["outlet-2"], primary_outlet_slugs: ["outlet-2"] }));
});

test("AC33: Jadikan utama is hidden for an Outlet already at priority 1", async () => {
    renderDialog(vi.fn());

    const rows = within(await screen.findByRole("list", { name: "Outlet terpilih" }));
    expect(rows.getByText("Prioritas 1")).toBeDefined();
    expect(rows.queryByRole("button", { name: /Jadikan utama/ })).toBeNull();
});

test("Q4: the Jadikan utama button names its Outlet for assistive technology", async () => {
    renderDialog(vi.fn(), vi.fn(), { items: options, isPending: false, isError: false }, cibubur);

    const rows = within(await screen.findByRole("list", { name: "Outlet terpilih" }));
    expect(rows.getByRole("button", { name: "Jadikan utama Outlet Dua" })).toBeDefined();
});

test("Q6: the Outlet list scrolls in its own container and the field error stays above it", async () => {
    const message = "Outlet Satu hanya disuplai gudang ini. Tambahkan gudang lain di form Outlet dulu.";
    const mutateAsync = vi.fn().mockRejectedValue(new ApiClientError(400, message, { code: "WAREHOUSE_OUTLET_SUPPLY_INVALID", message }));
    // 20 Outlets selected: the list must not grow past the viewport.
    const manyOutlets = Array.from({ length: 20 }, (_, index) => outletOption(`outlet-${index + 1}`, `Outlet ${index + 1}`));
    const manyWarehouse = {
        ...warehouse,
        outlets: manyOutlets.map((outlet, index) => ({ slug: outlet.slug, name: outlet.name, code: outlet.code, type: "RETAIL", priority: index + 1 })),
    } as unknown as ResponseWarehouseDTO; // reason: mock plumbing; only the fields the dialog reads
    renderDialog(mutateAsync, vi.fn(), { items: manyOutlets, isPending: false, isError: false }, manyWarehouse);

    const list = await screen.findByRole("list", { name: "Outlet terpilih" });
    expect(list.className).toContain("overflow-y-auto");
    expect(list.className).toContain("max-h-");

    fireEvent.click(screen.getByRole("button", { name: "Simpan" }));
    const error = await screen.findByText(message);
    expect(error.compareDocumentPosition(list) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
});

test("AC33: a second click on Akan jadi utama clears the mark, and Simpan sends an empty primary set", async () => {
    const mutateAsync = vi.fn().mockResolvedValue({ slug: "gfg-cbb" });
    renderDialog(mutateAsync, vi.fn(), { items: options, isPending: false, isError: false }, cibubur);

    const rows = within(await screen.findByRole("list", { name: "Outlet terpilih" }));
    fireEvent.click(rows.getByRole("button", { name: "Jadikan utama Outlet Dua" }));
    fireEvent.click(rows.getByRole("button", { name: "Batalkan Jadikan utama Outlet Dua" }));

    expect(rows.queryByRole("button", { name: "Batalkan Jadikan utama Outlet Dua" })).toBeNull();
    expect(rows.getByRole("button", { name: "Jadikan utama Outlet Dua" })).toBeDefined();
    fireEvent.click(screen.getByRole("button", { name: "Simpan" }));
    await waitFor(() => expect(mutateAsync).toHaveBeenCalledWith({ outlet_slugs: ["outlet-2"], primary_outlet_slugs: [] }));
});

test("AC33: removing O2 from the selection clears its mark, so a new selection shows Jadikan utama again", async () => {
    const mutateAsync = vi.fn().mockResolvedValue({ slug: "gfg-cbb" });
    renderDialog(mutateAsync, vi.fn(), { items: options, isPending: false, isError: false }, cibubur);

    let rows = within(await screen.findByRole("list", { name: "Outlet terpilih" }));
    fireEvent.click(rows.getByRole("button", { name: "Jadikan utama Outlet Dua" }));
    expect(rows.getByText("Akan jadi utama")).toBeDefined();

    // Deselect O2, then select it again: the mark must not come back.
    fireEvent.click(screen.getByRole("combobox"));
    fireEvent.click(await screen.findByRole("option", { name: /Outlet Dua/ }));
    fireEvent.click(await screen.findByRole("option", { name: /Outlet Dua/ }));
    fireEvent.keyDown(document, { key: "Escape" });

    rows = within(await screen.findByRole("list", { name: "Outlet terpilih" }));
    expect(rows.queryByText("Akan jadi utama")).toBeNull();
    expect(rows.getByRole("button", { name: "Jadikan utama Outlet Dua" })).toBeDefined();
    fireEvent.click(screen.getByRole("button", { name: "Simpan" }));
    await waitFor(() => expect(mutateAsync).toHaveBeenCalledWith({ outlet_slugs: ["outlet-2"], primary_outlet_slugs: [] }));
});

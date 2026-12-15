// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { expect, test, vi } from "vitest";
import { ApiClientError } from "@/lib/api";
import { WarehouseSupplyDialog } from "@/features/warehouse/components/warehouse-supply-dialog";
import { useWarehouseForm, useWarehouseSupplyOptions } from "@/features/warehouse/use.warehouse";
import type { ResponseWarehouseDTO } from "@erp/shared/warehouse/warehouse.schema";
import type { WarehouseListResult } from "@/features/warehouse/warehouse.service";

vi.mock("@/features/warehouse/use.warehouse", async () => {
    const actual = await vi.importActual<typeof import("@/features/warehouse/use.warehouse")>("@/features/warehouse/use.warehouse");
    return { ...actual, useWarehouseForm: vi.fn(), useWarehouseSupplyOptions: vi.fn((enabled: boolean) => ({ ...supplyOptions.result, isLoading: enabled && supplyOptions.result.isPending })) };
});

vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
Element.prototype.scrollIntoView ??= () => {};

const current: ResponseWarehouseDTO = {
    slug: "warehouse-a", name: "Gudang A", type: ["FINISH_GOODS"], stock_role: "STANDARD", opname_tolerance_pct: 0, address: null,
    latitude: null, longitude: null, updated_by: null, created_at: new Date(), updated_at: new Date(), deleted_at: null, main_kind: null,
};
const supplyOptions = vi.hoisted(() => ({ result: { data: undefined as WarehouseListResult | undefined, isPending: false, isError: false, refetch: () => {} } }));
const option = (slug: string, stockRole: "STANDARD" | "QC_INCOMING", type: ResponseWarehouseDTO["type"], deletedAt: Date | null = null): ResponseWarehouseDTO => ({
    ...current, slug, name: `Gudang ${slug}`, stock_role: stockRole, type, deleted_at: deletedAt,
});

function renderDialog(
    mutateAsync: ReturnType<typeof vi.fn>,
    result: { data: WarehouseListResult | undefined; isPending: boolean; isError: boolean; refetch: () => void } = { data: { items: [option("fg-b", "STANDARD", ["FINISH_GOODS"]), option("rm-b", "STANDARD", ["RAW_MATERIAL"]), option("qc-b", "QC_INCOMING", ["FINISH_GOODS"]), option("trash-b", "STANDARD", ["FINISH_GOODS"], new Date())], total: 4, page: 1, take: 500 }, isPending: false, isError: false, refetch: vi.fn() },
) {
    supplyOptions.result = result;
    vi.mocked(useWarehouseForm).mockReturnValue({ update: { mutateAsync, isPending: false }, create: { isPending: false } } as never);
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
    const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
    return render(<WarehouseSupplyDialog open warehouse={current} onOpenChange={vi.fn()} />, { wrapper });
}

test("filters options, sends only one supply field, and maps server 400 to the field", async () => {
    const mutateAsync = vi.fn().mockRejectedValue(new ApiClientError(400, "Gudang tidak valid", { code: "WAREHOUSE_SUPPLY_INVALID", message: "Gudang tidak valid" }));
    renderDialog(mutateAsync);

    fireEvent.click(await screen.findByRole("combobox"));
    expect(await screen.findByRole("option", { name: /Gudang fg-b/ })).toBeDefined();
    expect(await screen.findByRole("option", { name: /Gudang rm-b/ })).toBeDefined();
    expect(screen.queryByRole("option", { name: /Gudang qc-b|Gudang trash-b/ })).toBeNull();
    fireEvent.click(screen.getByRole("option", { name: /Gudang fg-b/ }));
    fireEvent.keyDown(document, { key: "Escape" });
    fireEvent.click(screen.getByRole("button", { name: "Simpan" }));

    await waitFor(() => expect(mutateAsync).toHaveBeenCalledWith({ slug: "warehouse-a", body: { supplies_to_warehouse_slugs: ["fg-b"] }, successMessage: "Gudang yang dipasok disimpan." }));
    expect(await screen.findByText("Gudang tidak valid")).toBeDefined();
});

test("AC20: a main Warehouse is not offered as a receiver", async () => {
    const holder = { ...option("fg-holder", "STANDARD", ["FINISH_GOODS"]), main_kind: "FINISH_GOODS" as const };
    renderDialog(vi.fn(), {
        data: { items: [option("fg-b", "STANDARD", ["FINISH_GOODS"]), holder], total: 2, page: 1, take: 500 },
        isPending: false, isError: false, refetch: vi.fn(),
    });

    fireEvent.click(await screen.findByRole("combobox"));
    expect(await screen.findByRole("option", { name: /Gudang fg-b/ })).toBeDefined();
    expect(screen.queryByRole("option", { name: /Gudang fg-holder/ })).toBeNull();
});

test("uses supply options hook and shows required helper text", async () => {
    renderDialog(vi.fn());
    expect(await screen.findByRole("combobox")).toBeDefined();
    expect(screen.getByText("Hanya gudang STANDARD yang dapat dipilih.")).toBeDefined();
    expect(useWarehouseSupplyOptions).toHaveBeenCalledWith(true);
    expect(useWarehouseForm).toHaveBeenCalled();
});

test("shows loading and empty option states and enables search", async () => {
    const { rerender } = renderDialog(vi.fn(), { data: undefined, isPending: true, isError: false, refetch: vi.fn() });
    const loadingField = screen.getByRole("combobox");
    expect(loadingField.hasAttribute("disabled")).toBe(true);
    expect(screen.getByText("Memuat...")).toBeDefined();

    supplyOptions.result = { data: { items: [], total: 0, page: 1, take: 500 }, isPending: false, isError: false, refetch: vi.fn() };
    rerender(<WarehouseSupplyDialog open warehouse={current} onOpenChange={vi.fn()} />);
    expect(screen.getByText("Tidak ada gudang lain yang dapat dipilih.")).toBeDefined();
    fireEvent.click(screen.getByRole("combobox"));
    expect(await screen.findByPlaceholderText("Cari...")).toBeDefined();
});

test("shows retry state when supply options fail to load", async () => {
    const refetch = vi.fn();
    renderDialog(vi.fn(), { data: undefined, isPending: false, isError: true, refetch });

    expect(screen.getByText("Gudang gagal dimuat. Periksa koneksi, lalu coba lagi.")).toBeDefined();
    expect(screen.queryByText("Tidak ada gudang lain yang dapat dipilih.")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Coba Lagi" }));
    expect(refetch).toHaveBeenCalledOnce();
});

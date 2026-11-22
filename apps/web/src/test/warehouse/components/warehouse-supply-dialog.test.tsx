// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { expect, test, vi } from "vitest";
import { ApiClientError } from "@/lib/api";
import { WarehouseSupplyDialog } from "@/features/warehouse/components/warehouse-supply-dialog";
import * as warehouseService from "@/features/warehouse/warehouse.service";
import { useWarehouseForm } from "@/features/warehouse/use.warehouse";
import type { ResponseWarehouseDTO } from "@erp/shared/warehouse/warehouse.schema";

vi.mock("@/features/warehouse/warehouse.service", () => ({ list: vi.fn(), detail: vi.fn(), create: vi.fn(), update: vi.fn(), softDelete: vi.fn(), restore: vi.fn(), clean: vi.fn() }));
vi.mock("@/features/warehouse/use.warehouse", async () => {
    const actual = await vi.importActual<typeof import("@/features/warehouse/use.warehouse")>("@/features/warehouse/use.warehouse");
    return { ...actual, useWarehouseForm: vi.fn() };
});

vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
Element.prototype.scrollIntoView ??= () => {};

const current: ResponseWarehouseDTO = {
    slug: "warehouse-a", name: "Gudang A", type: ["FINISH_GOODS"], stock_role: "STANDARD", address: null,
    latitude: null, longitude: null, updated_by: null, created_at: new Date(), updated_at: new Date(), deleted_at: null,
};
const option = (slug: string, stockRole: "STANDARD" | "QC_INCOMING", type: ResponseWarehouseDTO["type"], deletedAt: Date | null = null): ResponseWarehouseDTO => ({
    ...current, slug, name: `Gudang ${slug}`, stock_role: stockRole, type, deleted_at: deletedAt,
});

function renderDialog(mutateAsync: ReturnType<typeof vi.fn>) {
    vi.mocked(warehouseService.list).mockResolvedValue({ items: [option("fg-b", "STANDARD", ["FINISH_GOODS"]), option("rm-b", "STANDARD", ["RAW_MATERIAL"]), option("qc-b", "QC_INCOMING", ["FINISH_GOODS"]), option("trash-b", "STANDARD", ["FINISH_GOODS"], new Date())], total: 4, page: 1, take: 500 } as never);
    vi.mocked(useWarehouseForm).mockReturnValue({ update: { mutateAsync, isPending: false }, create: { isPending: false } } as never);
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
    const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
    return render(<WarehouseSupplyDialog open warehouse={current} direction="supplies-to" onOpenChange={vi.fn()} />, { wrapper });
}

test("filters options, sends only one supply field, and maps server 400 to the field", async () => {
    const mutateAsync = vi.fn().mockRejectedValue(new ApiClientError(400, "Invalid relation", { details: [{ path: ["supplies_to_warehouse_slugs"], message: "Gudang tidak valid" }] }));
    renderDialog(mutateAsync);

    fireEvent.click(await screen.findByRole("combobox", { name: /Gudang yang Dipasok/ }));
    expect(await screen.findByRole("option", { name: /Gudang fg-b/ })).toBeDefined();
    expect(screen.queryByRole("option", { name: /Gudang rm-b|Gudang qc-b|Gudang trash-b/ })).toBeNull();
    fireEvent.click(screen.getByRole("option", { name: /Gudang fg-b/ }));
    fireEvent.keyDown(document, { key: "Escape" });
    fireEvent.click(screen.getByRole("button", { name: "Simpan" }));

    await waitFor(() => expect(mutateAsync).toHaveBeenCalledWith({ slug: "warehouse-a", body: { supplies_to_warehouse_slugs: ["fg-b"] } }));
    expect(await screen.findByText("Gudang tidak valid")).toBeDefined();
});

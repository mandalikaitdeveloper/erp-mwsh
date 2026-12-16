/** @vitest-environment jsdom */
import { afterEach, expect, test, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { Provider } from "jotai";
import { createStore } from "jotai/vanilla";
import type { ReactNode } from "react";
import type { ResponseWarehouseDTO } from "@erp/shared/warehouse/warehouse.schema";
import { currentUserAtom } from "@/features/auth/auth.store";
import { PERMISSIONS } from "@/shared/permissions";

const state = vi.hoisted(() => ({ isError: true }));
vi.mock("@/features/warehouse/transfer/use.transfer", () => ({
    useTransferList: () => ({ data: undefined, isPending: false, isError: state.isError, refetch: vi.fn() }),
}));
vi.mock("@tanstack/react-router", async (importOriginal) => ({
    ...(await importOriginal<typeof import("@tanstack/react-router")>()),
    Link: ({ children }: { children: ReactNode }) => <a>{children}</a>,
}));
import { WarehouseTransferSection } from "@/features/warehouse/transfer/components/warehouse-transfer-section";

const warehouse: ResponseWarehouseDTO = {
    slug: "warehouse-a", name: "Gudang A", type: ["RAW_MATERIAL"], stock_role: "STANDARD", opname_tolerance_pct: 0, address: null,
    latitude: null, longitude: null, updated_by: null, created_at: new Date(), updated_at: new Date(), deleted_at: null, main_kind: null,
};

afterEach(() => { cleanup(); vi.clearAllMocks(); state.isError = true; });

test("renders warehouse transfer load failure with the shared destructive Alert", () => {
    const store = createStore();
    store.set(currentUserAtom, { id: "u1", email: "staff@example.test", status: "ACTIVE", role: "staff", permissions: [PERMISSIONS.warehouse.transferRead], profile: { first_name: "Staff", last_name: null, photo: null } });
    render(<Provider store={store}><WarehouseTransferSection warehouse={warehouse} /></Provider>);
    const alert = screen.getByRole("alert");
    expect(alert.getAttribute("data-slot")).toBe("alert");
    expect(alert.textContent).toContain("Data transfer stok gagal dimuat. Periksa koneksi, lalu coba lagi.");
    expect(screen.getByRole("button", { name: "Coba Lagi" })).toBeDefined();
});

// BR50, AC64: "Gudang QC" takes no transfer, so Detail Gudang shows no transfer section or "Buat Transfer Stok" for it.
function renderFor(target: ResponseWarehouseDTO) {
    const store = createStore();
    store.set(currentUserAtom, { id: "u1", email: "staff@example.test", status: "ACTIVE", role: "staff", permissions: [PERMISSIONS.warehouse.transferRead, PERMISSIONS.warehouse.transferWrite], profile: { first_name: "Staff", last_name: null, photo: null } });
    state.isError = false;
    return render(<Provider store={store}><WarehouseTransferSection warehouse={target} /></Provider>);
}

test("renders no transfer section and no create action for a QC_INCOMING Warehouse (AC64, BR50)", () => {
    const { container } = renderFor({ ...warehouse, slug: "gudang-qc", name: "Gudang QC", stock_role: "QC_INCOMING" });
    expect(container.textContent).toBe("");
    expect(screen.queryByRole("tab", { name: /Keluar/ })).toBeNull();
    expect(screen.queryByText(/Buat Transfer Stok/)).toBeNull();
});

test("still renders the transfer section and the create action for a STANDARD Warehouse", () => {
    renderFor(warehouse);
    expect(screen.getByRole("tab", { name: /Keluar/ })).toBeDefined();
    expect(screen.getByText(/Buat Transfer Stok/)).toBeDefined();
});

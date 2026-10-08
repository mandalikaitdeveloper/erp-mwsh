// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import type { ResponseSupplierDTO } from "@erp/shared/suppliers/supplier.schema";
const state = vi.hoisted(() => ({ page: 1, pending: false }));
function noop() {}
function tableState() {
    return { queryParams: { page: state.page, take: 1 }, search: "", setSearch: noop, sortBy: "updated_at", sortOrder: "desc", onSort: noop, setPage: noop, setPageSize: noop, resetFilters: noop, toggleTrashMode: noop, isTrashMode: false };
}
function supplierRow(): ResponseSupplierDTO {
    return { slug: `supplier-${state.page}`, code: `S${state.page}`, name: `Supplier ${state.page}`, country: null, addresses: null, phone: null, source: "LOCAL", currency: "IDR", updated_by: null, created_at: new Date("2026-01-01"), updated_at: new Date("2026-01-02"), deleted_at: null };
}
function actions() { return { remove: { mutate: noop }, restore: { mutate: noop }, clean: { mutate: noop, isPending: false }, exportCsv: {}, printAll: {} }; }
function report() { return { exportCsv: vi.fn(), printPdf: vi.fn(), isPending: state.pending }; }
function sheet() { return { resyncOne: { mutate: noop }, disabled: false }; }
function supplierQuery() { return { data: [supplierRow()], meta: { total: 2 }, isLoading: false, isFetching: false, refetch: noop }; }
vi.mock("@/features/suppliers/use.supplier", () => ({ useSupplierQuery: supplierQuery, useSupplierTableState: tableState, useSupplierActions: actions, useActionSupplierReport: report }));
vi.mock("@/features/suppliers/fragrance/use.fragrance", () => ({ useFragranceQuery: supplierQuery, useFragranceTableState: tableState, useFragranceActions: actions, useActionFragranceReport: report }));
vi.mock("@/features/suppliers/sheet/use.sheet", () => ({ useSupplierSheetSync: sheet }));
vi.mock("@/features/suppliers/fragrance/sheet/use.sheet", () => ({ useFragranceSheetSync: sheet }));
vi.mock("@/features/suppliers/components/supplier-form-dialog", () => ({ SupplierFormDialog: () => null }));
vi.mock("@/features/suppliers/components/supplier-sheet-sync-drawer", () => ({ SupplierSheetSyncDrawer: () => null }));
vi.mock("@/features/suppliers/fragrance/components/fragrance-form-dialog", () => ({ FragranceFormDialog: () => null }));
vi.mock("@/features/suppliers/fragrance/components/fragrance-sheet-sync-drawer", () => ({ FragranceSheetSyncDrawer: () => null }));
vi.mock("@/components/providers/page-title", () => ({ usePageTitle: noop }));
vi.mock("@/features/auth/use.permissions", () => ({ usePermissions: () => ({ has: (permission: string) => permission.includes("read"), hasAny: () => true, hasAll: () => true }) }));
vi.mock("@tanstack/react-router", async (importOriginal) => ({ ...await importOriginal<typeof import("@tanstack/react-router")>(), Link: ({ children }: { children: ReactNode }) => <span>{children}</span> }));
import { SupplierList } from "@/features/suppliers/components";
import { FragranceList } from "@/features/suppliers/fragrance/components";
afterEach(() => { cleanup(); localStorage.clear(); state.page = 1; state.pending = false; });
for (const [name, Component] of [["Supplier", SupplierList], ["Fragrance", FragranceList]] as const) {
    describe(`${name} whole-report selection clearing`, () => {
        it("clears selected IDs from current and previous pages through the actual toolbar", () => {
            const { rerender } = render(<Component />);
            fireEvent.click(screen.getByRole("checkbox", { name: "Select row" }));
            state.page = 2; rerender(<Component />);
            fireEvent.click(screen.getByRole("checkbox", { name: "Select row" }));
            expect(screen.getByRole("checkbox", { name: "Select row" }).getAttribute("aria-checked")).toBe("true");
            state.pending = true; rerender(<Component />);
            fireEvent.click(screen.getByRole("button", { name: "Batal pilih" }));
            expect(screen.getByRole("checkbox", { name: "Select row" }).getAttribute("aria-checked")).toBe("true");
            state.pending = false; rerender(<Component />);
            fireEvent.click(screen.getByRole("button", { name: "Batal pilih" }));
            expect(screen.queryByRole("button", { name: "CSV Terpilih" })).toBeNull();
            expect(screen.getByRole("checkbox", { name: "Select row" }).getAttribute("aria-checked")).toBe("false");
            state.page = 1; rerender(<Component />);
            expect(screen.getByRole("checkbox", { name: "Select row" }).getAttribute("aria-checked")).toBe("false");
        });
    });
}

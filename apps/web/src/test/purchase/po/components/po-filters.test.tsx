// @vitest-environment jsdom
import { describe, test, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import type { PurchaseOrderTableState } from "@/features/purchase/po/use.po";

class ResizeObserverMock {
    observe() {}
    unobserve() {}
    disconnect() {}
}
vi.stubGlobal("ResizeObserver", ResizeObserverMock);

const listSuppliersMock = vi.fn();
const heldPermissions = new Set<string>();

vi.mock("@/features/suppliers/supplier.service", () => ({
    list: (...args: unknown[]) => listSuppliersMock(...args),
}));
vi.mock("@/features/auth/use.permissions", () => ({
    usePermissions: () => ({ has: (permission: string) => heldPermissions.has(permission) }),
}));
vi.mock("@/components/ui/form/select", () => ({
    SelectFilter: ({
        value,
        onChange,
        options,
        placeholder,
    }: {
        value?: string | number | null;
        onChange: (value: string | number) => void;
        options: Array<{ value: string | number; label: string }>;
        placeholder?: string;
    }) => (
        <select aria-label={placeholder} value={value ?? ""} onChange={(event) => onChange(event.target.value)}>
            <option value="" />
            {options.map((option) => (
                <option key={option.value} value={option.value}>{option.label}</option>
            ))}
        </select>
    ),
}));

import { PurchaseOrderFilters } from "@/features/purchase/po/components/po-filters";

function wrapper({ children }: { children: ReactNode }) {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    return <QueryClientProvider client={qc}>{children}</QueryClientProvider>;
}

function buildTable(overrides: Partial<PurchaseOrderTableState> = {}): PurchaseOrderTableState {
    return {
        mode: "open",
        search: "",
        setSearch: vi.fn(),
        status: undefined,
        setStatus: vi.fn(),
        supplierSlug: undefined,
        setSupplierSlug: vi.fn(),
        poMonth: undefined,
        poYear: undefined,
        setPoPeriod: vi.fn(),
        applyFilters: vi.fn(),
        page: 1,
        setPage: vi.fn(),
        take: 25,
        setTake: vi.fn(),
        queryParams: { page: 1, take: 25, open_only: true },
        ...overrides,
    };
}

function openFilterDialog() {
    fireEvent.click(screen.getByRole("button", { name: /filter/i }));
}

describe("PurchaseOrderFilters", () => {
    beforeEach(() => {
        listSuppliersMock.mockReset();
        heldPermissions.clear();
    });

    test("keeps search inline and hides the Open PO toggle", () => {
        render(<PurchaseOrderFilters table={buildTable()} />, { wrapper });
        expect(screen.getByRole("textbox", { name: /cari purchase order/i })).toBeDefined();
        expect(screen.getByRole("button", { name: /filter/i })).toBeDefined();
        expect(screen.queryByRole("checkbox", { name: /hanya po open/i })).toBeNull();
        expect(screen.getByText(/hanya po open/i)).toBeDefined();
    });

    test("status filter applies from the modal", () => {
        const table = buildTable();
        render(<PurchaseOrderFilters table={table} />, { wrapper });
        openFilterDialog();
        fireEvent.change(screen.getByRole("combobox", { name: /semua status/i }), {
            target: { value: "ORDERED" },
        });
        fireEvent.click(screen.getByRole("button", { name: /terapkan/i }));
        expect(table.applyFilters).toHaveBeenCalledWith({
            status: "ORDERED",
            supplierSlug: null,
            poMonth: null,
            poYear: null,
        });
    });

    test("dialog no longer contains month/year selects", () => {
        const table = buildTable({ poMonth: 8, poYear: 2026 });
        render(<PurchaseOrderFilters table={table} />, { wrapper });
        openFilterDialog();
        expect(screen.queryByRole("combobox", { name: /semua bulan/i })).toBeNull();
        expect(screen.queryByRole("combobox", { name: /semua tahun/i })).toBeNull();
    });

    test("inline MonthPicker sets the period via the chosen month", () => {
        const table = buildTable();
        render(<PurchaseOrderFilters table={table} />, { wrapper });
        const now = new Date();
        fireEvent.click(screen.getByRole("button", { name: /pilih bulan/i }));
        fireEvent.click(screen.getByRole("button", { name: /^agu$/i }));
        expect(table.setPoPeriod).toHaveBeenCalledWith(8, now.getFullYear());
    });

    test("inline MonthPicker reflects an active period next to the search", () => {
        render(<PurchaseOrderFilters table={buildTable({ poMonth: 8, poYear: 2026 })} />, { wrapper });
        expect(screen.getByRole("button", { name: /agustus 2026/i })).toBeDefined();
    });

    test("supplier filter stays hidden without supplier:read", () => {
        render(<PurchaseOrderFilters table={buildTable()} />, { wrapper });
        openFilterDialog();
        expect(screen.queryByRole("combobox", { name: /semua supplier/i })).toBeNull();
        expect(listSuppliersMock).not.toHaveBeenCalled();
    });

    test("supplier filter loads options and applies slug when supplier:read is held", async () => {
        heldPermissions.add("supplier:read");
        listSuppliersMock.mockResolvedValue({
            items: [{ slug: "sup-a", code: "SUP-A", name: "Supplier A" }],
            total: 1,
            page: 1,
            take: 100,
        });
        const table = buildTable();
        render(<PurchaseOrderFilters table={table} />, { wrapper });
        openFilterDialog();
        const supplierSelect = await screen.findByRole("combobox", { name: /semua supplier/i });
        await screen.findByText("Supplier A");
        fireEvent.change(supplierSelect, { target: { value: "sup-a" } });
        fireEvent.click(screen.getByRole("button", { name: /terapkan/i }));
        expect(table.applyFilters).toHaveBeenCalledWith({
            status: undefined,
            supplierSlug: "sup-a",
            poMonth: null,
            poYear: null,
        });
    });

    test("status options exclude DRAFT in open mode", () => {
        render(<PurchaseOrderFilters table={buildTable()} />, { wrapper });
        openFilterDialog();
        const statusSelect = screen.getByRole("combobox", { name: /semua status/i });
        const values = Array.from(statusSelect.querySelectorAll("option")).map((o) => o.value);
        expect(values).not.toContain("DRAFT");
        expect(values).toContain("ORDERED");
        expect(values).toContain("RECEIVED");
        expect(values).toContain("CANCELLED");
    });

    test("status field is not rendered at all in draft mode", () => {
        render(<PurchaseOrderFilters table={buildTable({ mode: "draft" })} />, { wrapper });
        openFilterDialog();
        expect(screen.queryByRole("combobox", { name: /semua status/i })).toBeNull();
    });

    test("scope label follows the list mode", () => {
        const { unmount } = render(<PurchaseOrderFilters table={buildTable()} />, { wrapper });
        expect(screen.getByText(/hanya po open/i)).toBeDefined();
        unmount();

        render(<PurchaseOrderFilters table={buildTable({ mode: "draft" })} />, { wrapper });
        expect(screen.getByText(/hanya draft/i)).toBeDefined();
        expect(screen.queryByText(/hanya po open/i)).toBeNull();
    });
});

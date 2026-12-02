// @vitest-environment jsdom
import { describe, test, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, renderHook, act } from "@testing-library/react";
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
const listFragranceSuppliersMock = vi.fn();

vi.mock("@/features/suppliers/supplier.service", () => ({
    list: (...args: unknown[]) => listSuppliersMock(...args),
}));
vi.mock("@/features/suppliers/fragrance/fragrance.service", () => ({
    list: (...args: unknown[]) => listFragranceSuppliersMock(...args),
}));
vi.mock("@/features/auth/use.permissions", () => ({ usePermissions: () => ({ has: () => true, hasAll: () => true }) }));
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
import { usePurchaseOrderTableState } from "@/features/purchase/po/use.po";

function wrapper({ children }: { children: ReactNode }) {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    return <QueryClientProvider client={qc}>{children}</QueryClientProvider>;
}

function buildTable(overrides: Partial<PurchaseOrderTableState> = {}): PurchaseOrderTableState {
    const poMonth = overrides.poMonth ?? undefined;
    const poYear = overrides.poYear ?? undefined;
    return {
        mode: "lifecycle",
        status: "ORDERED",
        setStatus: vi.fn(),
        search: "",
        setSearch: vi.fn(),
        supplierSlug: undefined,
        setSupplierSlug: vi.fn(),
        poMonth,
        poYear,
        paymentStatus: undefined,
        period: poMonth !== undefined && poYear !== undefined ? { month: poMonth, year: poYear } : undefined,
        setPoPeriod: vi.fn(),
        applyFilters: vi.fn(),
        page: 1,
        setPage: vi.fn(),
        take: 25,
        setTake: vi.fn(),
        queryParams: { category: "LOCAL", page: 1, take: 25, sort_by: "po_date", sort_order: "desc" },
        ...overrides,
    } as PurchaseOrderTableState;
}

function openFilterDialog() {
    fireEvent.click(screen.getByRole("button", { name: /filter/i }));
}

describe("PurchaseOrderFilters", () => {
    beforeEach(() => {
        listSuppliersMock.mockReset();
        listFragranceSuppliersMock.mockReset();
        listSuppliersMock.mockResolvedValue({ items: [], total: 0, page: 1, take: 50 });
        listFragranceSuppliersMock.mockResolvedValue({ items: [], total: 0, page: 1, take: 50 });
    });

    test("keeps search, period and filter in one bar without a scope label", () => {
        render(<PurchaseOrderFilters table={buildTable()} />, { wrapper });
        expect(screen.getByRole("textbox", { name: /cari pesanan pembelian/i })).toBeDefined();
        expect(screen.getByRole("button", { name: /filter/i })).toBeDefined();
        const bar = screen.getByRole("textbox", { name: /cari pesanan pembelian/i }).closest("[data-filter-bar]");
        expect(bar?.contains(screen.getByRole("button", { name: /pilih bulan/i }))).toBe(true);
        expect(bar?.contains(screen.getByRole("button", { name: /filter/i }))).toBe(true);
        expect(screen.queryByText(/status: dipesan/i)).toBeNull();
    });

    test("applying deferred filters never touches a status control in lifecycle mode", () => {
        const table = buildTable();
        render(<PurchaseOrderFilters table={table} />, { wrapper });
        openFilterDialog();
        fireEvent.click(screen.getByRole("button", { name: /terapkan/i }));

        expect(table.applyFilters).toHaveBeenCalledWith({
            supplierSlug: null,
            poMonth: null,
            poYear: null,
        });
    });

    test("reset clears the deferred supplier filter", () => {
        const table = buildTable({ supplierSlug: "sup-a" });
        render(<PurchaseOrderFilters table={table} />, { wrapper });
        openFilterDialog();
        fireEvent.click(screen.getByRole("button", { name: /reset semua/i }));

        expect(table.applyFilters).toHaveBeenCalledWith({
            supplierSlug: null,
            poMonth: null,
            poYear: null,
        });
    });

    test("a period alone does not add a dialog filter count", () => {
        render(<PurchaseOrderFilters table={buildTable({ poMonth: 8, poYear: 2026 })} />, { wrapper });
        expect(screen.getByRole("button", { name: /^filter$/i })).toBeDefined();
    });

    test("dialog reset and apply retain the inline period", () => {
        const table = buildTable({ supplierSlug: "sup-a", poMonth: 8, poYear: 2026 });
        render(<PurchaseOrderFilters table={table} />, { wrapper });
        openFilterDialog();
        fireEvent.click(screen.getByRole("button", { name: /terapkan/i }));
        expect(table.applyFilters).toHaveBeenLastCalledWith({ supplierSlug: "sup-a", poMonth: 8, poYear: 2026 });
        openFilterDialog();
        fireEvent.click(screen.getByRole("button", { name: /reset semua/i }));
        expect(table.applyFilters).toHaveBeenLastCalledWith({ supplierSlug: null, poMonth: 8, poYear: 2026 });
    });

    test("the active dialog filter trigger uses the outline style", () => {
        render(<PurchaseOrderFilters table={buildTable({ supplierSlug: "sup-a" })} />, { wrapper });
        const trigger = screen.getByRole("button", { name: /filter\s*1/i });
        expect(trigger.className).toContain("border");
        expect(trigger.className).toContain("bg-card");
        expect(trigger.className).not.toContain("bg-primary");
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

    test("does not fetch category supplier options until the filter dialog is opened", () => {
        render(<PurchaseOrderFilters table={buildTable()} />, { wrapper });
        expect(listSuppliersMock).not.toHaveBeenCalled();

        openFilterDialog();
        expect(listSuppliersMock).toHaveBeenCalledWith(expect.objectContaining({ source: "LOCAL", take: 50 }));
    });

    test("debounces search URL patches and retains the full local input", () => {
        vi.useFakeTimers();
        const onPatch = vi.fn();
        const { result } = renderHook(
            () => usePurchaseOrderTableState({ mode: "lifecycle", searchValues: { category: "LOCAL", status: "ORDERED", page: 3 }, onPatch }),
        );

        act(() => {
            result.current.setSearch("P");
            result.current.setSearch("PO");
        });
        expect(result.current.search).toBe("PO");
        expect(onPatch).not.toHaveBeenCalled();

        act(() => vi.advanceTimersByTime(500));
        expect(onPatch).toHaveBeenCalledTimes(1);
        expect(onPatch).toHaveBeenCalledWith({ search: "PO", page: 1 });
        vi.useRealTimers();
    });

    test("supplier filter loads only options for the current PO category and applies the slug", async () => {
        listSuppliersMock.mockResolvedValue({
            items: [{ slug: "sup-import", code: "SUP-IMPORT", name: "Supplier Import", source: "IMPORT", currency: "USD" }],
            total: 1, page: 1, take: 50,
        });
        const table = buildTable({
            queryParams: { category: "IMPORT", page: 1, take: 25, sort_by: "po_date", sort_order: "desc" },
        });
        render(<PurchaseOrderFilters table={table} />, { wrapper });
        openFilterDialog();
        const supplierSelect = await screen.findByRole("combobox", { name: /semua supplier/i });
        await screen.findByText("Supplier Import");
        expect(listSuppliersMock).toHaveBeenCalledWith(expect.objectContaining({ source: "IMPORT" }));
        fireEvent.change(supplierSelect, { target: { value: "sup-import" } });
        fireEvent.click(screen.getByRole("button", { name: /terapkan/i }));
        expect(table.applyFilters).toHaveBeenCalledWith({
            supplierSlug: "sup-import",
            poMonth: null,
            poYear: null,
        });
    });

    test("status control is only available in Draft mode", () => {
        const { unmount } = render(<PurchaseOrderFilters table={buildTable({ mode: "lifecycle" })} />, { wrapper });
        openFilterDialog();
        expect(screen.queryByRole("combobox", { name: /status pembayaran/i })).toBeNull();
        unmount();
        render(<PurchaseOrderFilters table={buildTable({ mode: "draft", queryParams: { page: 1, take: 25 } })} />, { wrapper });
        openFilterDialog();
        expect(screen.getByRole("combobox", { name: /status pembayaran/i })).toBeDefined();
    });

    test("reset appears only for active filters and clears them", () => {
        const table = buildTable({ supplierSlug: "sup-a", poMonth: 8, poYear: 2026 });
        const { rerender } = render(<PurchaseOrderFilters table={buildTable()} />, { wrapper });
        expect(screen.queryByRole("button", { name: /^reset$/i })).toBeNull();
        rerender(<PurchaseOrderFilters table={table} />);
        fireEvent.click(screen.getByRole("button", { name: /^reset$/i }));
        expect(table.applyFilters).toHaveBeenCalledWith({ supplierSlug: null, poMonth: null, poYear: null });
    });
});

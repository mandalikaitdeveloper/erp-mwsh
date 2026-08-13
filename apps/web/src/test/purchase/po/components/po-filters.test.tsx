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
// Radix's modal Popover (used by SelectFilter) doesn't reliably open under
// jsdom fireEvent — same workaround already used by
// inventory/issuance/rm/components/lock-dialog.test.tsx: swap it for a plain
// <select> so option selection can be driven by fireEvent.change.
vi.mock("@/components/ui/form/select", () => ({
    SelectFilter: ({
        value,
        onChange,
        options,
        "aria-label": ariaLabel,
    }: {
        value?: string | number | null;
        onChange: (value: string | number) => void;
        options: Array<{ value: string | number; label: string }>;
        "aria-label"?: string;
    }) => (
        <select aria-label={ariaLabel} value={value ?? ""} onChange={(event) => onChange(event.target.value)}>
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
        search: "",
        setSearch: vi.fn(),
        status: undefined,
        setStatus: vi.fn(),
        supplierSlug: undefined,
        setSupplierSlug: vi.fn(),
        poMonth: undefined,
        poYear: undefined,
        setPoPeriod: vi.fn(),
        openOnly: true,
        setOpenOnly: vi.fn(),
        page: 1,
        setPage: vi.fn(),
        take: 25,
        setTake: vi.fn(),
        queryParams: { page: 1, take: 25 },
        ...overrides,
    };
}

describe("PurchaseOrderFilters", () => {
    beforeEach(() => {
        listSuppliersMock.mockReset();
        heldPermissions.clear();
    });

    test("toggling Open PO calls setOpenOnly with the new value", () => {
        const table = buildTable({ openOnly: true });
        render(<PurchaseOrderFilters table={table} />, { wrapper });
        fireEvent.click(screen.getByRole("checkbox", { name: /hanya po open/i }));
        expect(table.setOpenOnly).toHaveBeenCalledWith(false);
    });

    test("status filter calls setStatus with the selected status", () => {
        const table = buildTable();
        render(<PurchaseOrderFilters table={table} />, { wrapper });
        fireEvent.change(screen.getByRole("combobox", { name: /filter status po/i }), {
            target: { value: "ORDERED" },
        });
        expect(table.setStatus).toHaveBeenCalledWith("ORDERED");
    });

    test("Bulan PO month/year selects call setPoPeriod with the chosen period", () => {
        const table = buildTable({ poYear: 2026 });
        render(<PurchaseOrderFilters table={table} />, { wrapper });
        fireEvent.change(screen.getByRole("combobox", { name: /filter bulan po/i }), {
            target: { value: "8" },
        });
        expect(table.setPoPeriod).toHaveBeenCalledWith(8, 2026);
    });

    test("supplier filter stays hidden without supplier:read", () => {
        const table = buildTable();
        render(<PurchaseOrderFilters table={table} />, { wrapper });
        expect(screen.queryByRole("combobox", { name: /filter supplier/i })).toBeNull();
        expect(listSuppliersMock).not.toHaveBeenCalled();
    });

    test("supplier filter loads options and calls setSupplierSlug when supplier:read is held", async () => {
        heldPermissions.add("supplier:read");
        listSuppliersMock.mockResolvedValue({
            items: [{ slug: "sup-a", code: "SUP-A", name: "Supplier A" }],
            total: 1,
            page: 1,
            take: 100,
        });
        const table = buildTable();
        render(<PurchaseOrderFilters table={table} />, { wrapper });
        const supplierSelect = await screen.findByRole("combobox", { name: /filter supplier/i });
        await screen.findByText("Supplier A");
        fireEvent.change(supplierSelect, { target: { value: "sup-a" } });
        expect(table.setSupplierSlug).toHaveBeenCalledWith("sup-a");
    });
});

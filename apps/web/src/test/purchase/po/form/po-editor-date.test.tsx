// @vitest-environment jsdom
import { describe, test, expect, vi, beforeEach, afterEach } from "vitest";
import { cleanup, render, screen, fireEvent, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import { ApiClientError } from "@/lib/api";
import { buildPurchaseOrder, rmLineSeed } from "../fixtures";

class ResizeObserverMock {
    observe() {}
    unobserve() {}
    disconnect() {}
}
globalThis.ResizeObserver = ResizeObserverMock;

const replaceDraftMock = vi.fn();
const detailMock = vi.fn();
const listSupplierOptionsMock = vi.fn();
const listSuppliersMock = vi.fn();
const listFragranceSuppliersMock = vi.fn();
const listRmMock = vi.fn();
const listWarehousesMock = vi.fn();
const getRatesMock = vi.fn();

vi.mock("@/features/purchase/po/po.service", () => ({
    createDraft: vi.fn(),
    itemOptions: vi.fn().mockResolvedValue({ items: [] }),
    replaceDraft: (...args: unknown[]) => replaceDraftMock(...args),
    detail: (...args: unknown[]) => detailMock(...args),
    listSupplierOptions: (...args: unknown[]) => listSupplierOptionsMock(...args),
}));
vi.mock("@/features/suppliers/supplier.service", () => ({ list: (...args: unknown[]) => listSuppliersMock(...args) }));
vi.mock("@/features/suppliers/fragrance/fragrance.service", () => ({ list: (...args: unknown[]) => listFragranceSuppliersMock(...args) }));
vi.mock("@/features/inventory/rm/rm.service", () => ({ list: (...args: unknown[]) => listRmMock(...args) }));
vi.mock("@/features/warehouse/warehouse.service", () => ({ list: (...args: unknown[]) => listWarehousesMock(...args) }));
vi.mock("@/features/master/exchange-rate/exchange-rate.service", () => ({ getRates: (...args: unknown[]) => getRatesMock(...args) }));
vi.mock("@tanstack/react-router", () => ({
    Link: ({ children }: { children: ReactNode }) => <a>{children}</a>,
    useNavigate: () => vi.fn(),
}));
vi.mock("@/features/auth/use.permissions", () => ({ usePermissions: () => ({ has: () => true, hasAll: () => true }) }));

import { PurchaseOrderEditor } from "@/features/purchase/po/components/form/po-editor";

function wrapper({ children }: { children: ReactNode }) {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: 0, gcTime: 0 } } });
    return <QueryClientProvider client={qc}>{children}</QueryClientProvider>;
}

// A DRAFT PO whose one WO allocation is in October 2026 (BR2): the PO date is locked to October.
function woLockedDraft(): ResponsePurchaseOrderDTO {
    const po = buildPurchaseOrder({ itemLines: [rmLineSeed("rm-a", 10, 1000)] });
    po.po_date = new Date("2026-10-31T00:00:00.000Z");
    const item = po.items?.[0];
    if (!item) throw new Error("fixture has no item");
    item.allocations = [{
        work_order_id: 7, month: 10, year: 2026, approved_qty: 10, allocated_qty: 10, cancelled_qty: 0, active_qty: 10,
    }];
    return po;
}

// The PO date field: the wrapper div that holds its label and its error text.
function poDateField(): HTMLElement {
    const label = screen.getByText("Tanggal PO", { selector: "label" });
    const wrapper = label.parentElement;
    if (!wrapper) throw new Error("PO date field has no wrapper");
    return wrapper;
}

beforeEach(() => {
    // Pin the business month to November 2026 (BR3, N5): tests never read the wall clock.
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-11-25T03:00:00Z"));
    replaceDraftMock.mockReset();
    detailMock.mockReset();
    listSupplierOptionsMock.mockReset().mockResolvedValue([]);
    listSuppliersMock.mockReset().mockResolvedValue({ items: [], total: 0, page: 1, take: 50, query: {} });
    listFragranceSuppliersMock.mockReset().mockResolvedValue({ items: [], total: 0, page: 1, take: 50, query: {} });
    listRmMock.mockReset().mockResolvedValue({ items: [], total: 0, page: 1, take: 50, query: {} });
    listWarehousesMock.mockReset().mockResolvedValue({ items: [], total: 0, page: 1, take: 50, query: {} });
    getRatesMock.mockReset().mockResolvedValue(undefined);
});

afterEach(() => {
    cleanup();
    vi.useRealTimers();
});

describe("PO date field of the draft wizard (BR2, BR3, AC2, AC6)", () => {
    test("shows the WO month as the helper text of the locked PO date", () => {
        render(<PurchaseOrderEditor initial={woLockedDraft()} />, { wrapper });

        expect(poDateField().textContent).toContain("Mengikuti bulan WO: Oktober 2026");
    });

    test("disables the days outside the WO month and keeps the days inside it enabled", async () => {
        render(<PurchaseOrderEditor initial={woLockedDraft()} />, { wrapper });

        fireEvent.click(screen.getByRole("button", { name: "Tanggal PO" }));
        const grid = await screen.findByRole("grid");
        // The picker opens on the current month, November 2026. Every November day lies outside October.
        const dayButton = (iso: string) => grid.querySelector<HTMLButtonElement>(`td[data-day="${iso}"] button`);
        expect(dayButton("2026-11-15")?.disabled).toBe(true);
        // October 31 is an outside day of this grid, and it lies inside the WO month: it stays enabled.
        expect(dayButton("2026-10-31")?.disabled).toBe(false);
    });

    test("shows a server 422 on po_date on the PO date field", async () => {
        const message = "Tanggal PO harus di bulan WO (Oktober 2026)";
        replaceDraftMock.mockRejectedValueOnce(new ApiClientError(422, message, {
            details: [{ path: ["po_date"], message }],
        }));
        render(<PurchaseOrderEditor initial={woLockedDraft()} />, { wrapper });

        fireEvent.click(screen.getByRole("button", { name: "Simpan Perubahan" }));

        await waitFor(() => expect(replaceDraftMock).toHaveBeenCalledTimes(1));
        expect(await screen.findByText(message)).toBeDefined();
        expect(poDateField().textContent).toContain(message);
    });
});

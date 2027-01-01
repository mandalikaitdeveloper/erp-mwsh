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
vi.mock("@/features/item/rm/rm.service", () => ({ list: (...args: unknown[]) => listRmMock(...args) }));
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

// A stored DRAFT PO with an October 2026 PO date and an October WO allocation (BR7: the stored date stays).
function storedDraft(): ResponsePurchaseOrderDTO {
    const po = buildPurchaseOrder({ itemLines: [rmLineSeed("rm-a", 10, 1000)] });
    po.po_date = new Date("2026-10-31T00:00:00.000Z");
    const item = po.items?.[0];
    if (!item) throw new Error("fixture has no item");
    item.allocations = [{
        work_order_id: 7, month: 10, year: 2026, approved_qty: 10, allocated_qty: 10, cancelled_qty: 0, active_qty: 10,
    }];
    return po;
}

const LOCK_HELPER = "Ikut tanggal draft dibuat. Koreksi lewat Ubah PO setelah Ordered.";

// The read-only PO date block: the wrapper div that holds the label, the value, and the helper.
function poDateBlock(): HTMLElement {
    const label = screen.getByText("Tanggal PO", { selector: "p" });
    const block = label.parentElement;
    if (!block) throw new Error("PO date block has no wrapper");
    return block;
}

beforeEach(() => {
    // Pin the business day (BR1): tests never read the wall clock.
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

describe("PO date of the draft wizard is read-only (po-date-lock BR2, AC6)", () => {
    test("shows the stored PO date and the lock helper, with no date picker", () => {
        render(<PurchaseOrderEditor initial={storedDraft()} />, { wrapper });

        expect(poDateBlock().textContent).toContain("31 Okt 2026");
        expect(poDateBlock().textContent).toContain(LOCK_HELPER);
        expect(screen.queryByRole("button", { name: "Tanggal PO" })).toBeNull();
        expect(screen.queryByText(/Mengikuti bulan WO/)).toBeNull();
    });

    test("shows 'Hari ini, otomatis' and the lock helper for a new draft, with no date picker", () => {
        render(<PurchaseOrderEditor />, { wrapper });

        expect(poDateBlock().textContent).toContain("Hari ini, otomatis");
        expect(poDateBlock().textContent).toContain(LOCK_HELPER);
        expect(screen.queryByRole("button", { name: "Tanggal PO" })).toBeNull();
    });

    test("saves a stored draft without po_date", async () => {
        replaceDraftMock.mockRejectedValueOnce(new ApiClientError(400, "Tidak valid"));
        render(<PurchaseOrderEditor initial={storedDraft()} />, { wrapper });

        fireEvent.click(screen.getByRole("button", { name: "Simpan Draf" }));

        await waitFor(() => expect(replaceDraftMock).toHaveBeenCalledTimes(1));
        expect(JSON.stringify(replaceDraftMock.mock.calls[0])).not.toContain("po_date");
    });

    test.each([
        ["a stored draft", storedDraft, "2026-10-31"],
        // 2026-11-24T20:00Z is 25 November in Asia/Jakarta.
        ["a new draft", () => undefined, "2026-11-25"],
    ])("previews the date of %s in the facts row", (_label, initial, expected) => {
        vi.setSystemTime(new Date("2026-11-24T20:00:00Z"));
        const onDraftPreview = vi.fn();
        render(<PurchaseOrderEditor initial={initial()} onDraftPreview={onDraftPreview} />, { wrapper });

        expect(onDraftPreview).toHaveBeenLastCalledWith(expect.objectContaining({ date: expected }));
    });
});

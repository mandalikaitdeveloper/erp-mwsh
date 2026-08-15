/** @vitest-environment jsdom */
import { describe, test, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";

class ResizeObserverMock {
    observe() {}
    unobserve() {}
    disconnect() {}
}

vi.stubGlobal("ResizeObserver", ResizeObserverMock);

vi.mock("@/lib/api", async (importOriginal) => {
    const actual = await importOriginal<typeof import("@/lib/api")>();
    return { ...actual, apiFetch: vi.fn() };
});
vi.mock("@/features/auth/use.permissions", () => ({
    usePermissions: () => ({ has: () => true }),
}));

import { apiFetch } from "@/lib/api";
import { RmSupplierCompareDialog } from "@/features/purchase/po/rm-candidates/components/rm-supplier-compare-dialog";
import { fullDraftPoFixture } from "@/test/purchase/po/fixtures";

const apiFetchMock = vi.mocked(apiFetch);

function wrapper({ children }: { children: ReactNode }) {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

beforeEach(() => {
    apiFetchMock.mockReset();
});

describe("RmSupplierCompareDialog", () => {
    test("renders suppliers sorted by price with a preferred badge", async () => {
        apiFetchMock.mockResolvedValueOnce({
            rm_slug: "rm-a",
            rm_code: "RM-A",
            rm_name: "RM A",
            uom: "KG",
            suppliers: [
                { supplier_slug: "sup-a", supplier_code: "SUP-A", supplier_name: "Supplier A", currency: "IDR", unit_price: 1500, min_buy: 20, lead_time: 10, is_preferred: true },
                { supplier_slug: "sup-b", supplier_code: "SUP-B", supplier_name: "Supplier B", currency: "IDR", unit_price: 1200, min_buy: 5, lead_time: 3, is_preferred: false },
            ],
        });
        render(<RmSupplierCompareDialog rmSlug="rm-a" defaultQty={50} open onOpenChange={() => {}} />, { wrapper });
        const rows = await screen.findAllByRole("row");
        expect(rows[1]?.textContent).toContain("Supplier B");
        expect(rows[2]?.textContent).toContain("Supplier A");
        expect(screen.getByText("Utama")).toBeDefined();
    });

    test("renders empty state when the RM has no suppliers", async () => {
        apiFetchMock.mockResolvedValueOnce({ rm_slug: "rm-a", rm_code: "RM-A", rm_name: "RM A", uom: "KG", suppliers: [] });
        render(<RmSupplierCompareDialog rmSlug="rm-a" defaultQty={50} open onOpenChange={() => {}} />, { wrapper });
        expect(await screen.findByText(/belum ada supplier/i)).toBeDefined();
    });

    test("Add to PO uses the edited quantity", async () => {
        apiFetchMock
            .mockResolvedValueOnce({
                rm_slug: "rm-a", rm_code: "RM-A", rm_name: "RM A", uom: "KG",
                suppliers: [{ supplier_slug: "sup-a", supplier_code: "SUP-A", supplier_name: "Supplier A", currency: "IDR", unit_price: 1000, min_buy: 5, lead_time: 3, is_preferred: true }],
            })
            .mockResolvedValueOnce({ items: [], total: 0, page: 1, take: 1, query: {} })
            .mockResolvedValueOnce(fullDraftPoFixture);

        render(<RmSupplierCompareDialog rmSlug="rm-a" defaultQty={30} open onOpenChange={() => {}} />, { wrapper });
        const qtyInput = await screen.findByRole("spinbutton", { name: /qty/i });
        fireEvent.change(qtyInput, { target: { value: "45" } });
        fireEvent.click(await screen.findByRole("button", { name: /add to po/i }));

        await waitFor(() => expect(apiFetchMock.mock.calls.length).toBeGreaterThanOrEqual(3));
        expect(apiFetchMock).toHaveBeenNthCalledWith(
            3,
            "/purchase/po",
            expect.objectContaining({
                method: "POST",
                json: expect.objectContaining({
                    items: [expect.objectContaining({ rm_slug: "rm-a", ordered_qty: 45 })],
                }),
            }),
        );
    });

    test("closes after Add to PO succeeds", async () => {
        const onOpenChange = vi.fn();
        apiFetchMock
            .mockResolvedValueOnce({
                rm_slug: "rm-a", rm_code: "RM-A", rm_name: "RM A", uom: "KG",
                suppliers: [{ supplier_slug: "sup-a", supplier_code: "SUP-A", supplier_name: "Supplier A", currency: "IDR", unit_price: 1000, min_buy: 5, lead_time: 3, is_preferred: true }],
            })
            .mockResolvedValueOnce({ items: [], total: 0, page: 1, take: 1, query: {} })
            .mockResolvedValueOnce(fullDraftPoFixture);

        render(<RmSupplierCompareDialog rmSlug="rm-a" defaultQty={30} open onOpenChange={onOpenChange} />, { wrapper });
        fireEvent.click(await screen.findByRole("button", { name: /add to po/i }));

        await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
    });
});

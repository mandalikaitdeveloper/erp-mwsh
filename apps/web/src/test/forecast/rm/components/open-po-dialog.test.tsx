// @vitest-environment jsdom
import { describe, expect, test, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

vi.mock("@/lib/api", () => ({ apiFetch: vi.fn() }));

import { apiFetch } from "@/lib/api";
import { OpenPoDialog } from "@/features/forecast/rm/components/open-po-dialog";

const apiFetchMock = vi.mocked(apiFetch);
const renderDialog = () => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><OpenPoDialog target={{ item_id: "22222222-2222-4222-8222-222222222222", sku: "RM-OPEN", name: "RM Open", month: 7, year: 2026 }} onOpenChange={vi.fn()} /></QueryClientProvider>);

describe("OpenPoDialog", () => {
    beforeEach(() => apiFetchMock.mockReset());
    test("lists Open PO lines without any price information", async () => {
        apiFetchMock.mockResolvedValue({ items: [{ po_slug: "po-open-a", po_number: "PO-2607001", po_status: "PARTIALLY_RECEIVED", po_date: "2026-07-04", expected_delivery_date: null, supplier_name: "Open Supplier", ordered_qty: 90, received_qty: 20, open_qty: 70, uom: "KG" }], total: 1, page: 1, take: 25, query: { month: 7, year: 2026 } } as never);
        renderDialog();
        await waitFor(() => expect(screen.getByText("PO-2607001")).toBeTruthy());
        expect(screen.getByText("Open Supplier")).toBeTruthy();
        expect(screen.getByRole("dialog").textContent ?? "").not.toMatch(/Rp|Harga|IDR/);
    });
    test("shows an empty state when the month has no open PO", async () => {
        apiFetchMock.mockResolvedValue({ items: [], total: 0, page: 1, take: 25, query: { month: 7, year: 2026 } } as never);
        renderDialog();
        await waitFor(() => expect(screen.getByText("Tidak ada Open PO pada periode ini.")).toBeTruthy());
    });
});

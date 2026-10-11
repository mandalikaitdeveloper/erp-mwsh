/** @vitest-environment jsdom */
import { describe, test, expect, vi, beforeEach, afterEach } from "vitest";
import { act, cleanup, render, screen, fireEvent } from "@testing-library/react";
import { notifyManager, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";

vi.mock("@/lib/api", () => ({ apiFetch: vi.fn() }));
vi.mock("@/features/auth/use.permissions", () => ({ usePermissions: () => ({ has: () => true }) }));

import { apiFetch } from "@/lib/api";
import { PurchaseOrderCandidatesCard } from "@/features/purchase/po/candidates/components/candidates-card";

const apiFetchMock = vi.mocked(apiFetch);
let client: QueryClient;

function wrapper({ children }: { children: ReactNode }) {
    return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

beforeEach(() => {
    apiFetchMock.mockReset();
    client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
});

afterEach(() => {
    cleanup();
    client.clear();
});

describe("PurchaseOrderCandidatesCard", () => {
    test("renders candidate rows", async () => {
        apiFetchMock.mockResolvedValueOnce([
            {
                rm_slug: "rm-a", rm_code: "RM-A", rm_name: "RM A", uom: "KG",
                month: 8, year: 2026, approved_qty: 120,
                work_order_id: 1, work_order_version: 1,
                work_order_status: "APPROVED", work_order_quantity: 120, correction: null,
                supplier_slug: "supplier-local", supplier_name: "Supplier Local", source: "LOCAL",
                unit_price: 1000, currency: "IDR",
            },
        ]);
        render(
            <PurchaseOrderCandidatesCard category="LOCAL" period={undefined} onPeriodChange={vi.fn()} />,
            { wrapper },
        );
        expect(await screen.findByText("RM A")).toBeDefined();
        // qty renders inline as "RM-A · Kuantitas WO: 120 KG" in one text node;
        // the row estimate (Rp120.000) also contains "120", so anchor on the label.
        expect(screen.getByText(/Kuantitas WO: 120/)).toBeDefined();
    });

    test("renders empty state when there are no candidates", async () => {
        apiFetchMock.mockResolvedValueOnce([]);
        render(
            <PurchaseOrderCandidatesCard category="LOCAL" period={undefined} onPeriodChange={vi.fn()} />,
            { wrapper },
        );
        expect(await screen.findByText(/tidak ada rm/i)).toBeDefined();
    });

    test("renders error state with retry", async () => {
        let rejectRequest!: (reason: Error) => void;
        const request = new Promise<never>((_resolve, reject) => { rejectRequest = reject; });
        apiFetchMock.mockReturnValueOnce(request).mockResolvedValueOnce([]);
        render(
            <PurchaseOrderCandidatesCard category="LOCAL" period={undefined} onPeriodChange={vi.fn()} />,
            { wrapper },
        );
        expect(screen.queryByRole("button", { name: /coba lagi/i })).toBeNull();
        await act(async () => {
            const rejected = new Promise<void>((resolve) => {
                const unsubscribe = client.getQueryCache().subscribe(event => {
                    if (event.query.state.status === "error") { unsubscribe(); resolve(); }
                });
            });
            rejectRequest(new Error("network"));
            await rejected;
            // Cache settles before its batched observer notification reaches React.
            await new Promise<void>(resolve => notifyManager.schedule(resolve));
        });
        expect(apiFetchMock).toHaveBeenCalledTimes(1);
        await act(async () => {
            const recovered = new Promise<void>((resolve) => {
                const unsubscribe = client.getQueryCache().subscribe(event => {
                    if (event.query.state.status === "success") { unsubscribe(); resolve(); }
                });
            });
            fireEvent.click(screen.getByRole("button", { name: /coba lagi/i }));
            await recovered;
            await new Promise<void>(resolve => notifyManager.schedule(resolve));
        });
        expect(screen.getByText(/tidak ada rm/i)).toBeDefined();
        expect(apiFetchMock).toHaveBeenCalledTimes(2);
    });

    test("queries with the given period instead of an internal current-month default", async () => {
        apiFetchMock.mockResolvedValueOnce([]);
        render(
            <PurchaseOrderCandidatesCard category="LOCAL" period={{ month: 3, year: 2025 }} onPeriodChange={vi.fn()} />,
            { wrapper },
        );
        await screen.findByText(/tidak ada rm/i);
        expect(apiFetchMock).toHaveBeenCalledWith(
            "/purchase/po/candidates/general/local",
            expect.objectContaining({ searchParams: { month: 3, year: 2025 } }),
        );
    });

    test("picking a month calls onPeriodChange instead of managing its own state", async () => {
        apiFetchMock.mockResolvedValue([]);
        const onPeriodChange = vi.fn();
        render(
            <PurchaseOrderCandidatesCard category="LOCAL" period={undefined} onPeriodChange={onPeriodChange} />,
            { wrapper },
        );
        const now = new Date();
        fireEvent.click(screen.getByRole("button", { name: /pilih bulan/i }));
        fireEvent.click(screen.getByRole("button", { name: /^agu$/i }));
        expect(onPeriodChange).toHaveBeenCalledWith(8, now.getFullYear());
    });
});

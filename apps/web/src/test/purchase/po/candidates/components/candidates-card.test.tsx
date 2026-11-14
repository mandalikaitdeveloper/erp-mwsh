/** @vitest-environment jsdom */
import { describe, test, expect, vi, beforeEach, afterEach } from "vitest";
import { act, cleanup, render, screen, fireEvent, within } from "@testing-library/react";
import { notifyManager, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";

vi.mock("@/lib/api", () => ({ apiFetch: vi.fn() }));
vi.mock("@/features/auth/use.permissions", () => ({ usePermissions: () => ({ has: () => true }) }));
vi.mock("@/features/auth/use.auth", () => ({ useAuthQuery: () => ({ user: { id: "user-1" } }) }));
const host = vi.hoisted(() => ({ printHtmlInHost: vi.fn(async (_load: () => Promise<string>) => undefined) }));
vi.mock("@/lib/utils/print-host", async (importOriginal) => ({
    ...(await importOriginal<typeof import("@/lib/utils/print-host")>()),
    printHtmlInHost: host.printHtmlInHost,
}));

import { apiFetch } from "@/lib/api";
import { PurchaseOrderCandidatesCard } from "@/features/purchase/po/candidates/components/candidates-card";
import { renderCandidatesPrintHtml } from "@/features/purchase/po/candidates/candidates-print";
import type { ResponsePurchaseRmCandidateBucketDTO } from "@erp/shared/purchase/po/candidates/candidates.schema";

const apiFetchMock = vi.mocked(apiFetch);
let client: QueryClient;

function wrapper({ children }: { children: ReactNode }) {
    return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

beforeEach(() => {
    apiFetchMock.mockReset();
    host.printHtmlInHost.mockReset();
    host.printHtmlInHost.mockResolvedValue(undefined);
    client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
});

afterEach(() => {
    cleanup();
    client.clear();
});

describe("PurchaseOrderCandidatesCard", () => {
    test("Cetak / PDF sends the candidate report to the print host in the click task (AC47)", async () => {
        apiFetchMock.mockResolvedValueOnce([
            {
                rm_slug: "rm-a", rm_code: "RM-A", rm_name: "RM A", uom: "KG",
                month: 8, year: 2026, approved_qty: 120,
                work_order_id: 1, work_order_version: 1,
                work_order_status: "APPROVED", work_order_quantity: 120, correction: null,
                supplier_slug: "supplier-local", supplier_name: "Supplier Local", source: "LOCAL",
                unit_price: 1000, currency: "IDR", min_buy: 10, locked_rate: null,
            },
        ]);
        const openSpy = vi.spyOn(window, "open");
        render(
            <PurchaseOrderCandidatesCard category="LOCAL" period={{ month: 8, year: 2026 }} onPeriodChange={vi.fn()} />,
            { wrapper },
        );
        await screen.findByText("RM A");
        const button = screen.getByRole("button", { name: /cetak \/ pdf/i });
        expect(button).not.toHaveProperty("disabled", true);
        fireEvent.click(button);
        expect(host.printHtmlInHost).toHaveBeenCalledTimes(1);
        expect(openSpy).not.toHaveBeenCalled();
        const html = await host.printHtmlInHost.mock.calls[0]![0]();
        expect(html).toContain("Kebutuhan dari WO - Lokal");
        expect(html).toContain("RM A");
        expect(html).toContain("Agustus 2026");
        openSpy.mockRestore();
    });

    test("Cetak / PDF with only locked foreign rows is enabled without fetching the live rate", async () => {
        apiFetchMock.mockImplementation((path) => path === "/purchase/po/candidates/general/local"
            ? Promise.resolve([{
                rm_slug: "rm-b", rm_code: "RM-B", rm_name: "RM B", uom: "KG", month: 8, year: 2026, approved_qty: 10,
                work_order_id: 2, work_order_version: 2, work_order_status: "APPROVED", work_order_quantity: 10, correction: null,
                supplier_slug: "supplier-usd", supplier_name: "Supplier USD", source: "IMPORT", unit_price: 2.5, currency: "USD", min_buy: null,
                locked_rate: { rates: { USD: 15000, CNY: 2100, EUR: 17000, JPY: 100 }, fetched_at: "2026-10-09T01:00:00.000Z" },
            }])
            : Promise.reject(new Error(`unexpected ${String(path)}`)));
        render(<PurchaseOrderCandidatesCard category="LOCAL" period={{ month: 8, year: 2026 }} onPeriodChange={vi.fn()} />, { wrapper });
        await screen.findByText("RM B");
        const button = screen.getByRole("button", { name: /cetak \/ pdf/i });
        expect(button).not.toHaveProperty("disabled", true);
        fireEvent.click(button);
        expect(host.printHtmlInHost).toHaveBeenCalledTimes(1);
        expect(await host.printHtmlInHost.mock.calls[0]![0]()).toContain("kurs terkunci 9/10/2026");
        expect(apiFetchMock).not.toHaveBeenCalledWith("/master/exchange-rates");
    });

    test("shows the print host error under the title when the print cannot start (AC47)", async () => {
        apiFetchMock.mockResolvedValueOnce([{
            rm_slug: "rm-a", rm_code: "RM-A", rm_name: "RM A", uom: "KG", month: 8, year: 2026, approved_qty: 120,
            work_order_id: 1, work_order_version: 1, work_order_status: "APPROVED", work_order_quantity: 120, correction: null,
            supplier_slug: "supplier-local", supplier_name: "Supplier Local", source: "LOCAL", unit_price: 1000, currency: "IDR", min_buy: 10, locked_rate: null,
        }]);
        host.printHtmlInHost.mockRejectedValue(new Error("Pop-up diblokir browser. Izinkan pop-up untuk situs ini, lalu klik tombol cetak lagi."));
        render(<PurchaseOrderCandidatesCard category="LOCAL" period={{ month: 8, year: 2026 }} onPeriodChange={vi.fn()} />, { wrapper });
        await screen.findByText("RM A");
        fireEvent.click(screen.getByRole("button", { name: /cetak \/ pdf/i }));
        expect(await screen.findByText("Pop-up diblokir browser. Izinkan pop-up untuk situs ini, lalu klik tombol cetak lagi.")).toBeDefined();
    });

    test("Cetak / PDF is disabled while the list is empty", async () => {
        apiFetchMock.mockResolvedValueOnce([]);
        render(
            <PurchaseOrderCandidatesCard category="LOCAL" period={{ month: 8, year: 2026 }} onPeriodChange={vi.fn()} />,
            { wrapper },
        );
        await screen.findByText(/tidak ada bahan baku/i);
        expect(screen.getByRole("button", { name: /cetak \/ pdf/i })).toHaveProperty("disabled", true);
    });

    test("renders candidate rows", async () => {
        apiFetchMock.mockResolvedValueOnce([
            {
                rm_slug: "rm-a", rm_code: "RM-A", rm_name: "RM A", uom: "KG",
                month: 8, year: 2026, approved_qty: 120,
                work_order_id: 1, work_order_version: 1,
                work_order_status: "APPROVED", work_order_quantity: 120, correction: null,
                supplier_slug: "supplier-local", supplier_name: "Supplier Local", source: "LOCAL",
                unit_price: 1000, currency: "IDR", min_buy: 10, locked_rate: null,
            },
        ]);
        render(
            <PurchaseOrderCandidatesCard category="LOCAL" period={undefined} onPeriodChange={vi.fn()} />,
            { wrapper },
        );
        expect(await screen.findByText("RM A")).toBeDefined();
        // qty renders inline as "RM-A · Kuantitas WO: 120 KG" in one text node;
        // the row estimate (Rp120.000) also contains "120", so anchor on the label.
        expect(screen.getByText("120 KG")).toBeDefined();
    });

    test("renders empty state when there are no candidates", async () => {
        apiFetchMock.mockResolvedValueOnce([]);
        render(
            <PurchaseOrderCandidatesCard category="LOCAL" period={undefined} onPeriodChange={vi.fn()} />,
            { wrapper },
        );
        expect(await screen.findByText(/tidak ada bahan baku/i)).toBeDefined();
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
        expect(screen.getByText(/tidak ada bahan baku/i)).toBeDefined();
        expect(apiFetchMock).toHaveBeenCalledTimes(2);
    });

    test("queries with the given period instead of an internal current-month default", async () => {
        apiFetchMock.mockResolvedValueOnce([]);
        render(
            <PurchaseOrderCandidatesCard category="LOCAL" period={{ month: 3, year: 2025 }} onPeriodChange={vi.fn()} />,
            { wrapper },
        );
        await screen.findByText(/tidak ada bahan baku/i);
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

    test("Cetak terpilih prints exactly the selected rows, with their totals only (AC46)", async () => {
        const row = (id: string, qty: number): ResponsePurchaseRmCandidateBucketDTO => ({
            rm_slug: `rm-${id}`, rm_code: `RM-${id}`, rm_name: `RM ${id.toUpperCase()}`, uom: "KG", month: 8, year: 2026, approved_qty: qty,
            work_order_id: qty, work_order_version: 1, work_order_status: "APPROVED", work_order_quantity: qty, correction: null,
            supplier_slug: "supplier-local", supplier_name: "Supplier Local", source: "LOCAL", unit_price: 1000, currency: "IDR", min_buy: null, locked_rate: null,
        });
        const rows = [row("a", 10), row("b", 20), row("c", 40)];
        apiFetchMock.mockResolvedValueOnce(rows);
        render(<PurchaseOrderCandidatesCard category="LOCAL" period={{ month: 8, year: 2026 }} onPeriodChange={vi.fn()} />, { wrapper });
        await screen.findByText("RM A");
        for (const name of ["RM A", "RM B"]) fireEvent.click(within(screen.getByText(name).closest("tr")!).getByRole("checkbox"));
        fireEvent.click(within(screen.getByRole("group", { name: "Aksi kandidat terpilih" })).getByRole("button", { name: /Cetak terpilih/ }));
        expect(host.printHtmlInHost).toHaveBeenCalledTimes(1);
        const html = await host.printHtmlInHost.mock.calls[0]![0]();
        expect(html).toBe(renderCandidatesPrintHtml({ category: "LOCAL", period: { month: 8, year: 2026 }, rows: [rows[0]!, rows[1]!], rateSnapshot: undefined, preparedBy: undefined }));
        expect(html).not.toContain("RM C");
        expect(html).toContain("Rp30.000");
        expect(html).not.toContain("Rp70.000");
    });
});

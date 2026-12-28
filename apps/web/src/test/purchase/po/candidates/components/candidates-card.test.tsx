/** @vitest-environment jsdom */
import { describe, test, expect, vi, beforeEach, afterEach } from "vitest";
import { act, cleanup, render, screen, fireEvent, within } from "@testing-library/react";
import { notifyManager, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";

// The list tells a 403 from another read error by `ApiClientError` (T62), so the mock keeps the real class.
vi.mock("@/lib/api", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/lib/api")>()), apiFetch: vi.fn() }));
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
import { itemFields } from "../item-fixtures";

const apiFetchMock = vi.mocked(apiFetch);
let client: QueryClient;

function wrapper({ children }: { children: ReactNode }) {
    return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

beforeEach(() => {
    apiFetchMock.mockReset();
    // The approver boxes read their own endpoint after the list; no approver by default.
    apiFetchMock.mockImplementation((path) => path.endsWith("/approvers") ? Promise.resolve({ approvers: [], sign_off: { status: "UNSIGNED", signer_name: null, signature_url: null, signed_at: null }, approver_sign_off: null, units: [] }) : Promise.reject(new Error(`unexpected ${String(path)}`)));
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
                ...itemFields("rm-a", "RM A", "RM-A"),
                month: 8, year: 2026, approved_qty: 120,
                work_order_id: 1, work_order_version: 1,
                work_order_released: true, work_order_status: "APPROVED", work_order_quantity: 120, correction: null,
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
                ...itemFields("rm-b", "RM B", "RM-B"), month: 8, year: 2026, approved_qty: 10,
                work_order_id: 2, work_order_version: 2, work_order_released: true, work_order_status: "APPROVED", work_order_quantity: 10, correction: null,
                supplier_slug: "supplier-usd", supplier_name: "Supplier USD", source: "IMPORT", unit_price: 2.5, currency: "USD", min_buy: null,
                locked_rate: { rates: { USD: 15000, CNY: 2100, EUR: 17000, JPY: 100 }, fetched_at: "2026-10-09T01:00:00.000Z" },
            }])
            : path === "/purchase/po/candidates/general/local/approvers" ? Promise.resolve({ approvers: [], sign_off: { status: "UNSIGNED", signer_name: null, signature_url: null, signed_at: null }, approver_sign_off: null, units: [] })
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
            ...itemFields("rm-a", "RM A", "RM-A"), month: 8, year: 2026, approved_qty: 120,
            work_order_id: 1, work_order_version: 1, work_order_released: true, work_order_status: "APPROVED", work_order_quantity: 120, correction: null,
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
                ...itemFields("rm-a", "RM A", "RM-A"),
                month: 8, year: 2026, approved_qty: 120,
                work_order_id: 1, work_order_version: 1,
                work_order_released: true, work_order_status: "APPROVED", work_order_quantity: 120, correction: null,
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
        // The list (twice: error, retry) and, once the list loads, the approvers read for the "Status unit" region (AC38):
        // an empty list can hide DRAFT units, so the unit rows load also then.
        await vi.waitFor(() => expect(apiFetchMock).toHaveBeenCalledTimes(3));
        expect(String(apiFetchMock.mock.calls[2]?.[0])).toBe("/purchase/po/candidates/general/local/approvers");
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
            ...itemFields(`rm-${id}`, `RM ${id.toUpperCase()}`, `RM-${id}`), month: 8, year: 2026, approved_qty: qty,
            work_order_id: qty, work_order_version: 1, work_order_released: true, work_order_status: "APPROVED", work_order_quantity: qty, correction: null,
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
        expect(html).toBe(renderCandidatesPrintHtml({ category: "LOCAL", period: { month: 8, year: 2026 }, rows: [rows[0]!, rows[1]!], rateSnapshot: undefined, preparedBy: undefined, approvals: { approvers: [], sign_off: { status: "UNSIGNED", signer_name: null, signature_url: null, signed_at: null }, approver_sign_off: null, units: [] }, partial: true }));
        expect(html).not.toContain("RM C");
        expect(html).toContain("Rp30.000");
        expect(html).not.toContain("Rp70.000");
    });

    describe("approver boxes (BR15)", () => {
        const approvedRow: ResponsePurchaseRmCandidateBucketDTO = {
            ...itemFields("rm-a", "RM A", "RM-A"), month: 8, year: 2026, approved_qty: 120,
            work_order_id: 1, work_order_version: 1, work_order_released: true, work_order_status: "APPROVED", work_order_quantity: 120, correction: null,
            supplier_slug: "supplier-local", supplier_name: "Supplier Local", source: "LOCAL", unit_price: 1000, currency: "IDR", min_buy: 10, locked_rate: null,
        };
        // The approver sign-off of the main group (BR15, BR20), not a per-WO approval.
        const C = { signer_name: "Nama C", signature_url: "https://files.example.com/c.png", signed_at: "2026-11-22T03:00:00.000Z" };
        const SIGNED = { status: "VALID", signer_name: "Nama P", signature_url: "https://files.example.com/p.png", signed_at: "2026-11-23T03:15:00.000Z" };
        const UNSIGNED = { status: "UNSIGNED", signer_name: null, signature_url: null, signed_at: null };
        const mockApi = (approver_sign_off: unknown, sign_off: unknown = SIGNED) => apiFetchMock.mockImplementation((path) => path === "/purchase/po/candidates/general/local"
            ? Promise.resolve([approvedRow])
            : path === "/purchase/po/candidates/general/local/approvers" ? Promise.resolve({ approvers: [], sign_off, approver_sign_off, units: [] })
            : Promise.reject(new Error(`unexpected ${String(path)}`)));

        test("AC36: shows Dibuat Oleh (the main group signer with the image), Diketahui Oleh (the approver sign-off), and the fixed Disetujui Oleh", async () => {
            mockApi(C);
            render(<PurchaseOrderCandidatesCard category="LOCAL" period={{ month: 8, year: 2026 }} onPeriodChange={vi.fn()} />, { wrapper });

            const section = await screen.findByRole("region", { name: "Dibuat, diketahui, dan disetujui oleh" });

            expect(within(section).getAllByText(/Oleh$/).map((node) => node.textContent)).toEqual(["Dibuat Oleh", "Diketahui Oleh", "Disetujui Oleh"]);
            expect(within(section).getByText("Nama P")).toBeTruthy();
            expect(within(section).getByRole("img", { name: "Tanda tangan Nama P" }).getAttribute("src")).toBe("https://files.example.com/p.png");
            expect(within(section).getByText("Nama C")).toBeTruthy();
            expect(within(section).getByText("( Direktur / CSCO )")).toBeTruthy();
            expect(within(section).queryByRole("button")).toBeNull();
            expect(apiFetchMock).toHaveBeenCalledWith("/purchase/po/candidates/general/local/approvers", { searchParams: { month: 8, year: 2026 } });
        });

        test("AC25: shows Diketahui Oleh without a name when no Work Order of the list is approved", async () => {
            mockApi(null, UNSIGNED);
            render(<PurchaseOrderCandidatesCard category="LOCAL" period={{ month: 8, year: 2026 }} onPeriodChange={vi.fn()} />, { wrapper });
            await screen.findByText("RM A");
            await vi.waitFor(() => expect(apiFetchMock).toHaveBeenCalledWith("/purchase/po/candidates/general/local/approvers", expect.anything()));

            const section = await screen.findByRole("region", { name: "Dibuat, diketahui, dan disetujui oleh" });
            expect(within(section).getByText("( Head Dept / Manager )")).toBeTruthy();
            expect(within(section).getByText("( Direktur / CSCO )")).toBeTruthy();
            expect(within(section).queryByText(/Nama/)).toBeNull();
            // AC37: an unsigned main group
            expect(within(section).getByText("Belum ditandatangani")).toBeTruthy();
        });

        test("AC24: the print reads the approvers again and prints their boxes with the main group sign-off in Dibuat Oleh", async () => {
            mockApi(C);
            render(<PurchaseOrderCandidatesCard category="LOCAL" period={{ month: 8, year: 2026 }} onPeriodChange={vi.fn()} />, { wrapper });
            await screen.findByRole("region", { name: "Dibuat, diketahui, dan disetujui oleh" });
            const before = apiFetchMock.mock.calls.filter(([path]) => String(path).endsWith("/approvers")).length;

            fireEvent.click(screen.getByRole("button", { name: /cetak \/ pdf/i }));
            const html = await host.printHtmlInHost.mock.calls[0]![0]();

            expect(apiFetchMock.mock.calls.filter(([path]) => String(path).endsWith("/approvers")).length).toBe(before + 1);
            expect(html).toContain("Dibuat Oleh");
            expect(html).toContain("Nama P");
            expect(html).toContain("Nama C");
            expect(html).toContain('<img class="sign-img" src="https://files.example.com/c.png"');
        });

        test("shows an error with a retry button when the approvers cannot load", async () => {
            apiFetchMock.mockImplementation((path) => path === "/purchase/po/candidates/general/local"
                ? Promise.resolve([approvedRow])
                : Promise.reject(new Error("gagal")));
            render(<PurchaseOrderCandidatesCard category="LOCAL" period={{ month: 8, year: 2026 }} onPeriodChange={vi.fn()} />, { wrapper });

            expect(await screen.findByText("Tanda tangan tidak dapat dimuat")).toBeTruthy();
            expect(screen.getByRole("button", { name: "Coba lagi" })).toBeTruthy();
        });

        test("opens no print and shows the message when the approvers fail", async () => {
            let approverCalls = 0;
            apiFetchMock.mockImplementation((path) => {
                if (path === "/purchase/po/candidates/general/local") return Promise.resolve([approvedRow]);
                approverCalls += 1;
                return approverCalls === 1 ? Promise.resolve({ approvers: [], sign_off: SIGNED, approver_sign_off: C, units: [] }) : Promise.reject(new Error("Tanda tangan gagal"));
            });
            host.printHtmlInHost.mockImplementation(async (load: () => Promise<string>) => { await load(); });
            render(<PurchaseOrderCandidatesCard category="LOCAL" period={{ month: 8, year: 2026 }} onPeriodChange={vi.fn()} />, { wrapper });
            await screen.findByRole("region", { name: "Dibuat, diketahui, dan disetujui oleh" });

            fireEvent.click(screen.getByRole("button", { name: /cetak \/ pdf/i }));

            expect(await screen.findByText(/Tanda tangan gagal/)).toBeTruthy();
        });
    });

    test("F2: Cetak terpilih with part of the list adds the partial note; Cetak / PDF does not", async () => {
        const row = (id: string, qty: number): ResponsePurchaseRmCandidateBucketDTO => ({
            ...itemFields(`rm-${id}`, `RM ${id.toUpperCase()}`, `RM-${id}`), month: 8, year: 2026, approved_qty: qty,
            work_order_id: qty, work_order_version: 1, work_order_released: true, work_order_status: "APPROVED", work_order_quantity: qty, correction: null,
            supplier_slug: "supplier-local", supplier_name: "Supplier Local", source: "LOCAL", unit_price: 1000, currency: "IDR", min_buy: null, locked_rate: null,
        });
        apiFetchMock.mockResolvedValueOnce([row("a", 10), row("b", 20)]);
        render(<PurchaseOrderCandidatesCard category="LOCAL" period={{ month: 8, year: 2026 }} onPeriodChange={vi.fn()} />, { wrapper });
        await screen.findByText("RM A");

        fireEvent.click(screen.getByRole("button", { name: /cetak \/ pdf/i }));
        const whole = await host.printHtmlInHost.mock.calls[0]![0]();
        fireEvent.click(within(screen.getByText("RM A").closest("tr")!).getByRole("checkbox"));
        fireEvent.click(within(screen.getByRole("group", { name: "Aksi kandidat terpilih" })).getByRole("button", { name: /Cetak terpilih/ }));
        const partial = await host.printHtmlInHost.mock.calls[1]![0]();

        expect(whole).not.toContain("Tanda tangan berlaku");
        expect(partial).toContain("Tanda tangan berlaku untuk seluruh Rekomendasi, bukan hanya baris yang dicetak.");
    });
});

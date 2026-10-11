/** @vitest-environment jsdom */
import { describe, test, expect, vi, beforeEach } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useQuery } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { apiFetch } from "@/lib/api";
import { RmCandidatesList } from "@/features/purchase/po/candidates/components/candidates-list";
import { candidatesQueries } from "@/features/purchase/po/candidates/candidates.queries";
import { PERMISSIONS } from "@/shared/permissions";
import type { PermissionKey } from "@/shared/permissions";

import type { ResponsePurchaseRmCandidateBucketDTO } from "@erp/shared/purchase/po/candidates/candidates.schema";

vi.mock("@/lib/api", () => ({ apiFetch: vi.fn() }));
const permissionMock = vi.hoisted(() => ({ has: vi.fn<(perm: PermissionKey) => boolean>(() => true) }));
vi.mock("@/features/auth/use.permissions", () => ({ usePermissions: () => permissionMock }));
const apiFetchMock = vi.mocked(apiFetch);
function Wrapper({ children }: { children: ReactNode }) { return <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>{children}</QueryClientProvider>; }
function Panel() { const query = useQuery(candidatesQueries.list("FRAGRANCE", { month: 8, year: 2026 })); return <RmCandidatesList scope="FRAGRANCE" title="RM Fragrance Perlu Diorder" subtitle="RM fragrance dengan Work Order disetujui periode berjalan." data={query.data} isLoading={query.isLoading} isError={query.isError} refetch={() => { void query.refetch(); }} readPerm={PERMISSIONS.purchase.fragranceRead} createPerm={PERMISSIONS.purchase.fragranceWrite} />; }
const candidate: ResponsePurchaseRmCandidateBucketDTO = {
    rm_slug: "rm-a", rm_code: "RM-A", rm_name: "RM A", uom: "KG",
    month: 8, year: 2026, approved_qty: 120,
    work_order_id: 1, work_order_version: 1,
    work_order_status: "APPROVED", work_order_quantity: 120, correction: null,
    supplier_slug: "sup-a", supplier_name: "Supplier A", source: "LOCAL",
    unit_price: 1500, currency: "IDR", min_buy: null, locked_rate: null,
};
function StaticPanel({ local = false, detailPerm, row }: { local?: boolean; detailPerm?: typeof PERMISSIONS.purchase.localRead; row?: typeof candidate }) {
    return <RmCandidatesList scope={local ? "LOCAL" : "FRAGRANCE"} title="RM Perlu Diorder" subtitle="Daftar kandidat" data={[row ?? candidate]} isLoading={false} isError={false} refetch={() => undefined} readPerm={local ? PERMISSIONS.purchase.localRead : PERMISSIONS.purchase.fragranceRead} createPerm={local ? PERMISSIONS.purchase.localWrite : PERMISSIONS.purchase.fragranceWrite} detailPerm={detailPerm} />;
}
beforeEach(() => { apiFetchMock.mockReset(); permissionMock.has.mockReset(); permissionMock.has.mockReturnValue(true); });
describe("RmCandidatesList", () => {
    test("local-read-only user sees the scoped Detail", () => { permissionMock.has.mockImplementation((perm) => perm === PERMISSIONS.purchase.localRead); render(<StaticPanel local detailPerm={PERMISSIONS.purchase.localRead} />, { wrapper: Wrapper }); expect(screen.getByText("RM A")).toBeDefined(); expect(screen.getByRole("button", { name: "Detail RM A" })).toBeDefined(); });
    test("another category cannot see a local candidate list", () => { permissionMock.has.mockImplementation((perm) => perm === PERMISSIONS.purchase.importRead); render(<StaticPanel local detailPerm={PERMISSIONS.purchase.localRead} />, { wrapper: Wrapper }); expect(screen.queryByText("RM A")).toBeNull(); });
    test("fragrance-read-only user sees scoped Detail", () => { permissionMock.has.mockImplementation((perm) => perm === PERMISSIONS.purchase.fragranceRead); render(<StaticPanel />, { wrapper: Wrapper }); expect(screen.getByRole("button", { name: "Detail RM A" })).toBeDefined(); });
    test("renders bucket rows and supplier with status badge", async () => {
        apiFetchMock.mockResolvedValueOnce([candidate]);
        render(<Panel />, { wrapper: Wrapper });
        expect(await screen.findByText("RM A")).toBeDefined();
        expect(screen.getByText(/Supplier A/)).toBeDefined();
        expect(screen.getByText("APPROVED")).toBeDefined();
        expect(screen.getByText(/Kuantitas WO: 120/)).toBeDefined();
    });
    test("renders DRAFT status badge for draft candidate", () => {
        const draftCandidate = { ...candidate, work_order_status: "DRAFT" as const };
        render(<StaticPanel row={draftCandidate} />, { wrapper: Wrapper });
        expect(screen.getByText("DRAFT")).toBeDefined();
    });
    test("calls fragrance endpoint", async () => { apiFetchMock.mockResolvedValueOnce([]); render(<Panel />, { wrapper: Wrapper }); await screen.findByText(/tidak ada rm/i); expect(apiFetchMock).toHaveBeenCalledWith("/purchase/po/candidates/fragrance", { searchParams: { month: 8, year: 2026 } }); });
    test("renders error retry", async () => { apiFetchMock.mockRejectedValueOnce(new Error("network")); render(<Panel />, { wrapper: Wrapper }); expect(await screen.findByRole("button", { name: /coba lagi/i })).toBeDefined(); });
    test("renders title, subtitle, and explicit empty state", async () => { apiFetchMock.mockResolvedValueOnce([]); render(<Panel />, { wrapper: Wrapper }); expect(screen.getByRole("heading", { name: "RM Fragrance Perlu Diorder" })).toBeDefined(); expect(screen.getByText("RM fragrance dengan Work Order disetujui periode berjalan.")).toBeDefined(); expect(await screen.findByText(/tidak ada rm/i)).toBeDefined(); });
    test("labels each row detail action", async () => { apiFetchMock.mockResolvedValueOnce([candidate]); render(<Panel />, { wrapper: Wrapper }); expect(await screen.findByRole("button", { name: "Detail RM A" })).toBeDefined(); });
    test("fragrance detail uses scoped comparison", async () => {
        apiFetchMock
            .mockResolvedValueOnce([candidate])
            .mockResolvedValueOnce({ rm_slug: "rm-a", rm_code: "RM-A", rm_name: "RM A", uom: "KG", suppliers: [] })
            .mockResolvedValueOnce({ id: "rate", base: "IDR", rates: { USD: 16000, CNY: 2200, EUR: 17500, JPY: 108 }, fetched_at: "2026-08-31T00:00:00.000Z", stale: false });
        render(<Panel />, { wrapper: Wrapper });
        fireEvent.click(await screen.findByRole("button", { name: "Detail RM A" }));
        await screen.findByText(/belum ada supplier/i);
        expect(apiFetchMock).toHaveBeenCalledWith("/purchase/po/candidates/fragrance/rm-a/suppliers");
        expect(apiFetchMock).not.toHaveBeenCalledWith("/purchase/po/candidates/rm-a/suppliers");
    });
    test("shows the per-row estimate and the IDR grand total without fetching rates", () => {
        render(<StaticPanel />, { wrapper: Wrapper });
        expect(screen.getByText(/Estimasi: Rp180\.000/)).toBeDefined();
        expect(screen.getByText("Estimasi Pembayaran")).toBeDefined();
        expect(screen.getByText("Total IDR")).toBeDefined();
        expect(screen.getByText("Rp180.000")).toBeDefined();
        expect(screen.queryByText(/Setara IDR/)).toBeNull();
        expect(apiFetchMock).not.toHaveBeenCalled();
    });
    test("foreign supplier rows add a per-currency bucket and an IDR approximation from the rate snapshot", async () => {
        const usdRow = { ...candidate, rm_slug: "rm-b", rm_name: "RM B", work_order_quantity: 10, unit_price: 2.5, currency: "USD" as const, source: "IMPORT" as const };
        apiFetchMock.mockImplementation((path) => {
            if (path === "/purchase/po/candidates/fragrance") return Promise.resolve([candidate, usdRow]);
            if (path === "/master/exchange-rates") return Promise.resolve({ id: "9b0f6c2e-1f6a-4c3e-9f0e-2b5f4a7d8c11", base: "IDR", rates: { USD: 16000, CNY: 2200, EUR: 17500, JPY: 108 }, fetched_at: "2026-08-31T00:00:00.000Z", stale: false });
            return Promise.reject(new Error(`unexpected ${String(path)}`));
        });
        render(<Panel />, { wrapper: Wrapper });
        expect(await screen.findByText(/Estimasi: \$25,00 USD ≈ Rp400\.000/)).toBeDefined();
        expect(screen.getByText("Rp180.000")).toBeDefined();
        expect(screen.getByText("$25,00 USD")).toBeDefined();
        expect(screen.getByText("Total IDR")).toBeDefined();
        expect(screen.getByText("Total USD")).toBeDefined();
        expect(screen.getByText(/Setara IDR/)).toBeDefined();
        expect(await screen.findByText(/≈ Rp580\.000/)).toBeDefined();
        expect(screen.getByText(/USD 1 = Rp16\.000 · kurs master/)).toBeDefined();
        expect(apiFetchMock).toHaveBeenCalledWith("/master/exchange-rates");
    });
    test("missing rate hides the IDR approximation and names the currency", async () => {
        const usdRow = { ...candidate, rm_slug: "rm-b", rm_name: "RM B", work_order_quantity: 10, unit_price: 2.5, currency: "USD" as const, source: "IMPORT" as const };
        apiFetchMock.mockImplementation((path) => {
            if (path === "/purchase/po/candidates/fragrance") return Promise.resolve([candidate, usdRow]);
            return Promise.reject(new Error("rates down"));
        });
        render(<Panel />, { wrapper: Wrapper });
        expect(await screen.findByText(/Kurs USD belum tersedia/)).toBeDefined();
        expect(screen.queryByText(/≈ Rp/)).toBeNull();
    });
    test("Detail sheet of a DRAFT foreign-currency Work Order fetches the rate and converts the estimate", async () => {
        const usdDraft = { ...candidate, work_order_status: "DRAFT" as const, work_order_quantity: 10, unit_price: 2.5, currency: "USD" as const, source: "IMPORT" as const };
        apiFetchMock.mockImplementation((path) => path === "/master/exchange-rates"
            ? Promise.resolve({ id: "9b0f6c2e-1f6a-4c3e-9f0e-2b5f4a7d8c11", base: "IDR", rates: { USD: 16000, CNY: 2200, EUR: 17500, JPY: 108 }, fetched_at: "2026-08-31T00:00:00.000Z", stale: false })
            : Promise.reject(new Error(`unexpected ${String(path)}`)));
        render(<StaticPanel row={usdDraft} />, { wrapper: Wrapper });
        fireEvent.click(screen.getByRole("button", { name: "Detail RM A" }));
        expect(await screen.findByText("Estimasi Harga")).toBeDefined();
        expect(await screen.findByText("≈ Rp400.000")).toBeDefined();
        expect(apiFetchMock).not.toHaveBeenCalledWith(expect.stringContaining("/suppliers"));
    });
    test("Detail sheet shows the row estimate even for a DRAFT Work Order", async () => {
        const draftCandidate = { ...candidate, work_order_status: "DRAFT" as const };
        render(<StaticPanel row={draftCandidate} />, { wrapper: Wrapper });
        fireEvent.click(screen.getByRole("button", { name: "Detail RM A" }));
        expect(await screen.findByText("Estimasi Harga")).toBeDefined();
        expect(screen.getAllByText("Rp180.000").length).toBeGreaterThanOrEqual(2);
        expect(apiFetchMock).not.toHaveBeenCalled();
    });
    test("retry action refetches the query", async () => { apiFetchMock.mockRejectedValueOnce(new Error("network")); render(<Panel />, { wrapper: Wrapper }); const retry = await screen.findByRole("button", { name: /coba lagi/i }); fireEvent.click(retry); expect(apiFetchMock).toHaveBeenCalledTimes(2); });
});

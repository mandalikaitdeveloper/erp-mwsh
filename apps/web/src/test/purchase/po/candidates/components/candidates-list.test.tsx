/** @vitest-environment jsdom */
import { describe, test, expect, vi, beforeEach } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useQuery } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { apiFetch } from "@/lib/api";
import { RmCandidatesList } from "@/features/purchase/po/candidates/components/candidates-list";
import { candidatesQueries } from "@/features/purchase/po/candidates/candidates.queries";
import { PERMISSIONS } from "@/shared/permissions";
import type { PermissionKey } from "@/shared/permissions";

import type { ResponsePurchaseRmCandidateBucketDTO } from "@erp/shared/purchase/po/candidates/candidates.schema";
import { itemFields, itemIdOf } from "../item-fixtures";

vi.mock("@/lib/api", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/lib/api")>()), apiFetch: vi.fn() }));
const permissionMock = vi.hoisted(() => ({ has: vi.fn<(perm: PermissionKey) => boolean>(() => true) }));
vi.mock("@/features/auth/use.permissions", () => ({ usePermissions: () => permissionMock }));
const apiFetchMock = vi.mocked(apiFetch);
function Wrapper({ children }: { children: ReactNode }) { return <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>{children}</QueryClientProvider>; }
function Panel() { const query = useQuery(candidatesQueries.list("FRAGRANCE", { month: 8, year: 2026 })); return <RmCandidatesList scope="FRAGRANCE" viewKey="FRAGRANCE:2026-8" title="RM Fragrance Perlu Diorder" subtitle="RM fragrance dengan Work Order disetujui periode berjalan." data={query.data} isLoading={query.isLoading} isError={query.isError} refetch={() => { void query.refetch(); }} readPerm={PERMISSIONS.purchase.fragranceRead} createPerm={PERMISSIONS.purchase.fragranceWrite} />; }
const candidate: ResponsePurchaseRmCandidateBucketDTO = {
    ...itemFields("rm-a", "RM A", "RM-A"),
    month: 8, year: 2026, approved_qty: 120,
    work_order_id: 1, work_order_version: 1,
    work_order_released: true, work_order_status: "APPROVED", work_order_quantity: 120, correction: null,
    supplier_slug: "sup-a", supplier_name: "Supplier A", source: "LOCAL",
    unit_price: 1500, currency: "IDR", min_buy: null, locked_rate: null,
};
function StaticPanel({ local = false, detailPerm, row, rows }: { local?: boolean; detailPerm?: typeof PERMISSIONS.purchase.localRead; row?: typeof candidate; rows?: (typeof candidate)[] }) {
    return <RmCandidatesList scope={local ? "LOCAL" : "FRAGRANCE"} viewKey="test" title="RM Perlu Diorder" subtitle="Daftar kandidat" data={rows ?? [row ?? candidate]} isLoading={false} isError={false} refetch={() => undefined} readPerm={local ? PERMISSIONS.purchase.localRead : PERMISSIONS.purchase.fragranceRead} createPerm={local ? PERMISSIONS.purchase.localWrite : PERMISSIONS.purchase.fragranceWrite} detailPerm={detailPerm} />;
}
beforeEach(() => { apiFetchMock.mockReset(); permissionMock.has.mockReset(); permissionMock.has.mockReturnValue(true); });
// The shared selection column (wo-single-approval AC24) doubles the jsdom render of this table (about 350 ms alone).
// In the full parallel test:ui run, the first async render then passes the 1 s default (2026-11-14, 3 of 3 runs).
const FIRST_RENDER_TIMEOUT_MS = 3_000;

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
        expect(screen.getByText("120 KG")).toBeDefined();
    });
    // T21 (AC5 screen part): an item Work Order shows SKU first, the name with its type chip, and the quantity in the item unit.
    test("item Work Order row: column SKU first, Nama with chip FG, quantity in the item unit; search finds the SKU", () => {
        const itemRow = { ...candidate, ...itemFields("shr-10", "Shirt Ten", "SHR-10", "ROLL", "FG") };
        render(<StaticPanel rows={[itemRow, { ...candidate, work_order_id: 2 }]} />, { wrapper: Wrapper });
        const headers = screen.getAllByRole("columnheader").map((header) => header.textContent);
        expect(headers.indexOf("SKU")).toBeLessThan(headers.indexOf("Nama"));
        expect(headers).not.toContain("Bahan Baku / Barcode");
        const tr = screen.getByText("SHR-10").closest("tr") as HTMLElement;
        expect(within(tr).getByText("Shirt Ten")).toBeDefined();
        expect(within(tr).getByText("FG")).toBeDefined();
        expect(within(tr).getByText("120 ROLL")).toBeDefined();
        fireEvent.change(screen.getByPlaceholderText("Cari SKU, nama item, atau supplier..."), { target: { value: "shr-10" } });
        expect(screen.queryByText("RM A")).toBeNull();
        expect(screen.getByText("Shirt Ten")).toBeDefined();
    });
    // wo-single-approval AC25 (2026-11-13): single approval stays beside the shared selection column.
    test("a DRAFT candidate keeps single approval; the selection toolbar shows only after a row is ticked", () => {
        const draftCandidate = { ...candidate, work_order_status: "DRAFT" as const };
        render(<StaticPanel row={draftCandidate} />, { wrapper: Wrapper });
        expect(screen.getByText("DRAFT")).toBeDefined();
        expect(screen.getAllByRole("checkbox", { name: "Select row" })).toHaveLength(1);
        expect(screen.queryByRole("group", { name: "Aksi kandidat terpilih" })).toBeNull();
        fireEvent.click(screen.getByRole("button", { name: "Detail RM A" }));
        expect(screen.getByRole("button", { name: "Setujui WO" })).toBeDefined();
    });
    test("calls fragrance endpoint", async () => { apiFetchMock.mockResolvedValueOnce([]); render(<Panel />, { wrapper: Wrapper }); await screen.findByText(/tidak ada bahan baku/i); expect(apiFetchMock).toHaveBeenCalledWith("/purchase/po/candidates/fragrance", { searchParams: { month: 8, year: 2026 } }); });
    test("renders error retry", async () => { apiFetchMock.mockRejectedValueOnce(new Error("network")); render(<Panel />, { wrapper: Wrapper }); expect(await screen.findByRole("button", { name: /coba lagi/i })).toBeDefined(); });
    test("renders title, subtitle, and explicit empty state", async () => { apiFetchMock.mockResolvedValueOnce([]); render(<Panel />, { wrapper: Wrapper }); expect(screen.getByRole("heading", { name: "RM Fragrance Perlu Diorder" })).toBeDefined(); expect(screen.getByText("RM fragrance dengan Work Order disetujui periode berjalan.")).toBeDefined(); expect(await screen.findByText(/tidak ada bahan baku/i)).toBeDefined(); });
    test("labels each row detail action", async () => { apiFetchMock.mockResolvedValueOnce([candidate]); render(<Panel />, { wrapper: Wrapper }); expect(await screen.findByRole("button", { name: "Detail RM A" })).toBeDefined(); });
    test("fragrance detail uses scoped comparison", async () => {
        apiFetchMock
            .mockResolvedValueOnce([candidate])
            .mockResolvedValueOnce({ ...itemFields("rm-a", "RM A", "RM-A"), suppliers: [] })
            .mockResolvedValueOnce({ id: "rate", base: "IDR", rates: { USD: 16000, CNY: 2200, EUR: 17500, JPY: 108 }, fetched_at: "2026-08-31T00:00:00.000Z", stale: false });
        render(<Panel />, { wrapper: Wrapper });
        fireEvent.click(await screen.findByRole("button", { name: "Detail RM A" }));
        await screen.findByText(/belum ada supplier/i);
        expect(apiFetchMock).toHaveBeenCalledWith(`/purchase/po/candidates/fragrance/${itemIdOf("rm-a")}/suppliers`);
        expect(apiFetchMock).not.toHaveBeenCalledWith(`/purchase/po/candidates/${itemIdOf("rm-a")}/suppliers`);
    });
    test("shows the per-row estimate and the IDR grand total without fetching rates", () => {
        render(<StaticPanel />, { wrapper: Wrapper });
        expect(screen.getByText("Estimasi Pembayaran")).toBeDefined();
        expect(screen.getByText("Total IDR")).toBeDefined();
        // Row estimate cell + grand total.
        expect(screen.getAllByText("Rp180.000").length).toBe(2);
        expect(screen.queryByText(/Setara IDR/)).toBeNull();
        expect(apiFetchMock).not.toHaveBeenCalled();
    });
    // ARC item (contract a02e874df5): null price fields mean hidden. The row stays, shows "-", and stays out of the totals.
    test("a hidden price row shows '-' for Harga/Unit and Estimasi, stays visible, and the totals skip it", () => {
        const hiddenRow = { ...candidate, ...itemFields("rm-h", "RM Hidden", "RM-H"), work_order_id: 2, unit_price: null, currency: null };
        render(<StaticPanel rows={[candidate, hiddenRow]} />, { wrapper: Wrapper });
        const tr = screen.getByText("RM-H").closest("tr") as HTMLElement;
        expect(within(tr).getByText("RM Hidden")).toBeDefined();
        const cells = within(tr).getAllByRole("cell").map((cell) => cell.textContent);
        expect(cells.filter((text) => text === "-").length).toBeGreaterThanOrEqual(3); // Min. Order, Harga/Unit, Estimasi
        expect(within(tr).queryByText(/Rp0/)).toBeNull();
        expect(screen.getByText("Total IDR")).toBeDefined();
        expect(screen.getAllByText("Rp180.000").length).toBe(2); // priced row estimate + grand total
        // D4: the total skips the hidden price, so it is the subtotal of the visible prices with both counts.
        expect(screen.getByText("Subtotal Estimasi (harga terlihat)")).toBeDefined();
        expect(screen.getByText(/1 kandidat dihitung, 1 kandidat tanpa harga tidak dihitung/)).toBeDefined();
        expect(screen.queryByText(/Akumulasi/)).toBeNull();
        expect(apiFetchMock).not.toHaveBeenCalled();
    });
    test("a list of hidden price rows shows no totals block and does not fetch rates", () => {
        const hiddenRow = { ...candidate, unit_price: null, currency: null };
        render(<StaticPanel row={hiddenRow} />, { wrapper: Wrapper });
        expect(screen.getByText("RM A")).toBeDefined();
        expect(screen.queryByText("Total IDR")).toBeNull();
        expect(screen.queryByText(/NaN|Rp0/)).toBeNull();
        expect(apiFetchMock).not.toHaveBeenCalled();
    });
    test("Detail sheet of a hidden price row opens without a price estimate", async () => {
        const hiddenRow = { ...candidate, work_order_status: "DRAFT" as const, unit_price: null, currency: null };
        render(<StaticPanel row={hiddenRow} />, { wrapper: Wrapper });
        fireEvent.click(screen.getByRole("button", { name: "Detail RM A" }));
        expect(await screen.findByRole("button", { name: "Setujui WO" })).toBeDefined();
        expect(screen.queryByText("Estimasi Harga")).toBeNull();
        expect(apiFetchMock).not.toHaveBeenCalled();
    });
    test("foreign supplier rows add a per-currency bucket and an IDR approximation from the rate snapshot", async () => {
        const usdRow = { ...candidate, ...itemFields("rm-b", "RM B", "RM-B"), work_order_quantity: 10, unit_price: 2.5, currency: "USD" as const, source: "IMPORT" as const };
        apiFetchMock.mockImplementation((path) => {
            if (path === "/purchase/po/candidates/fragrance") return Promise.resolve([candidate, usdRow]);
            if (path === "/master/exchange-rates") return Promise.resolve({ id: "9b0f6c2e-1f6a-4c3e-9f0e-2b5f4a7d8c11", base: "IDR", rates: { USD: 16000, CNY: 2200, EUR: 17500, JPY: 108 }, fetched_at: "2026-08-31T00:00:00.000Z", stale: false });
            return Promise.reject(new Error(`unexpected ${String(path)}`));
        });
        render(<Panel />, { wrapper: Wrapper });
        expect(await screen.findByText(/≈ Rp400\.000 · kurs live \(belum terkunci\) 31\/8\/2026/, undefined, { timeout: FIRST_RENDER_TIMEOUT_MS })).toBeDefined();
        expect(screen.getAllByText("Rp180.000").length).toBe(2);
        expect(screen.getAllByText("$25,00 USD").length).toBe(2);
        expect(screen.getByText("Total IDR")).toBeDefined();
        expect(screen.getByText("Total USD")).toBeDefined();
        expect(screen.getByText(/Setara IDR/)).toBeDefined();
        expect(await screen.findByText(/≈ Rp580\.000/)).toBeDefined();
        expect(screen.getByText(/USD 1 = Rp16\.000 · kurs live \(belum terkunci\) 31\/8\/2026/)).toBeDefined();
        expect(apiFetchMock).toHaveBeenCalledWith("/master/exchange-rates");
    });
    test("missing rate hides the IDR approximation and names the currency", async () => {
        const usdRow = { ...candidate, ...itemFields("rm-b", "RM B", "RM-B"), work_order_quantity: 10, unit_price: 2.5, currency: "USD" as const, source: "IMPORT" as const };
        apiFetchMock.mockImplementation((path) => {
            if (path === "/purchase/po/candidates/fragrance") return Promise.resolve([candidate, usdRow]);
            return Promise.reject(new Error("rates down"));
        });
        render(<Panel />, { wrapper: Wrapper });
        expect(await screen.findByText(/Kurs USD belum tersedia/, undefined, { timeout: FIRST_RENDER_TIMEOUT_MS })).toBeDefined();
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
    test("APPROVED foreign row uses its locked rate with the lock date and does not fetch the live rate", async () => {
        const lockedRow = { ...candidate, ...itemFields("rm-b", "RM B", "RM-B"), work_order_quantity: 10, unit_price: 2.5, currency: "USD" as const, source: "IMPORT" as const,
            locked_rate: { rates: { USD: 15000, CNY: 2100, EUR: 17000, JPY: 100 }, fetched_at: new Date("2026-10-09T01:00:00.000Z") } };
        render(<StaticPanel row={lockedRow} />, { wrapper: Wrapper });
        expect(screen.getByText(/≈ Rp375\.000 · kurs terkunci 9\/10\/2026/)).toBeDefined();
        expect(screen.getByText(/USD 1 = Rp15\.000 · kurs terkunci 9\/10\/2026/)).toBeDefined();
        // Audit #7: the locked rate is an estimate; the PO uses the rate at PO approval.
        expect(screen.getByText(/PO memakai kurs kesepakatan yang diisi saat Tambah ke PO/)).toBeDefined();
        expect(apiFetchMock).not.toHaveBeenCalled();
    });
    test("APPROVED foreign row without a snapshot falls back to the live rate labelled belum terkunci", async () => {
        const unlockedRow = { ...candidate, ...itemFields("rm-b", "RM B", "RM-B"), work_order_quantity: 10, unit_price: 2.5, currency: "USD" as const, source: "IMPORT" as const, locked_rate: null };
        apiFetchMock.mockImplementation((path) => path === "/master/exchange-rates"
            ? Promise.resolve({ id: "9b0f6c2e-1f6a-4c3e-9f0e-2b5f4a7d8c11", base: "IDR", rates: { USD: 16000, CNY: 2200, EUR: 17500, JPY: 108 }, fetched_at: "2026-10-11T00:00:00.000Z", stale: false })
            : Promise.reject(new Error(`unexpected ${String(path)}`)));
        render(<StaticPanel row={unlockedRow} />, { wrapper: Wrapper });
        expect(await screen.findByText(/≈ Rp400\.000 · kurs live \(belum terkunci\) 11\/10\/2026/, undefined, { timeout: FIRST_RENDER_TIMEOUT_MS })).toBeDefined();
    });
    test("APPROVED foreign row without a snapshot and without a live rate still says belum terkunci", async () => {
        const unlockedRow = { ...candidate, ...itemFields("rm-b", "RM B", "RM-B"), work_order_quantity: 10, unit_price: 2.5, currency: "USD" as const, source: "IMPORT" as const, locked_rate: null };
        apiFetchMock.mockImplementation(() => Promise.reject(new Error("rates down")));
        render(<StaticPanel row={unlockedRow} />, { wrapper: Wrapper });
        expect(await screen.findByText("belum terkunci")).toBeDefined();
        expect(await screen.findByText(/Kurs USD belum tersedia/, undefined, { timeout: FIRST_RENDER_TIMEOUT_MS })).toBeDefined();
    });
    test("totals block keeps the locked rate source visible when another row lacks a rate", async () => {
        const lockedRow = { ...candidate, ...itemFields("rm-b", "RM B", "RM-B"), work_order_quantity: 10, unit_price: 2.5, currency: "USD" as const, source: "IMPORT" as const,
            locked_rate: { rates: { USD: 15000, CNY: 2100, EUR: 17000, JPY: 100 }, fetched_at: new Date("2026-10-09T01:00:00.000Z") } };
        const eurDraft = { ...candidate, ...itemFields("rm-c", "RM C", "RM-C"), work_order_status: "DRAFT" as const, work_order_quantity: 10, unit_price: 2, currency: "EUR" as const, source: "IMPORT" as const };
        apiFetchMock.mockImplementation(() => Promise.reject(new Error("rates down")));
        render(<StaticPanel rows={[lockedRow, eurDraft]} />, { wrapper: Wrapper });
        expect(await screen.findByText(/Kurs EUR belum tersedia/)).toBeDefined();
        expect(screen.getByText(/USD 1 = Rp15\.000 · kurs terkunci 9\/10\/2026/)).toBeDefined();
    });
    test("DRAFT foreign row is labelled as live rate", async () => {
        const usdDraft = { ...candidate, ...itemFields("rm-b", "RM B", "RM-B"), work_order_status: "DRAFT" as const, work_order_quantity: 10, unit_price: 2.5, currency: "USD" as const, source: "IMPORT" as const };
        apiFetchMock.mockImplementation((path) => path === "/master/exchange-rates"
            ? Promise.resolve({ id: "9b0f6c2e-1f6a-4c3e-9f0e-2b5f4a7d8c11", base: "IDR", rates: { USD: 16000, CNY: 2200, EUR: 17500, JPY: 108 }, fetched_at: "2026-10-11T00:00:00.000Z", stale: false })
            : Promise.reject(new Error(`unexpected ${String(path)}`)));
        render(<StaticPanel row={usdDraft} />, { wrapper: Wrapper });
        expect(await screen.findByText(/≈ Rp400\.000 · kurs live 11\/10\/2026/, undefined, { timeout: FIRST_RENDER_TIMEOUT_MS })).toBeDefined();
        expect(screen.getByText(/USD 1 = Rp16\.000 · kurs live 11\/10\/2026/)).toBeDefined();
    });
    test("Detail sheet of an APPROVED foreign Work Order shows the locked rate even though the compare table loads the live rate", async () => {
        const lockedRow = { ...candidate, ...itemFields("rm-b", "RM B", "RM-B"), work_order_quantity: 10, unit_price: 2.5, currency: "USD" as const, source: "IMPORT" as const,
            locked_rate: { rates: { USD: 15000, CNY: 2100, EUR: 17000, JPY: 100 }, fetched_at: new Date("2026-10-09T01:00:00.000Z") } };
        apiFetchMock.mockImplementation((path) => path === `/purchase/po/candidates/fragrance/${itemIdOf("rm-b")}/suppliers`
            ? Promise.resolve({ ...itemFields("rm-b", "RM B", "RM-B"), suppliers: [] })
            : path === "/master/exchange-rates"
                ? Promise.resolve({ id: "9b0f6c2e-1f6a-4c3e-9f0e-2b5f4a7d8c11", base: "IDR", rates: { USD: 16000, CNY: 2200, EUR: 17500, JPY: 108 }, fetched_at: "2026-10-11T00:00:00.000Z", stale: false })
                : Promise.reject(new Error(`unexpected ${String(path)}`)));
        render(<StaticPanel row={lockedRow} />, { wrapper: Wrapper });
        fireEvent.click(screen.getByRole("button", { name: "Detail RM B" }));
        // The panel's unit line is unique to the sheet; the row estimate and the totals block also show ≈ Rp375.000.
        expect(await screen.findByText(/kurs terkunci 9\/10\/2026 USD 1 = Rp15\.000/)).toBeDefined();
        expect(screen.getAllByText("≈ Rp375.000").length).toBeGreaterThanOrEqual(2);
    });
    test("retry action refetches the query", async () => { apiFetchMock.mockRejectedValueOnce(new Error("network")); render(<Panel />, { wrapper: Wrapper }); const retry = await screen.findByRole("button", { name: /coba lagi/i }); fireEvent.click(retry); expect(apiFetchMock).toHaveBeenCalledTimes(2); });
    test("search narrows rows by RM name, barcode or supplier and the totals follow", () => {
        const second = { ...candidate, ...itemFields("rm-b", "RM B", "RM-B"), supplier_name: "Supplier B", work_order_quantity: 10 };
        render(<StaticPanel rows={[candidate, second]} />, { wrapper: Wrapper });
        expect(screen.getByText("RM B")).toBeDefined();
        fireEvent.change(screen.getByRole("textbox", { name: "Cari kebutuhan dari WO" }), { target: { value: "supplier b" } });
        expect(screen.queryByText("RM A")).toBeNull();
        expect(screen.getByText("RM B")).toBeDefined();
        expect(screen.getByText(/Akumulasi 1 dari 2 kandidat/)).toBeDefined();
        fireEvent.click(screen.getByRole("button", { name: "Reset" }));
        expect(screen.getByText("RM A")).toBeDefined();
        expect(screen.getByText(/Akumulasi 2 kandidat/)).toBeDefined();
    });
    test("R2-F2: with a filter on and a hidden price in the result, the subtotal note also names the filtered count", () => {
        const second = { ...candidate, ...itemFields("rm-b", "RM B", "RM-B"), work_order_id: 2, supplier_name: "Supplier B", work_order_quantity: 10 };
        const hiddenRow = { ...candidate, ...itemFields("rm-h", "RM Hidden", "RM-H"), work_order_id: 3, supplier_name: "Supplier B", unit_price: null, currency: null };
        render(<StaticPanel rows={[candidate, second, hiddenRow]} />, { wrapper: Wrapper });
        fireEvent.change(screen.getByRole("textbox", { name: "Cari kebutuhan dari WO" }), { target: { value: "supplier b" } });
        expect(screen.queryByText("RM A")).toBeNull();
        expect(screen.getByText(/2 dari 3 kandidat/)).toBeDefined();
        expect(screen.getByText(/1 kandidat dihitung, 1 kandidat tanpa harga tidak dihitung/)).toBeDefined();
        fireEvent.click(screen.getByRole("button", { name: "Reset" }));
        expect(screen.getByText(/2 kandidat dihitung, 1 kandidat tanpa harga tidak dihitung/)).toBeDefined();
        expect(screen.queryByText(/dari 3 kandidat/)).toBeNull();
    });
    test("status filter keeps only matching Work Orders", () => {
        const draft = { ...candidate, ...itemFields("rm-b", "RM B", "RM-B"), work_order_status: "DRAFT" as const };
        render(<StaticPanel rows={[candidate, draft]} />, { wrapper: Wrapper });
        fireEvent.click(screen.getByRole("combobox", { name: "Filter status WO" }));
        fireEvent.click(screen.getByRole("option", { name: "DRAFT" }));
        expect(screen.queryByText("RM A")).toBeNull();
        expect(screen.getByText("RM B")).toBeDefined();
    });
});

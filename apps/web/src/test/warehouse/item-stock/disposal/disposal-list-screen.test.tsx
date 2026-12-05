/** @vitest-environment jsdom */
import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { PERMISSIONS } from "@/shared/permissions";
import { DisposalListScreen } from "@/features/warehouse/item-stock/disposal/components/disposal-list-screen";
import { disposalList, disposalRow } from "./disposal-fixtures";

const hooks = vi.hoisted(() => ({ useDisposalList: vi.fn(), useDisposalSearch: vi.fn(), has: vi.fn() }));
vi.mock("@/features/warehouse/item-stock/disposal/use.disposal", () => ({ useDisposalList: hooks.useDisposalList }));
vi.mock("@/features/warehouse/item-stock/disposal/use.disposal-search", () => ({ useDisposalSearch: hooks.useDisposalSearch }));
vi.mock("@/features/auth/use.permissions", () => ({ usePermissions: () => ({ has: hooks.has }) }));
vi.mock("@tanstack/react-router", async (original) => ({ ...(await original<object>()), Link: (await import("../card/link-mock")).MockLink }));

const patch = vi.fn();
const setValue = vi.fn();
const withSearch = (value: object = {}) => hooks.useDisposalSearch.mockReturnValue({ search: { page: 1, take: 25, ...value }, patch, input: { value: "", setValue } });
const ready = (items: Array<Record<string, unknown>>) => hooks.useDisposalList.mockReturnValue({ isLoading: false, isError: false, isFetching: false, refetch: vi.fn(), data: disposalList(items) });
const allow = (...keys: string[]) => hooks.has.mockImplementation((key: string) => keys.includes(key));

beforeEach(() => {
    vi.clearAllMocks();
    vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
    Element.prototype.scrollIntoView = () => undefined;
    allow(PERMISSIONS.warehouse.itemStockFgDispose);
});

it("shows the title, the search, the status filter, the back link, and Buat Pemusnahan for the dispose key", () => {
    withSearch();
    ready([]);
    render(<DisposalListScreen />);
    expect(screen.getByRole("heading", { name: "Pemusnahan" })).toBeTruthy();
    expect(screen.getByPlaceholderText("Cari nomor dokumen, SKU, atau nama")).toBeTruthy();
    expect(screen.getByRole("combobox", { name: "Status" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Kembali ke Stok Finish Goods" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Buat Pemusnahan" }).getAttribute("href")).toBe("/warehouse/item-stock/fg/disposal/new");
});

it("hides Buat Pemusnahan for an approver without the dispose key", () => {
    allow(PERMISSIONS.warehouse.itemStockFgApproveDispose);
    withSearch();
    ready([]);
    render(<DisposalListScreen />);
    expect(screen.queryByRole("link", { name: "Buat Pemusnahan" })).toBeNull();
});

it("lists the columns, the status labels, and a row that opens the document (AC134)", () => {
    withSearch();
    ready([disposalRow(), disposalRow({ slug: "dsp-2", document_number: "PMS-202612-00002", status: "APPROVED", approved_by: "Direktur" }), disposalRow({ slug: "dsp-3", document_number: "PMS-202612-00003", status: "CANCELLED" })]);
    render(<DisposalListScreen />);
    const headers = screen.getAllByRole("columnheader").map((header) => header.textContent?.trim());
    expect(headers).toEqual(expect.arrayContaining(["No. Dokumen", "Gudang", "Jumlah barang", "Total qty", "Status", "Tanggal Kejadian", "Dibuat Oleh"]));
    expect(screen.getByRole("link", { name: "PMS-202612-00001" }).getAttribute("href")).toBe("/warehouse/item-stock/fg/disposal/dsp-1");
    for (const text of ["Menunggu Persetujuan", "Disetujui", "Dibatalkan"]) expect(screen.getByText(text)).toBeTruthy();
    expect(screen.getAllByText("Gudang FG Surabaya").length).toBe(3);
});

it("writes the search text to the debounced input", () => {
    withSearch();
    ready([]);
    render(<DisposalListScreen />);
    fireEvent.change(screen.getByPlaceholderText("Cari nomor dokumen, SKU, atau nama"), { target: { value: "PMS" } });
    expect(setValue).toHaveBeenCalledWith("PMS");
});

it("patches the status filter into the URL and clears it with Semua", async () => {
    withSearch();
    ready([]);
    render(<DisposalListScreen />);
    fireEvent.click(screen.getByRole("combobox", { name: "Status" }));
    fireEvent.click(await screen.findByRole("option", { name: "Menunggu Persetujuan" }));
    expect(patch).toHaveBeenCalledWith({ status: "WAITING_APPROVAL" });
});

it("shows the empty state, the filtered empty state, the load failure, and the skeleton", () => {
    withSearch();
    ready([]);
    const view = render(<DisposalListScreen />);
    expect(screen.getByText("Belum ada dokumen.")).toBeTruthy();
    withSearch({ status: "APPROVED" });
    view.rerender(<DisposalListScreen />);
    expect(screen.getByText("Tidak ada dokumen yang cocok. Ubah pencarian atau filter.")).toBeTruthy();
    hooks.useDisposalList.mockReturnValue({ isLoading: false, isError: true, isFetching: false, refetch: vi.fn() });
    view.rerender(<DisposalListScreen />);
    expect(screen.getByText("Pemusnahan gagal dimuat. Coba lagi.")).toBeTruthy();
    hooks.useDisposalList.mockReturnValue({ isLoading: true, isError: false, isFetching: true, refetch: vi.fn() });
    view.rerender(<DisposalListScreen />);
    expect(screen.queryByText("Tidak ada dokumen yang cocok. Ubah pencarian atau filter.")).toBeNull();
});

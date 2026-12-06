/** @vitest-environment jsdom */
import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { OutletReturnListScreen } from "@/features/warehouse/item-stock/outlet-return/components/outlet-return-list-screen";
import { outletReturnList, outletReturnRow } from "./outlet-return-fixtures";

const hooks = vi.hoisted(() => ({ useOutletReturnList: vi.fn(), useOutletReturnSearch: vi.fn() }));
vi.mock("@/features/warehouse/item-stock/outlet-return/use.outlet-return", () => ({ useOutletReturnList: hooks.useOutletReturnList }));
vi.mock("@/features/warehouse/item-stock/outlet-return/use.outlet-return-search", () => ({ useOutletReturnSearch: hooks.useOutletReturnSearch }));
vi.mock("@tanstack/react-router", async (original) => ({ ...(await original<object>()), Link: (await import("../card/link-mock")).MockLink }));

const patch = vi.fn();
const setValue = vi.fn();
const withSearch = (value: object = {}) => hooks.useOutletReturnSearch.mockReturnValue({ search: { page: 1, take: 25, ...value }, patch, input: { value: "", setValue } });
const ready = (items: Array<Record<string, unknown>>) => hooks.useOutletReturnList.mockReturnValue({ isLoading: false, isError: false, isFetching: false, refetch: vi.fn(), data: outletReturnList(items) });

beforeEach(() => {
    vi.clearAllMocks();
    vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
});

it("shows the title, the search, the back link, and the Alert, with no create action (BR83, AC158)", () => {
    withSearch();
    ready([]);
    render(<OutletReturnListScreen />);
    expect(screen.getByRole("heading", { name: "Retur Outlet" })).toBeTruthy();
    expect(screen.getByPlaceholderText("Cari nomor dokumen, outlet, atau SKU")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Kembali ke Stok Finish Goods" })).toBeTruthy();
    expect(screen.getByText("Retur dari outlet sekarang memakai transfer retur dari Stok Item Outlet.")).toBeTruthy();
    expect(screen.queryByRole("link", { name: "Terima Retur" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Terima Retur" })).toBeNull();
});

it("keeps the Alert above a list with rows", () => {
    withSearch();
    ready([outletReturnRow()]);
    render(<OutletReturnListScreen />);
    expect(screen.getByText("Retur dari outlet sekarang memakai transfer retur dari Stok Item Outlet.")).toBeTruthy();
    expect(screen.getByRole("link", { name: "RTN-202612-00001" })).toBeTruthy();
});

it("writes the search text to the debounced input", () => {
    withSearch();
    ready([]);
    render(<OutletReturnListScreen />);
    fireEvent.change(screen.getByPlaceholderText("Cari nomor dokumen, outlet, atau SKU"), { target: { value: "OUT-BDG" } });
    expect(setValue).toHaveBeenCalledWith("OUT-BDG");
});

it("lists the columns and a row that opens the document (AC132)", () => {
    withSearch();
    ready([outletReturnRow()]);
    render(<OutletReturnListScreen />);
    const headers = screen.getAllByRole("columnheader").map((header) => header.textContent?.trim());
    expect(headers).toEqual(expect.arrayContaining(["No. Dokumen", "Gudang", "Outlet", "Jumlah barang", "Total qty", "Status", "Tanggal Kejadian"]));
    expect(screen.getByRole("link", { name: "RTN-202612-00001" }).getAttribute("href")).toBe("/warehouse/item-stock/fg/outlet-return/rtn-1");
    expect(screen.getByText("Gudang FG Surabaya")).toBeTruthy();
    expect(screen.getByText("OUT-BDG — Outlet Bandung")).toBeTruthy();
    expect(screen.getByText("Terposting")).toBeTruthy();
    expect(screen.getByText("2026-12-01")).toBeTruthy();
});

it("labels a reversed receipt Dibalik", () => {
    withSearch();
    ready([outletReturnRow({ status: "REVERSED" })]);
    render(<OutletReturnListScreen />);
    expect(screen.getByText("Dibalik")).toBeTruthy();
});

it("shows the empty state, the filtered empty state, and the load failure", () => {
    withSearch();
    ready([]);
    const view = render(<OutletReturnListScreen />);
    expect(screen.getByText("Belum ada dokumen.")).toBeTruthy();
    withSearch({ search: "missing" });
    view.rerender(<OutletReturnListScreen />);
    expect(screen.getByText("Tidak ada dokumen yang cocok. Ubah pencarian atau filter.")).toBeTruthy();
    hooks.useOutletReturnList.mockReturnValue({ isLoading: false, isError: true, isFetching: false, refetch: vi.fn() });
    view.rerender(<OutletReturnListScreen />);
    expect(screen.getByText("Retur outlet gagal dimuat. Coba lagi.")).toBeTruthy();
});

it("shows a skeleton while the first page loads", () => {
    withSearch();
    hooks.useOutletReturnList.mockReturnValue({ isLoading: true, isError: false, isFetching: true, refetch: vi.fn() });
    render(<OutletReturnListScreen />);
    expect(screen.queryByText("Belum ada dokumen.")).toBeNull();
});

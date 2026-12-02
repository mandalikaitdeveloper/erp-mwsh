/** @vitest-environment jsdom */
import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { RejectHistoryScreen } from "@/features/warehouse/item-stock/reject/components/reject-history-screen";

const hooks = vi.hoisted(() => ({ useRejectList: vi.fn(), useRejectSearch: vi.fn() }));
vi.mock("@/features/warehouse/item-stock/reject/use.reject", () => ({ useRejectList: hooks.useRejectList }));
vi.mock("@/features/warehouse/item-stock/reject/use.reject-search", () => ({ useRejectSearch: hooks.useRejectSearch }));
vi.mock("@tanstack/react-router", async (original) => ({ ...(await original<object>()), Link: (await import("../card/link-mock")).MockLink }));

it("shows the title, search, back link, and empty state", () => {
    hooks.useRejectSearch.mockReturnValue({ search: { page: 1, take: 25 }, patch: vi.fn(), input: { value: "", setValue: vi.fn() } });
    hooks.useRejectList.mockReturnValue({ isLoading: false, isError: false, isFetching: false, refetch: vi.fn(), data: { items: [], total: 0 } });
    render(<RejectHistoryScreen />);
    expect(screen.getByRole("heading", { name: "Riwayat Reject" })).toBeTruthy();
    expect(screen.getByPlaceholderText("Cari nomor dokumen, SKU, atau nama")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Kembali ke Stok Finish Goods" })).toBeTruthy();
    expect(screen.getByText("Belum ada dokumen reject.")).toBeTruthy();
});

it("shows the search empty state and load failure", () => {
    hooks.useRejectSearch.mockReturnValue({ search: { page: 1, take: 25, search: "missing" }, patch: vi.fn(), input: { value: "missing", setValue: vi.fn() } });
    hooks.useRejectList.mockReturnValue({ isLoading: false, isError: false, isFetching: false, refetch: vi.fn(), data: { items: [], total: 0 } });
    const view = render(<RejectHistoryScreen />);
    expect(screen.getByText("Tidak ada dokumen yang cocok dengan pencarian.")).toBeTruthy();
    hooks.useRejectList.mockReturnValue({ isLoading: false, isError: true, isFetching: false, refetch: vi.fn() });
    view.rerender(<RejectHistoryScreen />);
    expect(screen.getByText("Riwayat reject gagal dimuat. Coba lagi.")).toBeTruthy();
});

it("shows the document columns and links to the document", () => {
    hooks.useRejectSearch.mockReturnValue({ search: { page: 1, take: 25 }, patch: vi.fn(), input: { value: "", setValue: vi.fn() } });
    hooks.useRejectList.mockReturnValue({ isLoading: false, isError: false, isFetching: false, refetch: vi.fn(), data: { total: 1, items: [{
        slug: "reject-1", document_number: "IRJ-202612-00001", item: { sku: "FG-1", name: "Item" }, location: { name: "Gudang" }, qty: 4, status: "REVERSED", occurred_on: "2026-12-01",
    }] } });
    render(<RejectHistoryScreen />);
    for (const heading of ["No. Dokumen", "Item", "Lokasi", "Jumlah", "Status", "Tanggal Kejadian"]) expect(screen.getByText(heading)).toBeTruthy();
    expect(screen.getByRole("link", { name: "IRJ-202612-00001" }).getAttribute("href")).toContain("reject-1");
    expect(screen.getByText("Dibalik")).toBeTruthy();
});

it("refetches Riwayat Reject on Coba Lagi", () => {
    const refetch = vi.fn();
    hooks.useRejectSearch.mockReturnValue({ search: { page: 1, take: 25 }, patch: vi.fn(), input: { value: "", setValue: vi.fn() } });
    hooks.useRejectList.mockReturnValue({ isLoading: false, isError: true, isFetching: false, refetch });
    render(<RejectHistoryScreen />);
    fireEvent.click(screen.getByRole("button", { name: "Coba Lagi" }));
    expect(refetch).toHaveBeenCalledOnce();
});

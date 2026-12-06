/** @vitest-environment jsdom */
import { fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { ResponseItemStockConditionListSchema } from "@erp/shared/warehouse/item-stock/condition/condition.schema";
import { ConditionHistoryScreen } from "@/features/warehouse/item-stock/condition/components/condition-history-screen";
import { conditionDocument } from "./condition-fixtures";

const hooks = vi.hoisted(() => ({ useConditionList: vi.fn(), useConditionSearch: vi.fn() }));
vi.mock("@/features/warehouse/item-stock/condition/use.condition", () => ({ useConditionList: hooks.useConditionList }));
vi.mock("@/features/warehouse/item-stock/condition/use.condition-search", () => ({ useConditionSearch: hooks.useConditionSearch }));
vi.mock("@tanstack/react-router", async (original) => ({ ...(await original<object>()), Link: (await import("../card/link-mock")).MockLink }));

const patch = vi.fn();
const search = (extra: object = {}) => ({ page: 1, take: 25, ...extra });
const withSearch = (value: object) => hooks.useConditionSearch.mockReturnValue({ search: value, patch, input: { value: "", setValue: vi.fn() } });
const ready = (items: unknown[]) => hooks.useConditionList.mockReturnValue({ isLoading: false, isError: false, isFetching: false, refetch: vi.fn(), data: ResponseItemStockConditionListSchema.parse({ items, total: items.length, page: 1, take: 25 }) });
const row = (extra: Record<string, unknown> = {}) => {
    const { balances: _balances, posted_at: _postedAt, reversal_of: _of, reversed_by: _by, attachments: _files, ...fields } = conditionDocument(extra);
    return fields;
};

beforeEach(() => {
    vi.clearAllMocks();
    Element.prototype.scrollIntoView = () => undefined;
    vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
});

it("shows the title, search, back link, and empty state", () => {
    withSearch(search());
    ready([]);
    render(<ConditionHistoryScreen />);
    expect(screen.getByRole("heading", { name: "Riwayat Kondisi" })).toBeTruthy();
    expect(screen.getByPlaceholderText("Cari nomor dokumen, SKU, atau nama")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Kembali ke Stok Finish Goods" })).toBeTruthy();
    expect(screen.getByText("Belum ada dokumen.")).toBeTruthy();
});

it("shows the filtered empty state for a search or a move, and the load failure", () => {
    withSearch(search({ search: "missing" }));
    ready([]);
    const view = render(<ConditionHistoryScreen />);
    expect(screen.getByText("Tidak ada dokumen yang cocok. Ubah pencarian atau filter.")).toBeTruthy();
    withSearch(search({ move: "GOOD_RETURN" }));
    view.rerender(<ConditionHistoryScreen />);
    expect(screen.getByText("Tidak ada dokumen yang cocok. Ubah pencarian atau filter.")).toBeTruthy();
    hooks.useConditionList.mockReturnValue({ isLoading: false, isError: true, isFetching: false, refetch: vi.fn() });
    view.rerender(<ConditionHistoryScreen />);
    expect(screen.getByText("Riwayat kondisi gagal dimuat. Coba lagi.")).toBeTruthy();
});

it("lists the moves of the filter Perpindahan and writes the chosen move to the URL (AC130)", async () => {
    withSearch(search());
    ready([]);
    render(<ConditionHistoryScreen />);
    const select = screen.getByRole("combobox", { name: "Perpindahan" });
    expect(select.textContent).toContain("Semua");
    fireEvent.click(select);
    const options = (await screen.findAllByRole("option")).map((option) => option.textContent?.trim());
    expect(options).toEqual(["Semua", "Good → Reject", "Good → Return", "Return → Reject"]);
    fireEvent.click(screen.getByRole("option", { name: "Good → Return" }));
    expect(patch).toHaveBeenCalledWith({ move: "GOOD_RETURN" });
});

it("clears the move with Semua and shows the chosen move", async () => {
    withSearch(search({ move: "RETURN_REJECT" }));
    ready([]);
    render(<ConditionHistoryScreen />);
    expect(screen.getByRole("combobox", { name: "Perpindahan" }).textContent).toContain("Return → Reject");
    fireEvent.click(screen.getByRole("combobox", { name: "Perpindahan" }));
    fireEvent.click(await screen.findByRole("option", { name: "Semua" }));
    expect(patch).toHaveBeenCalledWith({ move: undefined });
});

it("shows the columns, the move label, and links to the condition document", () => {
    withSearch(search());
    ready([
        row({ slug: "cond-1", document_number: "IRR-202612-00001", from_condition: "GOOD", to_condition: "RETURN" }),
        row({ slug: "cond-2", document_number: "IRR-202612-00002", operation: "REVERSAL", status: "POSTED", from_condition: "RETURN", to_condition: "GOOD" }),
        row({ slug: "cond-3", document_number: "IRJ-202612-00003", status: "REVERSED", from_condition: "GOOD", to_condition: "REJECT" }),
    ]);
    render(<ConditionHistoryScreen />);
    for (const heading of ["No. Dokumen", "Item", "Lokasi", "Perpindahan", "Jumlah", "Status", "Tanggal Kejadian"]) expect(screen.getAllByText(heading).length).toBeGreaterThan(0);
    expect(screen.getByRole("link", { name: "IRR-202612-00001" }).getAttribute("href")).toContain("/warehouse/item-stock/fg/condition/cond-1");
    const rows = screen.getAllByRole("row");
    expect(within(rows.find((r) => r.textContent?.includes("IRR-202612-00001")) as HTMLElement).getByText("Good → Return")).toBeTruthy();
    expect(within(rows.find((r) => r.textContent?.includes("IRR-202612-00002")) as HTMLElement).getByText("Balik: Return → Good")).toBeTruthy();
    const third = within(rows.find((r) => r.textContent?.includes("IRJ-202612-00003")) as HTMLElement);
    expect(third.getByText("Good → Reject")).toBeTruthy();
    expect(third.getByText("Dibalik")).toBeTruthy();
});

it("refetches Riwayat Kondisi on Coba Lagi", () => {
    const refetch = vi.fn();
    withSearch(search());
    hooks.useConditionList.mockReturnValue({ isLoading: false, isError: true, isFetching: false, refetch });
    render(<ConditionHistoryScreen />);
    fireEvent.click(screen.getByRole("button", { name: "Coba Lagi" }));
    expect(refetch).toHaveBeenCalledOnce();
});

/** @vitest-environment jsdom */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createStore, Provider as JotaiProvider } from "jotai";
import type { ResponseStockOpnameDTO, ResponseStockOpnameItemDTO } from "@erp/shared/warehouse/stock-opname/stock-opname.schema";

const extremeState = vi.hoisted(() => ({
    items: [] as unknown[],
    total: 0,
    hasNextPage: false,
    isFetchingNextPage: false,
    isLoading: false,
    isError: false,
    fetchNextPage: vi.fn(),
    enabledSeen: [] as unknown[],
}));

vi.mock("@/features/warehouse/stock-opname/use.stock-opname", () => ({
    useStockOpnameExtremeItems: (_slug: string, options?: { enabled?: boolean }) => {
        extremeState.enabledSeen.push(options?.enabled);
        return { ...extremeState };
    },
}));

import { StockOpnameApproveDialog } from "@/features/warehouse/stock-opname/components/detail/approve-dialog";
import { StockOpnameDetailSummary } from "@/features/warehouse/stock-opname/components/detail/summary-cards";
import { StockOpnameItemTable } from "@/features/warehouse/stock-opname/components/detail/item-table";

const OPNAME = {
    slug: "so-1",
    document_number: "SO-202612-00001",
    status: "WAITING_APPROVAL",
    stock_domain: "ITEM",
    warehouse: { slug: "gfg-sby", name: "Gudang FG SBY", type: ["FINISH_GOODS"] },
    summary: { item_count: 300, counted_count: 300, outside_count: 206, accuracy_pct: 31, extreme_count: 2 },
} as unknown as ResponseStockOpnameDTO; // reason: only the fields the dialog reads

const row = (n: number, system: number, counted: number): ResponseStockOpnameItemDTO => ({
    id: `00000000-0000-4000-8000-00000000000${n}`,
    item_id: `10000000-0000-4000-8000-00000000000${n}`,
    item_type: "FG",
    sku: `EXT-${n}`,
    name: `Item ekstrem ${n}`,
    counted_qty: counted,
    counted_at: new Date("2026-12-01T08:00:00Z"),
    system_qty: system,
    difference: counted - system,
    difference_pct: null,
    within_tolerance: false,
    is_extreme: true,
});

function renderApprove(overrides: Partial<React.ComponentProps<typeof StockOpnameApproveDialog>> = {}) {
    const onApprove = vi.fn().mockResolvedValue(undefined);
    const onOpenChange = vi.fn();
    const qc = new QueryClient();
    render(
        <JotaiProvider store={createStore()}>
            <QueryClientProvider client={qc}>
                <StockOpnameApproveDialog open onOpenChange={onOpenChange} slug="so-1" opname={OPNAME} diffItemCount={206} isPending={false} onApprove={onApprove} {...overrides} />
            </QueryClientProvider>
        </JotaiProvider>,
    );
    return { onApprove, onOpenChange };
}

beforeEach(() => {
    extremeState.items = [row(1, 0, 12995), row(2, 50, 10)];
    extremeState.total = 2;
    extremeState.hasNextPage = false;
    extremeState.isFetchingNextPage = false;
    extremeState.isLoading = false;
    extremeState.isError = false;
    extremeState.fetchNextPage.mockReset();
    extremeState.enabledSeen = [];
});
afterEach(cleanup);

describe("Approve dialog with extreme items (AC49, BR32)", () => {
    it("AC49 lists both items and keeps Approve disabled until the confirmation is ticked", async () => {
        const { onApprove } = renderApprove();
        expect(screen.getByText("2 item selisih ekstrem. Periksa setiap item sebelum approve.")).toBeDefined();
        expect(screen.getAllByRole("columnheader").map((cell) => cell.textContent)).toEqual(["SKU", "Nama", "Sistem", "Dihitung", "Selisih"]);
        const rows = screen.getAllByRole("row").slice(1).map((r) => Array.from(r.querySelectorAll("td")).map((cell) => cell.textContent));
        expect(rows).toEqual([
            ["EXT-1", "Item ekstrem 1", "0", "12.995", "12.995"],
            ["EXT-2", "Item ekstrem 2", "50", "10", "−40"],
        ]);
        const approve = screen.getByRole("button", { name: "Approve" }) as HTMLButtonElement;
        expect(approve.disabled).toBe(true);
        fireEvent.click(approve);
        expect(onApprove).not.toHaveBeenCalled();
        fireEvent.click(screen.getByRole("checkbox", { name: "Saya sudah memeriksa 2 item selisih ekstrem" }));
        expect((screen.getByRole("button", { name: "Approve" }) as HTMLButtonElement).disabled).toBe(false);
        fireEvent.click(screen.getByRole("button", { name: "Approve" }));
        await waitFor(() => expect(onApprove).toHaveBeenCalledWith(2));
    });

    it("keeps the checkbox disabled and shows Muat lagi until every page is loaded", () => {
        extremeState.total = 40;
        extremeState.hasNextPage = true;
        renderApprove();
        expect((screen.getByRole("checkbox") as HTMLButtonElement).disabled).toBe(true);
        expect(screen.getByText("2 dari 40 termuat")).toBeDefined();
        fireEvent.click(screen.getByRole("button", { name: "Muat lagi" }));
        expect(extremeState.fetchNextPage).toHaveBeenCalledTimes(1);
    });

    it("keeps the checkbox disabled when the list failed to load, and offers no approve", () => {
        extremeState.isError = true;
        renderApprove();
        expect((screen.getByRole("checkbox") as HTMLButtonElement).disabled).toBe(true);
        expect(screen.getByText("Daftar item ekstrem gagal dimuat. Coba lagi.")).toBeDefined();
    });

    it("keeps the checkbox and Approve disabled when the extreme total is above the list window", () => {
        extremeState.total = 10_500;
        extremeState.hasNextPage = false;
        renderApprove();
        expect((screen.getByRole("checkbox") as HTMLButtonElement).disabled).toBe(true);
        expect((screen.getByRole("button", { name: "Approve" }) as HTMLButtonElement).disabled).toBe(true);
        expect(screen.getByText(/10\.000 item pertama/)).toBeDefined();
        expect(screen.getByText("EXT-1")).toBeDefined();
    });

    it("zero extreme items: the dialog stays unchanged and sends count 0", async () => {
        const { onApprove } = renderApprove({ opname: { ...OPNAME, summary: { ...OPNAME.summary, extreme_count: 0 } } });
        expect(screen.getByText("Approve dan posting SO-202612-00001?")).toBeDefined();
        expect(screen.queryByRole("checkbox")).toBeNull();
        expect(screen.queryByText(/selisih ekstrem/i)).toBeNull();
        fireEvent.click(screen.getByRole("button", { name: "Approve" }));
        await waitFor(() => expect(onApprove).toHaveBeenCalledWith(0));
        expect(extremeState.enabledSeen).toEqual([]);
    });

    it("an absent extreme_count counts as zero extreme items", async () => {
        const { onApprove } = renderApprove({ opname: { ...OPNAME, summary: { item_count: 1, counted_count: 1, outside_count: 0, accuracy_pct: 100 } } });
        fireEvent.click(screen.getByRole("button", { name: "Approve" }));
        await waitFor(() => expect(onApprove).toHaveBeenCalledWith(0));
    });
});

describe("Detail summary card Selisih ekstrem (BR32)", () => {
    const base = { showReturnAlert: false, uncountedAlert: null, isStarted: true };
    it("shows the card with the count once the result is visible", () => {
        render(<StockOpnameDetailSummary {...base} showResults summary={{ item_count: 3, counted_count: 3, outside_count: 1, accuracy_pct: 90, extreme_count: 2 }} />);
        expect(screen.getByText("Selisih ekstrem")).toBeDefined();
        expect(screen.getByText("Selisih ekstrem").parentElement?.textContent).toContain("2");
    });
    it("hides the card while the result is hidden (BR10)", () => {
        render(<StockOpnameDetailSummary {...base} showResults={false} summary={{ item_count: 3, counted_count: 3, outside_count: null, accuracy_pct: null, extreme_count: null }} />);
        expect(screen.queryByText("Selisih ekstrem")).toBeNull();
    });
    it("shows no card for an older payload without extreme_count", () => {
        render(<StockOpnameDetailSummary {...base} showResults summary={{ item_count: 3, counted_count: 3, outside_count: 1, accuracy_pct: 90 }} />);
        expect(screen.queryByText("Selisih ekstrem")).toBeNull();
    });
});

describe("Item table extreme mark and filter (AC43)", () => {
    const props = (over: Partial<React.ComponentProps<typeof StockOpnameItemTable>> = {}): React.ComponentProps<typeof StockOpnameItemTable> => ({
        slug: "so-1", items: [row(1, 0, 12995), { ...row(2, 5, 5), is_extreme: false }], total: 2, loadedPages: 1, hasNextPage: false, isFetchingNextPage: false,
        onLoadMore: vi.fn(), isLoading: false, isError: false, onRetry: vi.fn(), isItem: true, showInitialCount: false, showEntityType: false, showResults: true,
        canEditCount: false, canDownloadTemplate: false, search: "", onSearchChange: vi.fn(), outsideOnly: false, onOutsideOnlyChange: vi.fn(),
        uncountedOnly: false, onUncountedOnlyChange: vi.fn(), extremeOnly: false, onExtremeOnlyChange: vi.fn(), sortBy: "group", sortOrder: "asc", onSort: vi.fn(),
        drafts: {}, rowErrors: {}, onCountChange: vi.fn(), onSaveCounts: vi.fn(), isSavingCounts: false, onDownloadTemplate: vi.fn(), isDownloadingTemplate: false,
        onOpenUpload: vi.fn(), ...over,
    });
    const view = (p: React.ComponentProps<typeof StockOpnameItemTable>) => render(<JotaiProvider store={createStore()}><QueryClientProvider client={new QueryClient()}><StockOpnameItemTable {...p} /></QueryClientProvider></JotaiProvider>);

    it("marks only the extreme row with the badge Ekstrem", () => {
        view(props());
        expect(screen.getAllByRole("columnheader").some((cell) => cell.textContent === "Ekstrem")).toBe(true);
        const marked = screen.getAllByRole("row").slice(1).filter((tr) => tr.textContent?.includes("Ekstrem"));
        expect(marked).toHaveLength(1);
        expect(marked[0]?.textContent).toContain("EXT-1");
    });
    it("toggles Hanya selisih ekstrem next to the tolerance filter", () => {
        const p = props();
        view(p);
        expect(screen.getByLabelText("Hanya di luar toleransi")).toBeDefined();
        fireEvent.click(screen.getByLabelText("Hanya selisih ekstrem"));
        expect(p.onExtremeOnlyChange).toHaveBeenCalledWith(true);
    });
    it("hides the filter and the badge column while the result is hidden (BR10)", () => {
        view(props({ showResults: false, items: [{ ...row(1, 0, 3), system_qty: null, difference: null, is_extreme: null }] }));
        expect(screen.queryByLabelText("Hanya selisih ekstrem")).toBeNull();
        expect(screen.queryAllByRole("columnheader").some((cell) => cell.textContent === "Ekstrem")).toBe(false);
    });
    it("shows the filter empty message when the filter leaves no row", () => {
        view(props({ extremeOnly: true, items: [], total: 0 }));
        expect(screen.getByText("Tidak ada item yang cocok dengan filter.")).toBeDefined();
    });
});

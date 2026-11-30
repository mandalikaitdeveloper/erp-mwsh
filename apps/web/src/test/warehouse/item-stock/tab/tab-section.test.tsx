/** @vitest-environment jsdom */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { ApiClientError } from "@/lib/api";
import type { QueryItemStockTabDTO, ResponseItemStockTabDTO } from "@erp/shared/warehouse/item-stock/tab/tab.schema";
import { WarehouseItemStockTabSection } from "@/features/warehouse/item-stock/tab/components/tab-section";

// Only the query hook is replaced. The table state hook stays real, so the URL patch logic runs (FD04).
const hooks = vi.hoisted(() => ({ useWarehouseItemStockTab: vi.fn() }));
vi.mock("@/features/warehouse/item-stock/tab/use.tab", async (importOriginal) => ({
    ...(await importOriginal<object>()),
    useWarehouseItemStockTab: hooks.useWarehouseItemStockTab,
}));

const SLUG = "gudang-fg";
const QUERY: QueryItemStockTabDTO = { include_zero: false, page: 3, take: 25, sortBy: "sku", sortOrder: "asc" };
const navigate = vi.fn();

const FG_ROW = {
    item_id: "id-FG-001",
    sku: "FG-001",
    name: "Parfum A",
    item_type: "FG" as const,
    good_qty: 10,
    hold_qty: 0,
    reject_qty: 2,
    total_qty: 12,
    updated_at: new Date("2026-11-20T03:00:00Z"),
};
const RM_ROW = {
    item_id: "id-RM-001",
    sku: "RM-001",
    name: "Alkohol",
    item_type: "RM" as const,
    good_qty: 5,
    hold_qty: 3,
    reject_qty: 0,
    total_qty: 8,
    updated_at: new Date("2026-11-20T03:00:00Z"),
};

function answer(items: ResponseItemStockTabDTO["items"]): ResponseItemStockTabDTO {
    return {
        warehouse: { slug: SLUG, name: "Gudang FG" },
        items,
        total: items.length,
        page: 1,
        take: 25,
        totals: { total_good: 15, total_hold: 3, total_reject: 2 },
        period_month: "2026-11",
    };
}

function state(overrides: Record<string, unknown> = {}) {
    hooks.useWarehouseItemStockTab.mockReturnValue({
        data: answer([FG_ROW]),
        isLoading: false,
        isFetching: false,
        error: null,
        refetch: vi.fn(),
        ...overrides,
    });
}

function renderSection(query: QueryItemStockTabDTO = QUERY) {
    return render(<WarehouseItemStockTabSection slug={SLUG} query={query} navigate={navigate} />);
}

beforeEach(() => {
    navigate.mockReset();
    state();
});

afterEach(() => {
    cleanup();
    vi.clearAllMocks();
});

describe("tab Stok of Detail Gudang: both item types (AC36)", () => {
    it("always shows the tabs Item FG and Item RM", () => {
        renderSection();
        expect(screen.getAllByRole("tab").map((tab) => tab.textContent)).toEqual(["Item FG", "Item RM"]);
    });

    it("shows an RM item row with no error, and asks the hook for RM", () => {
        state({ data: answer([RM_ROW]) });
        renderSection({ ...QUERY, item_type: "RM" });
        expect(screen.getByText("RM-001")).toBeDefined();
        expect(screen.queryByText("Terjadi kesalahan")).toBeNull();
        expect(hooks.useWarehouseItemStockTab).toHaveBeenLastCalledWith(SLUG, { ...QUERY, item_type: "RM" }, true);
    });

    it("a tab switch writes item_type to the URL and resets the page to 1", () => {
        renderSection();
        fireEvent.mouseDown(screen.getByRole("tab", { name: "Item RM" }), { button: 0 });
        expect(navigate).toHaveBeenLastCalledWith({ ...QUERY, page: 1, item_type: "RM" });
    });
});

describe("tab Stok: HOLD shows when a row on the page is held (ui.md, hold_qty when held)", () => {
    it("shows the HOLD column and the Hold total on an FG page with a held row", () => {
        state({ data: answer([{ ...FG_ROW, hold_qty: 2 }]) });
        renderSection();
        expect(screen.getByText("HOLD")).toBeDefined();
        expect(screen.getByTestId("stock-summary").textContent).toContain("Hold");
    });

    it("hides the HOLD column and the Hold total on an RM page without held rows", () => {
        state({ data: answer([{ ...RM_ROW, hold_qty: 0 }]) });
        renderSection({ ...QUERY, item_type: "RM" });
        expect(screen.getByText("RM-001")).toBeDefined();
        expect(screen.queryByText("HOLD")).toBeNull();
        expect(screen.getByTestId("stock-summary").textContent).not.toContain("Hold");
    });
});

describe("tab Stok: the month, the search, and the zero switch write the URL (AC36)", () => {
    it("a month change writes period_month to the URL and resets the page", () => {
        renderSection({ ...QUERY, period_month: "2026-11" });
        fireEvent.click(screen.getByRole("button", { name: /November 2026/ }));
        fireEvent.click(screen.getByRole("button", { name: "Okt" }));
        expect(navigate).toHaveBeenLastCalledWith({ ...QUERY, period_month: "2026-10", page: 1 });
    });

    it("a search writes the trimmed search to the URL after the debounce and resets the page", async () => {
        renderSection();
        fireEvent.change(screen.getByLabelText("Cari kode atau nama"), { target: { value: "  GOR  " } });
        await waitFor(() => expect(navigate).toHaveBeenLastCalledWith({ ...QUERY, search: "GOR", page: 1 }), { timeout: 2000 });
    });

    it("Tampilkan stok nol writes include_zero to the URL and resets the page", () => {
        renderSection();
        fireEvent.click(screen.getByRole("switch", { name: "Tampilkan stok nol" }));
        expect(navigate).toHaveBeenLastCalledWith({ ...QUERY, include_zero: true, page: 1 });
    });
});

describe("tab Stok: states (AC25)", () => {
    it("shows the Warehouse-not-found state on a 404 (AC25)", () => {
        state({ data: undefined, error: new ApiClientError(404, "Gudang tidak ditemukan") });
        renderSection();
        expect(screen.getByText("Gudang tidak ditemukan")).toBeDefined();
        expect(screen.queryByRole("table")).toBeNull();
    });

    it("shows the load error with a retry for other failures", () => {
        state({ data: undefined, error: new ApiClientError(500, "boom") });
        renderSection();
        expect(screen.getByText("Stok gagal dimuat. Coba lagi.")).toBeDefined();
        expect(screen.getByRole("button", { name: "Coba lagi" })).toBeDefined();
    });
});

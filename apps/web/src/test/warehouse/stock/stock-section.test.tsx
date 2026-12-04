/** @vitest-environment jsdom */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { ApiClientError } from "@/lib/api";
import type { QueryWarehouseStockDTO, ResponseWarehouseStockDTO } from "@erp/shared/warehouse/stock/stock.schema";

const hooks = vi.hoisted(() => ({
    useWarehouseStock: vi.fn(),
    patch: vi.fn(),
    setSearch: vi.fn(),
    refetch: vi.fn(),
}));

vi.mock("@/features/warehouse/stock/use.stock", () => ({
    useWarehouseStock: hooks.useWarehouseStock,
    useWarehouseStockTableState: () => ({ patch: hooks.patch, search: "", setSearch: hooks.setSearch }),
}));

import { WarehouseStockSection } from "@/features/warehouse/stock/components/stock-section";

const query: QueryWarehouseStockDTO = { include_zero: false, page: 1, take: 25, sortBy: "code", sortOrder: "asc" };
const navigate = vi.fn();

const fgData: ResponseWarehouseStockDTO = {
    warehouse: { slug: "pusat", name: "Pusat", type: ["FINISH_GOODS"] },
    item_type: "FG",
    period_month: "2026-11",
    totals: { total_good: 10, total_hold: null, total_reject: 2 },
    items: [{ code: "FG-001", name: "Parfum A", good_qty: 10, hold_qty: null, reject_qty: 2, total_qty: 12, updated_at: new Date("2026-11-20T03:00:00Z") }],
    total: 1,
    page: 1,
    take: 25,
};
const rmData: ResponseWarehouseStockDTO = {
    ...fgData,
    item_type: "RM",
    totals: { total_good: 5, total_hold: 3, total_reject: 0 },
    items: [{ code: "RM-001", name: "Alkohol", good_qty: 5, hold_qty: 3, reject_qty: 0, total_qty: 8, updated_at: new Date("2026-11-20T03:00:00Z") }],
};

function state(overrides: Record<string, unknown> = {}) {
    hooks.useWarehouseStock.mockReturnValue({ data: undefined, isLoading: false, isFetching: false, error: null, refetch: hooks.refetch, ...overrides });
}

function renderSection(types: ("FINISH_GOODS" | "RAW_MATERIAL")[], q: QueryWarehouseStockDTO = query) {
    return render(<WarehouseStockSection slug="pusat" warehouseTypes={types} query={q} navigate={navigate} />);
}

beforeEach(() => state({ data: fgData }));
afterEach(() => {
    cleanup();
    vi.clearAllMocks();
});

describe("WarehouseStockSection", () => {
    it("shows no tab bar for a single Warehouse type", () => {
        renderSection(["FINISH_GOODS"]);
        expect(screen.queryByRole("tablist")).toBeNull();
        expect(screen.getByText("FG-001")).toBeDefined();
    });

    it("shows one tab per type and asks the hook for the first type by default", () => {
        renderSection(["FINISH_GOODS", "RAW_MATERIAL"]);
        expect(screen.getAllByRole("tab").map((t) => t.textContent)).toEqual(["Finished Goods", "Raw Material"]);
        expect(hooks.useWarehouseStock).toHaveBeenCalledWith("pusat", { ...query, item_type: "FG" }, true);
    });

    it("honours item_type from the URL and ignores one the Warehouse does not have", () => {
        renderSection(["FINISH_GOODS", "RAW_MATERIAL"], { ...query, item_type: "RM" });
        expect(hooks.useWarehouseStock).toHaveBeenLastCalledWith("pusat", { ...query, item_type: "RM" }, true);
        renderSection(["FINISH_GOODS"], { ...query, item_type: "RM" });
        expect(hooks.useWarehouseStock).toHaveBeenLastCalledWith("pusat", { ...query, item_type: "FG" }, true);
    });

    it("a tab switch patches item_type and resets the page", () => {
        renderSection(["FINISH_GOODS", "RAW_MATERIAL"]);
        const rmTab = screen.getByRole("tab", { name: "Raw Material" });
        fireEvent.mouseDown(rmTab);
        fireEvent.click(rmTab);
        expect(hooks.patch).toHaveBeenCalledWith({ item_type: "RM" });
    });

    it("shows the HOLD column only on the RM tab (AC14)", () => {
        const { unmount } = renderSection(["FINISH_GOODS"]);
        expect(screen.queryByText("HOLD")).toBeNull();
        unmount();
        state({ data: rmData });
        renderSection(["RAW_MATERIAL"]);
        expect(screen.getAllByText("HOLD").length).toBeGreaterThan(0);
        expect(screen.getByText("RM-001")).toBeDefined();
    });

    it("shows the summary line with totals of the filtered set", () => {
        renderSection(["FINISH_GOODS"]);
        const summary = screen.getByTestId("stock-summary");
        expect(summary.textContent).toContain("Good");
        expect(summary.textContent).toContain("Reject");
        expect(summary.textContent).not.toContain("Hold");
    });

    it("a zero toggle change patches include_zero", () => {
        renderSection(["FINISH_GOODS"]);
        fireEvent.click(screen.getByRole("switch"));
        expect(hooks.patch).toHaveBeenCalledWith({ include_zero: true });
    });

    it("shows a skeleton in the table region while loading", () => {
        state({ data: undefined, isLoading: true });
        renderSection(["FINISH_GOODS"]);
        expect(screen.queryByText("FG-001")).toBeNull();
        expect(screen.getByLabelText("Cari kode atau nama")).toBeDefined();
    });

    it("shows the empty state with no row in the period", () => {
        state({ data: { ...fgData, items: [], total: 0 } });
        renderSection(["FINISH_GOODS"]);
        expect(screen.getByText("Belum ada stok pada periode ini.")).toBeDefined();
    });

    it("shows the no-match state when a search is set", () => {
        state({ data: { ...fgData, items: [], total: 0 } });
        renderSection(["FINISH_GOODS"], { ...query, search: "zzz" });
        expect(screen.getByText("Tidak ada item yang cocok dengan pencarian.")).toBeDefined();
    });

    it("shows the error alert with retry", () => {
        state({ data: undefined, error: new ApiClientError(500, "boom") });
        renderSection(["FINISH_GOODS"]);
        expect(screen.getByText("Stok gagal dimuat. Coba lagi.")).toBeDefined();
        fireEvent.click(screen.getByRole("button", { name: "Coba lagi" }));
        expect(hooks.refetch).toHaveBeenCalledTimes(1);
    });

    it("shows an Indonesian message for 429, not the English server message (QA Q6)", () => {
        state({ data: undefined, error: new ApiClientError(429, "Too many requests") });
        renderSection(["FINISH_GOODS"]);
        expect(screen.getByText("Terlalu banyak permintaan stok. Tunggu sebentar, lalu coba lagi.")).toBeDefined();
        expect(screen.queryByText("Too many requests")).toBeNull();
        expect(screen.getByRole("button", { name: "Coba lagi" })).toBeDefined();
    });

    it("names the default period when the URL has none and the request failed (QA Q7)", () => {
        state({ data: undefined, error: new ApiClientError(429, "Too many requests") });
        renderSection(["FINISH_GOODS"]);
        expect(screen.getByText("Bulan ini")).toBeDefined();
        expect(screen.queryByText("Pilih Periode")).toBeNull();
    });

    it("keeps the period of the URL when the request failed (QA Q7)", () => {
        state({ data: undefined, error: new ApiClientError(500, "boom") });
        renderSection(["FINISH_GOODS"], { ...query, period_month: "2026-09" });
        expect(screen.getByText("September 2026")).toBeDefined();
    });

    it("offers only page sizes up to the stock query cap of 100 (#694)", () => {
        renderSection(["FINISH_GOODS"]);
        fireEvent.keyDown(screen.getByRole("combobox"), { key: "ArrowDown" });
        const sizes = screen.getAllByRole("option").map((option) => option.textContent);
        expect(sizes).toEqual(["10", "25", "50", "100"]);
    });

    it("renders two rows that share a code with distinct row ids (QA Q1)", () => {
        const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
        const row = rmData.items[0];
        state({ data: { ...rmData, items: [{ ...row, name: "RM barcode" }, { ...row, name: "RM slug" }], total: 2 } });
        renderSection(["RAW_MATERIAL"]);
        expect(screen.getByText("RM barcode")).toBeDefined();
        expect(screen.getByText("RM slug")).toBeDefined();
        expect(consoleError.mock.calls.some((call) => String(call[0]).includes("same key"))).toBe(false);
        consoleError.mockRestore();
    });
});

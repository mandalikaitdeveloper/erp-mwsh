/** @vitest-environment jsdom */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { ApiClientError } from "@/lib/api";
import { QueryItemStockTabSchema, type QueryItemStockTabDTO, type ResponseItemStockTabDTO } from "@erp/shared/warehouse/stock/tab/tab.schema";
import { WarehouseItemStockTabSection } from "@/features/warehouse/stock/tab/components/tab-section";
import { PERMISSIONS } from "@/shared/permissions";
import { formatQuantity } from "@/lib/utils";

// Only the query hook is replaced. The table state hook stays real, so the URL patch logic runs (FD04).
const hooks = vi.hoisted(() => ({ useWarehouseItemStockTab: vi.fn() }));
vi.mock("@/features/warehouse/stock/tab/use.tab", async (importOriginal) => ({
    ...(await importOriginal<object>()),
    useWarehouseItemStockTab: hooks.useWarehouseItemStockTab,
}));

// The SKU link is the router Link. The section renders without a router here, so `Link` is a plain anchor with the same href.
vi.mock("@tanstack/react-router", async (importOriginal) => ({
    ...(await importOriginal<object>()),
    Link: (await import("../card/link-mock")).MockLink,
}));

// The SKU link needs the read key of the item type (ui.md → Detail Gudang, tab "Stok"). A test sets the keys it grants.
const auth = vi.hoisted(() => ({ granted: new Set<string>() }));
vi.mock("@/features/auth/use.permissions", () => ({
    usePermissions: () => ({
        has: (key: string) => auth.granted.has(key),
        hasAny: (keys: string[]) => keys.some((key) => auth.granted.has(key)),
        hasAll: (keys: string[]) => keys.every((key) => auth.granted.has(key)),
        isSuperAdmin: false,
    }),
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
    auth.granted = new Set();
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
        expect(screen.getByText("Hold")).toBeDefined();
        expect(screen.getByTestId("stock-summary").textContent).toContain("Hold");
    });

    it("hides the HOLD column and the Hold total on an RM page without held rows", () => {
        state({ data: answer([{ ...RM_ROW, hold_qty: 0 }]) });
        renderSection({ ...QUERY, item_type: "RM" });
        expect(screen.getByText("RM-001")).toBeDefined();
        expect(screen.queryByText("Hold")).toBeNull();
        expect(screen.getByTestId("stock-summary").textContent).not.toContain("Hold");
    });
});

describe("tab Stok: the table toolbar above the column headings (DS-B02, DS-B04, S10-F1)", () => {
    it("shows the title with the count of the FG tab, and the toolbar comes before the table", () => {
        state({ data: { ...answer([FG_ROW]), total: 42 } });
        renderSection();
        const toolbar = screen.getByRole("group", { name: "Toolbar Daftar Item FG" });
        // The space before the count is a CSS margin of the toolbar, so textContent has none.
        expect(toolbar.querySelector("h2")?.textContent).toBe("Item FG(42)");
        const table = screen.getByRole("table");
        expect(toolbar.compareDocumentPosition(table) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    });

    it("shows the title with the count of the RM tab", () => {
        state({ data: { ...answer([RM_ROW]), total: 7 } });
        renderSection({ ...QUERY, item_type: "RM" });
        expect(screen.getByRole("group", { name: "Toolbar Daftar Item RM" }).querySelector("h2")?.textContent).toBe("Item RM(7)");
    });

    it("reload reads the tab again", () => {
        const refetch = vi.fn();
        state({ refetch });
        renderSection();
        fireEvent.click(screen.getByRole("button", { name: "Muat Ulang Item FG" }));
        expect(refetch).toHaveBeenCalledTimes(1);
    });

    it("shows the column settings control", () => {
        renderSection();
        expect(screen.getByRole("button", { name: "Kolom" })).toBeDefined();
    });

    it("has no CSV or Print PDF button, since the tab has no report endpoint", () => {
        renderSection();
        expect(screen.queryByRole("button", { name: /CSV/ })).toBeNull();
        expect(screen.queryByRole("button", { name: /Print PDF/ })).toBeNull();
    });
});

describe("tab Stok: the live balance with no month (AC7, BR5)", () => {
    it("shows 15 for the item with no month picker (AC7)", () => {
        state({ data: answer([{ ...FG_ROW, good_qty: 15, reject_qty: 0, total_qty: 15 }]) });
        renderSection();
        const row = screen.getByRole("row", { name: /FG-001/ });
        expect(row.textContent).toContain("15");
        // The old picker was a button named by the month. The section has no button but the two tabs' own controls.
        expect(screen.queryByRole("button", { name: /Bulan|20\d\d/ })).toBeNull();
        expect(screen.queryByText("Bulan ini")).toBeNull();
    });

    it("shows the empty text of a Warehouse with no stock, with no period (ui.md → States)", () => {
        state({ data: answer([]) });
        renderSection();
        expect(screen.getByText("Belum ada stok di gudang ini.")).toBeDefined();
        expect(screen.queryByText(/pada periode ini/)).toBeNull();
    });
});

describe("tab Stok: the SKU link to the Kartu Stok needs the read key of the item type (AC19, ui.md)", () => {
    it("links an FG SKU to the Kartu Stok of the item, with this Warehouse chosen, with the FG read key", () => {
        auth.granted = new Set([PERMISSIONS.warehouse.itemStockFgRead]);
        renderSection();
        expect(screen.getByRole("link", { name: "FG-001" }).getAttribute("href"))
            .toBe(`/warehouse/stock/fg/id-FG-001/kartu-stok?location_slug=${SLUG}`);
    });

    it("shows the FG SKU as plain text without the FG read key, also with the RM read key", () => {
        auth.granted = new Set([PERMISSIONS.warehouse.itemStockRmRead]);
        renderSection();
        expect(screen.getByText("FG-001")).toBeDefined();
        expect(screen.queryByRole("link", { name: "FG-001" })).toBeNull();
    });

    it("links an RM SKU to the RM Kartu Stok with the RM read key, and not with the FG read key", () => {
        state({ data: answer([RM_ROW]) });
        auth.granted = new Set([PERMISSIONS.warehouse.itemStockFgRead]);
        const { unmount } = renderSection({ ...QUERY, item_type: "RM" });
        expect(screen.queryByRole("link", { name: "RM-001" })).toBeNull();
        unmount();

        auth.granted = new Set([PERMISSIONS.warehouse.itemStockRmRead]);
        renderSection({ ...QUERY, item_type: "RM" });
        expect(screen.getByRole("link", { name: "RM-001" }).getAttribute("href"))
            .toBe(`/warehouse/stock/rm/id-RM-001/kartu-stok?location_slug=${SLUG}`);
    });
});

describe("tab Stok: the search and the zero switch write the URL (AC36)", () => {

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


it("renders GOOD balance, reserved, and available in Detail Gudang", () => {
    state({ data: answer([{ ...FG_ROW, good_reserved_qty: 8, good_available_qty: 2, good_shortage_qty: 0 }]) });
    renderSection();
    const row = screen.getByRole("row", { name: /FG-001/ });
    const cells = Array.from(row.querySelectorAll("td")).map((cell) => cell.textContent?.trim());
    expect(cells.slice(2, 5)).toEqual(["10", "8", "2"]);
    expect(screen.getByRole("columnheader", { name: "Good" })).toBeTruthy();
});

 it("shows shortage and missing availability in Detail Gudang", () => {
    state({ data: answer([{ ...FG_ROW, good_reserved_qty: 8, good_available_qty: 2, good_shortage_qty: 2 }]) });
    const view = renderSection();
    expect(screen.getByText("Kurang 2").classList.contains("text-destructive")).toBe(true);
    view.unmount();
    state({ data: answer([{ ...FG_ROW, good_reserved_qty: undefined, good_available_qty: undefined }]) });
    renderSection();
    const row = screen.getByRole("row", { name: /FG-001/ });
    expect(Array.from(row.querySelectorAll("td")).map((cell) => cell.textContent?.trim()).slice(3, 5)).toEqual(["–", "–"]);
});

it("requests the shared default group and sorts SKU on successive clicks", () => {
    const query = QueryItemStockTabSchema.parse({});
    const view = renderSection(query);
    expect(hooks.useWarehouseItemStockTab).toHaveBeenLastCalledWith(SLUG, expect.objectContaining({ sortBy: "group" }), true);
    fireEvent.click(screen.getByRole("button", { name: /^SKU$/i }));
    expect(navigate).toHaveBeenLastCalledWith(expect.objectContaining({ sortBy: "sku", sortOrder: "asc" }));
    view.rerender(<WarehouseItemStockTabSection slug={SLUG} query={{ ...query, sortBy: "sku" }} navigate={navigate} />);
    fireEvent.click(screen.getByRole("button", { name: /^SKU$/i }));
    expect(navigate).toHaveBeenLastCalledWith(expect.objectContaining({ sortBy: "sku", sortOrder: "desc" }));
});

describe("tab Stok at Gudang QC: SKU, name with chip, GOOD, REJECT, Tersedia 0 (AC63, BR37)", () => {
    // Q holds GOOD that is decided but not yet handed over, and REJECT that waits for an exit. Nothing is available (BR37).
    const Q_FG = {
        ...FG_ROW, sku: "KTP-GOR", name: "KETUPAT GORGEOUS", good_qty: 100, good_reserved_qty: 0, good_available_qty: 0,
        reject_qty: 100, reject_reserved_qty: 0, return_qty: 0, return_reserved_qty: 0, total_qty: 200,
    };
    const Q_RM = { ...RM_ROW, sku: "SHR-10", name: "SHRINK 10", good_qty: 1400, good_reserved_qty: 0, good_available_qty: 0, hold_qty: 0, reject_qty: 100, total_qty: 1500 };

    it("shows an FG item: SKU, name with the chip FG, Good 100, Tersedia 0, Gudang Reject 100", () => {
        state({ data: answer([Q_FG]) });
        renderSection();
        const row = screen.getByRole("row", { name: /KTP-GOR/ });
        const cells = Array.from(row.querySelectorAll("td")).map((cell) => cell.textContent?.trim());
        expect(cells[0]).toBe("KTP-GOR");
        expect(cells[1]).toBe("KETUPAT GORGEOUS" + "FG");
        // Good Saldo, Dipesan, Tersedia, then Gudang Reject Saldo and Dipesan.
        expect(cells.slice(2, 7)).toEqual(["100", "0", "0", "100", "0"]);
    });

    it("shows an RM item with two decimals: Good 1.400, Tersedia 0, Reject 100, and the chip RM", () => {
        state({ data: answer([Q_RM]) });
        renderSection({ ...QUERY, item_type: "RM" });
        const row = screen.getByRole("row", { name: /SHR-10/ });
        const cells = Array.from(row.querySelectorAll("td")).map((cell) => cell.textContent?.trim());
        expect(cells[1]).toBe("SHRINK 10" + "RM");
        expect(cells.slice(2, 6)).toEqual([formatQuantity(1400), "0", "0", formatQuantity(100)]);
        expect(screen.getByTestId("stock-summary").textContent).toContain("Reject");
    });
});

/** @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { createStore, Provider } from "jotai";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
    ResponseItemStockSalesImportLineListSchema,
    ResponseItemStockSalesImportSchema,
} from "@erp/shared/warehouse/stock/outlet-sales/outlet-sales.schema";
import { OutletSalesDetail } from "@/features/warehouse/stock/outlet-sales/components/outlet-sales-detail";
import { validateOutletSalesLinesSearch } from "@/features/warehouse/stock/outlet-sales/outlet-sales-state";
import { ApiClientError, ApiOutcomeUnknownError } from "@/lib/api";
import { PERMISSIONS } from "@/shared/permissions";
import { errorAtom, notificationAtom } from "@/shared/store";
import { cancelledBody, detailBody, linesBody, outlet } from "./outlet-sales-fixtures";

const SLUG = "ipo-202612-00001";
const KEY = "key-1";
// One outlet and item pair is one row: the import refuses a duplicate (BR89), so the two lines name two items.
const OTHER_ITEM_ID = "00000000-0000-4000-8000-000000000002";
const api = vi.hoisted(() => ({
    granted: new Set<string>(),
    detail: { data: undefined as unknown, isPending: false, isError: false, isFetching: false, refetch: vi.fn() },
    lines: { data: undefined as unknown, isLoading: false, isError: false, isFetching: false, refetch: vi.fn() },
    linesQueries: [] as unknown[],
    outcome: {} as Record<string, unknown>,
}));

vi.mock("@tanstack/react-router", async (importOriginal) => ({
    ...(await importOriginal<object>()),
    useNavigate: () => vi.fn(),
    Link: (await import("@/test/warehouse/stock/card/link-mock")).MockLink,
}));
vi.mock("@/features/auth/use.permissions", () => ({
    usePermissions: () => ({
        has: (key: string) => api.granted.has(key),
        hasAny: (keys: string[]) => keys.some((key) => api.granted.has(key)),
        hasAll: (keys: string[]) => keys.every((key) => api.granted.has(key)),
        isSuperAdmin: false,
    }),
}));
vi.mock("@/features/warehouse/stock/outlet-sales/use.outlet-sales", async (importOriginal) => ({
    ...(await importOriginal<object>()),
    useOutletSalesImport: () => api.detail,
    useOutletSalesImportLines: (_slug: string, query: unknown) => { api.linesQueries.push(query); return api.lines; },
    useActionCancelOutletSalesImport: () => api.outcome,
}));

const posted = ResponseItemStockSalesImportSchema.parse({ ...detailBody, outlet_count: 2, line_count: 2, sales_qty: 5, outlets: [{ ...outlet, sales_qty: 3, customer_return_qty: 0 }, { slug: "otl-gc", code: "OTL-GC", name: "Outlet Grand City", sales_qty: 2, customer_return_qty: 0 }] });
const cancelled = ResponseItemStockSalesImportSchema.parse(cancelledBody);
const idleOutcome = (change: object = {}) => ({
    status: "idle", error: null, reloadError: null, isSaving: false, attempt: null, postReplayRejection: null, firstSendFailure: null, resending: false, canResend: false,
    submit: vi.fn(async () => ({ sent: true, response: cancelled })), resend: vi.fn(async () => ({ sent: true, response: cancelled })),
    checkData: vi.fn(), discard: vi.fn(), acknowledge: vi.fn(() => true), ...change,
});
const renderPage = (store = createStore()) => {
    const onSearchChange = vi.fn();
    render(<Provider store={store}><OutletSalesDetail slug={SLUG} search={validateOutletSalesLinesSearch({})} onSearchChange={onSearchChange} /></Provider>);
    return { store, onSearchChange };
};
const openDialog = () => {
    fireEvent.click(screen.getByRole("button", { name: "Batalkan Impor" }));
    return screen.getByRole("dialog");
};

beforeEach(() => {
    api.granted = new Set([PERMISSIONS.outlet.itemStockRead, PERMISSIONS.outlet.itemStockSalesImport]);
    api.detail.data = posted;
    api.detail.isPending = false;
    api.detail.isError = false;
    api.lines.data = ResponseItemStockSalesImportLineListSchema.parse({ ...linesBody, items: [...linesBody.items, { outlet, item: { id: OTHER_ITEM_ID, sku: "GOR-50", name: "Gor 50" }, qty: -2, kind: "CUSTOMER_RETURN" }], total: 2 });
    api.lines.isLoading = false;
    api.lines.isError = false;
    api.linesQueries = [];
    api.outcome = idleOutcome();
    vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
    Element.prototype.scrollIntoView = () => undefined;
});
afterEach(() => { cleanup(); vi.clearAllMocks(); });

describe("Import page (ui.md S7g, object page)", () => {
    it("shows the header facts and the totals of a posted import (AC176)", () => {
        renderPage();
        expect(screen.getByRole("heading", { level: 1, name: /IPO-202612-00001/ })).toBeTruthy();
        expect(screen.getByText("Diposting")).toBeTruthy();
        expect(screen.getByText("05 Des 2026")).toBeTruthy();
        expect(screen.getByText("admin@test.local")).toBeTruthy();
        expect(screen.getByText("Total Penjualan").nextElementSibling?.textContent).toBe("5");
        expect(screen.getByText("Total Retur Pelanggan").nextElementSibling?.textContent).toBe("0");
        expect(screen.getByText("Outlet", { selector: "dt" }).nextElementSibling?.textContent).toBe("2");
        expect(screen.queryByText("Dibatalkan oleh")).toBeNull();
    });

    it("lists the lines with the kind of each row and reads them with the URL state", () => {
        renderPage();
        const sale = screen.getByRole("row", { name: /GOR-30/ });
        expect(within(sale).getAllByRole("cell").map((cell) => cell.textContent)).toEqual(["OTL-TP", "GOR-30", "Gor 30", "3", "Penjualan"]);
        expect(within(screen.getByRole("row", { name: /GOR-50/ })).getByText("Retur Pelanggan")).toBeTruthy();
        expect(api.linesQueries.at(-1)).toEqual({ page: 1, take: 25 });
    });

    it("writes the outlet filter of the lines into the URL with the page back to 1", async () => {
        const { onSearchChange } = renderPage();
        fireEvent.click(screen.getByRole("combobox", { name: "Outlet" }));
        fireEvent.click(await screen.findByRole("option", { name: "Outlet Grand City" }));
        expect(onSearchChange).toHaveBeenCalledWith({ outlet: "otl-gc", page: 1 });
    });

    it("shows Dibatalkan with who, when, and why for a cancelled import, and no action (BR93)", () => {
        api.detail.data = cancelled;
        renderPage();
        expect(screen.getByText("Dibatalkan")).toBeTruthy();
        expect(screen.getByText("Dibatalkan oleh").nextElementSibling?.textContent).toBe("admin@test.local");
        expect(screen.getByText("Alasan").nextElementSibling?.textContent).toBe("Salah file");
        expect(screen.queryByRole("button", { name: "Batalkan Impor" })).toBeNull();
    });

    it("hides Batalkan Impor without the import key (BR94)", () => {
        api.granted = new Set([PERMISSIONS.outlet.itemStockRead]);
        renderPage();
        expect(screen.queryByRole("button", { name: "Batalkan Impor" })).toBeNull();
        expect(screen.getByText("Diposting")).toBeTruthy();
    });

    it.each([
        ["Pembaca outlet", [PERMISSIONS.outlet.itemStockRead], false],
        ["Admin penjualan outlet", [PERMISSIONS.outlet.itemStockRead, PERMISSIONS.outlet.itemStockSalesImport], true],
        ["Pengubah stok outlet", [PERMISSIONS.outlet.itemStockRead, PERMISSIONS.outlet.itemStockWrite], false],
    ])("Permission matrix, %s: opens the import page and shows Batalkan Impor only when allowed", (_role, keys, canCancel) => {
        api.granted = new Set(keys);
        renderPage();
        expect(screen.getByText("Diposting")).toBeTruthy();
        expect(screen.queryByRole("button", { name: "Batalkan Impor" }) !== null).toBe(canCancel);
    });

    it("writes the SKU or name search of the lines into the URL with the page back to 1", async () => {
        const { onSearchChange } = renderPage();
        fireEvent.change(screen.getByRole("textbox", { name: "Cari SKU atau nama" }), { target: { value: " GOR " } });
        await waitFor(() => expect(onSearchChange).toHaveBeenCalledWith({ search: "GOR", page: 1 }));
    });

    it("shows the empty state of the lines and the load error of the page", () => {
        api.lines.data = ResponseItemStockSalesImportLineListSchema.parse({ items: [], total: 0, page: 1, take: 25 });
        renderPage();
        expect(screen.getByText("Tidak ada baris yang cocok.")).toBeTruthy();
        cleanup();
        api.detail.data = undefined;
        api.detail.isError = true;
        renderPage();
        fireEvent.click(screen.getByRole("button", { name: "Coba Lagi" }));
        expect(api.detail.refetch).toHaveBeenCalled();
    });
});

describe("Dialog Batalkan Impor (AC172, AC173)", () => {
    it("explains the reverse and refuses an empty reason without a request", async () => {
        renderPage();
        const dialog = openDialog();
        expect(within(dialog).getByText("Semua stok dari impor ini dikembalikan: Good outlet bertambah sebesar penjualan, Penyimpanan Return berkurang sebesar retur pelanggan.")).toBeTruthy();
        fireEvent.click(within(dialog).getByRole("button", { name: "Batalkan Impor" }));
        expect(await within(dialog).findByText("Alasan wajib diisi")).toBeTruthy();
        expect((api.outcome.submit as ReturnType<typeof vi.fn>)).not.toHaveBeenCalled();
    });

    it("sends the reason with the version, then toasts and closes (AC172)", async () => {
        const { store } = renderPage();
        const dialog = openDialog();
        fireEvent.change(within(dialog).getByRole("textbox", { name: /Alasan/ }), { target: { value: "Salah file" } });
        fireEvent.click(within(dialog).getByRole("button", { name: "Batalkan Impor" }));
        await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
        expect(api.outcome.submit).toHaveBeenCalledWith({ reason: "Salah file", expected_version: 1 });
        expect(store.get(notificationAtom)).toMatchObject({ message: "Impor dibatalkan" });
    });

    it("keeps the dialog open and shows the ui.md refusal text when Return Sisa is short (AC173)", () => {
        // The server text names RETURN and Tersedia; the dialog shows the screen term and the Sisa of the first refused entry.
        const serverText = "Tersedia RETURN di outlet ini 0. Jumlah 2 melebihi stok yang tersedia.";
        const body = {
            success: false,
            code: "STOCK_INSUFFICIENT",
            message: serverText,
            details: [{ item_id: "00000000-0000-4000-8000-000000000001", outlet_id: "11111111-1111-4111-8111-111111111111", stock_condition: "RETURN", on_hand_qty: 2, reserved_qty: 2, available_qty: 0, path: [0] }],
        };
        const error = new ApiClientError(400, serverText, body);
        api.outcome = idleOutcome({ status: "failure", error, firstSendFailure: { key: KEY, error } });
        renderPage();
        const dialog = openDialog();
        expect(within(dialog).getByText("Tidak bisa dibatalkan: Penyimpanan Return di outlet sudah dipakai (Sisa: 0).")).toBeTruthy();
        expect(within(dialog).queryByText(/RETURN/)).toBeNull();
        expect(api.outcome.acknowledge).toHaveBeenCalledWith(KEY);
    });

    it("shows the Sisa of the first refused entry and keeps the server text when the details are missing", () => {
        const withDetails = new ApiClientError(400, "x", { code: "STOCK_INSUFFICIENT", details: [{ stock_condition: "RETURN", outlet_id: "o1", available_qty: 3 }, { stock_condition: "RETURN", outlet_id: "o2", available_qty: 0 }] });
        api.outcome = idleOutcome({ status: "failure", error: withDetails, firstSendFailure: { key: KEY, error: withDetails } });
        renderPage();
        expect(within(openDialog()).getByText("Tidak bisa dibatalkan: Penyimpanan Return di outlet sudah dipakai (Sisa: 3).")).toBeTruthy();
        cleanup();
        const bare = new ApiClientError(400, "Pesan server", { code: "STOCK_INSUFFICIENT" });
        api.outcome = idleOutcome({ status: "failure", error: bare, firstSendFailure: { key: KEY, error: bare } });
        renderPage();
        expect(within(openDialog()).getByText("Pesan server")).toBeTruthy();
    });

    it("shows the S7d rate-limit text in the toast when the cancel is limited (Messages: Rate limit)", () => {
        const store = createStore();
        const view = render(<Provider store={store}><OutletSalesDetail slug={SLUG} search={validateOutletSalesLinesSearch({})} onSearchChange={vi.fn()} /></Provider>);
        openDialog();
        api.outcome = idleOutcome({ status: "failure", error: new ApiClientError(429, "Too many requests", { code: "RATE_LIMITED" }) });
        view.rerender(<Provider store={store}><OutletSalesDetail slug={SLUG} search={validateOutletSalesLinesSearch({})} onSearchChange={vi.fn()} /></Provider>);
        expect(store.get(errorAtom)).toMatchObject({ message: "Terlalu banyak permintaan impor. Tunggu sebentar, lalu coba lagi." });
    });

    it("words a stale version and an import that another user cancelled", () => {
        api.outcome = idleOutcome({ firstSendFailure: { key: KEY, error: new ApiClientError(409, "x", { code: "SALES_IMPORT_CANCELLED" }) } });
        renderPage();
        expect(within(openDialog()).getByText("Impor ini sudah dibatalkan. Muat ulang.")).toBeTruthy();
    });

    it("shows the integration text in the dialog when the outlet is set on a client (BR16)", () => {
        api.outcome = idleOutcome({ firstSendFailure: { key: KEY, error: new ApiClientError(409, "x", { code: "STOCK_LOCATION_INTEGRATION_MANAGED" }) } });
        renderPage();
        expect(within(openDialog()).getByText("Stok outlet ini dikelola client integrasi. Ubah stok lewat dokumen stok client.")).toBeTruthy();
    });

    it("offers Kirim Ulang with the same key after a lost answer, never a second Batalkan Impor", async () => {
        api.outcome = idleOutcome({ status: "uncertain", attempt: { phase: "uncertain", key: KEY, payload: { reason: "Salah file", expected_version: 1 } }, error: new ApiOutcomeUnknownError("network", new Error("lost")), canResend: true });
        renderPage();
        const dialog = openDialog();
        expect(within(dialog).getByText("Status penyimpanan belum pasti")).toBeTruthy();
        expect(within(dialog).queryByRole("button", { name: "Batalkan Impor" })).toBeNull();
        fireEvent.click(within(dialog).getByRole("button", { name: "Kirim Ulang" }));
        await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
        expect(api.outcome.resend).toHaveBeenCalled();
    });
});

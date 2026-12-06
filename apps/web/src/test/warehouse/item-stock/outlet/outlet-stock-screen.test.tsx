/** @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ResponseItemStockOutletListSchema } from "@erp/shared/warehouse/item-stock/outlet/outlet.schema";
import { OutletStockScreen } from "@/features/warehouse/item-stock/outlet/components/outlet-stock-screen";
import { validateOutletItemStockSearch } from "@/features/warehouse/item-stock/outlet/outlet-state";
import { PERMISSIONS } from "@/shared/permissions";
import { listBody, outlet } from "./outlet-fixtures";

// The screen reads through the feature hooks. The fakes answer like the API would; the table state hook stays real.
const api = vi.hoisted(() => ({
    granted: new Set<string>(),
    list: { data: undefined as unknown, isLoading: false, isError: false, isFetching: false, error: null as unknown, refetch: vi.fn() },
    csv: vi.fn(),
    print: vi.fn(),
}));

vi.mock("@tanstack/react-router", async (importOriginal) => ({
    ...(await importOriginal<object>()),
    useNavigate: () => vi.fn(),
    useBlocker: () => ({ status: "idle", proceed: () => undefined, reset: () => undefined }),
    Link: (await import("../card/link-mock")).MockLink,
}));
vi.mock("@/features/auth/use.permissions", () => ({
    usePermissions: () => ({
        has: (key: string) => api.granted.has(key),
        hasAny: (keys: string[]) => keys.some((key) => api.granted.has(key)),
        hasAll: (keys: string[]) => keys.every((key) => api.granted.has(key)),
        isSuperAdmin: false,
    }),
}));
vi.mock("@/features/warehouse/item-stock/outlet/use.outlet", async (importOriginal) => ({
    ...(await importOriginal<object>()),
    useOutletItemStockList: () => api.list,
    useOutletItemStockOptions: () => ({ data: [outlet, { slug: "otl-pi", code: "OTL-PI", name: "Outlet Pondok Indah" }], isLoading: false, isError: false }),
    useFormOutletAdjust: () => ({ status: "idle", isSaving: false, resending: false, attempt: null, canResend: false, submit: vi.fn(), resend: vi.fn(), acknowledge: vi.fn(), firstSendFailure: null, postReplayRejection: null, error: null }),
    useActionOutletCondition: () => ({ status: "idle", isSaving: false, resending: false, attempt: null, canResend: false, submit: vi.fn(), resend: vi.fn(), acknowledge: vi.fn(), firstSendFailure: null, postReplayRejection: null, error: null }),
    useActionOutletReport: () => ({ isPending: false, exportCsv: api.csv, printPdf: api.print }),
}));

const search = () => validateOutletItemStockSearch({});
const renderScreen = (overrides: Partial<ReturnType<typeof search>> = {}, onSearchChange = vi.fn()) =>
    render(<OutletStockScreen search={{ ...search(), ...overrides }} onSearchChange={onSearchChange} />);

beforeEach(() => {
    api.granted = new Set([PERMISSIONS.outlet.itemStockRead]);
    api.list.data = ResponseItemStockOutletListSchema.parse(listBody);
    api.list.isLoading = false;
    api.list.isError = false;
    vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
    Element.prototype.scrollIntoView = () => undefined;
});
afterEach(() => { cleanup(); vi.clearAllMocks(); });

describe("Stok Item Outlet, tab Daftar (AC159)", () => {
    it("shows the title, the tab Daftar, and the column groups of GOOD and Penyimpanan Return", () => {
        renderScreen();
        expect(screen.getByRole("heading", { level: 1, name: "Stok Item Outlet" })).toBeTruthy();
        expect(screen.getByRole("tab", { name: "Daftar" })).toBeTruthy();
        expect(screen.getByText("Penyimpanan Return")).toBeTruthy();
        for (const name of ["Outlet", "SKU", "Nama", "Good", "Saldo", "Dipesan", "Total"]) expect(screen.getAllByText(name).length).toBeGreaterThan(0);
    });

    it("shows GOOD 3, RETURN 2, Dipesan 1, and the total 5 on the row of OTL-TP", () => {
        renderScreen();
        const row = screen.getByText("GOR-30").closest("tr");
        expect(row).toBeTruthy();
        const cells = Array.from(row?.querySelectorAll("td") ?? []).map((cell) => cell.textContent?.trim());
        expect(cells.slice(0, 7)).toEqual(["OTL-TP Outlet Tunjungan Plaza", "GOR-30", "Gor 30", "3", "2", "1", "5"]);
    });

    it("links the SKU to the Kartu Stok of the outlet", () => {
        renderScreen();
        expect(screen.getByRole("link", { name: "GOR-30" }).getAttribute("href")).toBe("/outlet/item-stock/00000000-0000-4000-8000-000000000001?outlet=otl-tp");
    });

    it("shows CSV and Print PDF with the read key and sends the filters of the URL", () => {
        renderScreen({ search: "GOR", outlet: "otl-tp" });
        fireEvent.click(screen.getByRole("button", { name: /^CSV/ }));
        expect(api.csv).toHaveBeenCalledWith({ search: "GOR", outlet: "otl-tp" });
        fireEvent.click(screen.getByRole("button", { name: /^Print PDF/ }));
        expect(api.print).toHaveBeenCalledWith({ search: "GOR", outlet: "otl-tp" });
    });

    it("writes the Outlet filter to the URL and resets the page", async () => {
        const onSearchChange = vi.fn();
        renderScreen({ page: 3 }, onSearchChange);
        fireEvent.click(screen.getByRole("combobox", { name: "Outlet" }));
        fireEvent.click(await screen.findByRole("option", { name: "Outlet Pondok Indah" }));
        expect(onSearchChange).toHaveBeenCalledWith({ outlet: "otl-pi", page: 1 });
    });
});

describe("row actions follow the keys (matrix of ui.md S7f)", () => {
    const grant = (...keys: string[]) => { api.granted = new Set([PERMISSIONS.outlet.itemStockRead, ...keys]); };
    const rowActions = () => within(screen.getByText("GOR-30").closest("tr") as HTMLElement);
    // Radix opens the menu on a key press in jsdom.
    const openMenu = () => fireEvent.keyDown(rowActions().getByRole("button", { name: "Pilih aksi" }), { key: "Enter" });

    it("a reader sees one direct button Kartu Stok", () => {
        renderScreen();
        expect(rowActions().getByRole("link", { name: "Kartu Stok" })).toBeTruthy();
        expect(rowActions().queryByRole("button", { name: "Pilih aksi" })).toBeNull();
        expect(rowActions().queryByRole("button", { name: "Adjust Stok" })).toBeNull();
    });

    it("the write key adds Adjust Stok in the menu Pilih aksi, without Ubah Kondisi", async () => {
        grant(PERMISSIONS.outlet.itemStockWrite);
        renderScreen();
        openMenu();
        const names = (await screen.findAllByRole("menuitem")).map((item) => item.textContent?.trim());
        expect(names).toEqual(["Adjust Stok", "Kartu Stok"]);
    });

    it("the return key adds Ubah Kondisi, without Adjust Stok", async () => {
        grant(PERMISSIONS.outlet.itemStockReturn);
        renderScreen();
        openMenu();
        const names = (await screen.findAllByRole("menuitem")).map((item) => item.textContent?.trim());
        expect(names).toEqual(["Ubah Kondisi", "Kartu Stok"]);
    });

    it("both keys list the three actions, Kartu Stok last", async () => {
        grant(PERMISSIONS.outlet.itemStockWrite, PERMISSIONS.outlet.itemStockReturn);
        renderScreen();
        openMenu();
        const names = (await screen.findAllByRole("menuitem")).map((item) => item.textContent?.trim());
        expect(names).toEqual(["Adjust Stok", "Ubah Kondisi", "Kartu Stok"]);
    });

    it("opens the Adjust panel with the outlet read-only and the Saldo of GOOD", async () => {
        grant(PERMISSIONS.outlet.itemStockWrite);
        renderScreen();
        openMenu();
        fireEvent.click(await screen.findByRole("menuitem", { name: "Adjust Stok" }));
        const panel = await screen.findByRole("dialog");
        expect(within(panel).getByText("Adjust Stok Outlet")).toBeTruthy();
        expect(within(panel).getByText("GOR-30 — Gor 30")).toBeTruthy();
        expect(within(panel).getByText("OTL-TP Outlet Tunjungan Plaza")).toBeTruthy();
        expect(within(panel).getByText("Saldo: 3")).toBeTruthy();
    });

    it("opens the condition panel with Good → Return fixed and no attachment field", async () => {
        grant(PERMISSIONS.outlet.itemStockReturn);
        renderScreen();
        openMenu();
        fireEvent.click(await screen.findByRole("menuitem", { name: "Ubah Kondisi" }));
        const panel = await screen.findByRole("dialog");
        expect(within(panel).getByText("Good → Return")).toBeTruthy();
        expect(within(panel).queryByText(/Lampiran/)).toBeNull();
        expect(within(panel).getByText("Saldo Good: 3")).toBeTruthy();
    });
});

describe("states of the Daftar (ui.md S7f, States)", () => {
    it("shows the empty text without rows and without filters", () => {
        api.list.data = ResponseItemStockOutletListSchema.parse({ ...listBody, items: [], total: 0 });
        renderScreen();
        expect(screen.getByText("Belum ada stok item di outlet.")).toBeTruthy();
    });

    it("shows the filtered empty text with a search", () => {
        api.list.data = ResponseItemStockOutletListSchema.parse({ ...listBody, items: [], total: 0 });
        renderScreen({ search: "ZZZ" });
        expect(screen.getByText("Tidak ada item yang cocok. Ubah pencarian atau filter.")).toBeTruthy();
    });

    it("shows a load error Alert with a retry that reads again", () => {
        api.list.data = undefined;
        api.list.isError = true;
        renderScreen();
        fireEvent.click(screen.getByRole("button", { name: "Muat ulang" }));
        expect(api.list.refetch).toHaveBeenCalledOnce();
    });

    it("shows skeleton rows while the first read waits", () => {
        api.list.data = undefined;
        api.list.isLoading = true;
        renderScreen();
        expect(screen.queryByText("GOR-30")).toBeNull();
        expect(screen.queryByText("Belum ada stok item di outlet.")).toBeNull();
    });
});

/** @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ResponseItemStockOutletCardSchema } from "@erp/shared/warehouse/item-stock/outlet/outlet.schema";
import { OutletCardScreen } from "@/features/warehouse/item-stock/outlet/components/outlet-card-screen";
import { validateOutletCardSearch } from "@/features/warehouse/item-stock/outlet/outlet-state";
import { ITEM_ID, cardBody, outlet } from "./outlet-fixtures";

const hooks = vi.hoisted(() => ({ card: vi.fn(), options: vi.fn() }));
vi.mock("@/features/warehouse/item-stock/outlet/use.outlet", async (importOriginal) => ({
    ...(await importOriginal<object>()),
    useOutletItemStockCard: hooks.card,
    useOutletItemStockOptions: hooks.options,
}));
vi.mock("@tanstack/react-router", async (original) => ({ ...(await original<object>()), Link: (await import("../card/link-mock")).MockLink }));

const pi = { slug: "otl-pi", code: "OTL-PI", name: "Outlet Pondok Indah" };
const ready = (change: object = {}) => ({ data: ResponseItemStockOutletCardSchema.parse({ ...cardBody, ...change }), isLoading: false, isError: false, isFetching: false, error: null, refetch: vi.fn() });
const renderScreen = (raw: Record<string, unknown> = { outlet: "otl-tp" }, onSearchChange = vi.fn()) =>
    render(<OutletCardScreen itemId={ITEM_ID} search={validateOutletCardSearch(raw)} onSearchChange={onSearchChange} />);

beforeEach(() => {
    hooks.card.mockReturnValue(ready());
    hooks.options.mockReturnValue({ data: [outlet, pi], isLoading: false, isError: false });
    vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
    Element.prototype.scrollIntoView = () => undefined;
});
afterEach(() => { cleanup(); vi.clearAllMocks(); });

describe("OutletCardScreen (Kartu Stok of an outlet)", () => {
    it("shows the item, the summary line, and the movement with its reason", () => {
        renderScreen();
        expect(screen.getByRole("heading", { level: 1, name: "Kartu Stok" })).toBeTruthy();
        expect(screen.getByText("GOR-30 · Gor 30")).toBeTruthy();
        expect(screen.getByTestId("card-summary").textContent).toBe("Saldo awal 1 · Masuk 2 · Keluar 0 · Saldo akhir 3");
        expect(screen.getByText("Hitung ulang")).toBeTruthy();
        expect(screen.getByRole("link", { name: /Kembali ke Stok Item Outlet/ }).getAttribute("href")).toContain("/outlet/item-stock");
    });

    it("reads with the outlet of the URL and the GOOD condition by default", () => {
        renderScreen();
        expect(hooks.card).toHaveBeenCalledWith(ITEM_ID, expect.objectContaining({ outlet: "otl-tp", stock_condition: "GOOD", page: 1 }));
    });

    it("lists the outlets in the select Outlet and writes the pick to the URL", async () => {
        const onSearchChange = vi.fn();
        renderScreen({ outlet: "otl-tp" }, onSearchChange);
        fireEvent.click(screen.getByRole("combobox", { name: "Outlet" }));
        fireEvent.click(await screen.findByRole("option", { name: "Outlet Pondok Indah" }));
        expect(onSearchChange).toHaveBeenCalledWith(expect.objectContaining({ outlet: "otl-pi", page: 1 }));
    });

    it("offers only the conditions Good and Return", async () => {
        renderScreen();
        fireEvent.click(screen.getByRole("combobox", { name: "Kondisi" }));
        const names = (await screen.findAllByRole("option")).map((option) => option.textContent?.trim());
        expect(names).toEqual(["Good", "Return"]);
    });

    it("asks to pick an outlet when the URL names none, and reads nothing", () => {
        hooks.card.mockReturnValue({ data: undefined, isLoading: false, isError: false, isFetching: false, error: null, refetch: vi.fn() });
        renderScreen({});
        expect(screen.getByText("Pilih outlet untuk melihat Kartu Stok.")).toBeTruthy();
        expect(screen.queryByTestId("card-summary")).toBeNull();
    });

    it("shows the empty text of a range without movement", () => {
        hooks.card.mockReturnValue(ready({ items: [], total: 0 }));
        renderScreen();
        expect(screen.getByText("Belum ada mutasi pada rentang ini.")).toBeTruthy();
    });

    it("shows a load error with a retry", () => {
        const refetch = vi.fn();
        hooks.card.mockReturnValue({ data: undefined, isLoading: false, isError: true, isFetching: false, error: new Error("x"), refetch });
        renderScreen();
        const alert = screen.getByRole("alert");
        fireEvent.click(within(alert).getByRole("button", { name: "Coba Lagi" }));
        expect(refetch).toHaveBeenCalledOnce();
    });
});

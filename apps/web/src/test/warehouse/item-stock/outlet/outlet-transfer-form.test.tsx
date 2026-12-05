/** @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { Provider, createStore } from "jotai";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiClientError } from "@/lib/api";
import { OutletTransferForm } from "@/features/warehouse/item-stock/outlet/components/outlet-transfer-form";
import { PERMISSIONS } from "@/shared/permissions";
import { notificationAtom } from "@/shared/store";
import { ITEM_ID, outlet } from "./outlet-fixtures";
import { returnFixture } from "./outlet-transfer-fixtures";

const api = vi.hoisted(() => ({
    granted: new Set<string>(),
    create: vi.fn(),
    edit: vi.fn(),
    warehouses: [{ slug: "gfg-sby", name: "Pusat SBY", type: ["FINISH_GOODS"] }] as unknown[],
    items: [{ item_id: "00000000-0000-4000-8000-000000000001", sku: "GOR-30", name: "Gor 30", qty: 4, reserved_qty: 3, available_qty: 1 }] as unknown[],
    itemQueries: [] as unknown[],
    warehouseQueries: [] as unknown[],
}));
const navigate = vi.hoisted(() => vi.fn());

const outcome = (submit: unknown) => ({ submit, status: "idle", isSaving: false, resending: false, canResend: true, resend: vi.fn(), checkData: vi.fn(), acknowledge: vi.fn(), firstSendFailure: null, postReplayRejection: null, error: null, attempt: null });

vi.mock("@tanstack/react-router", async (importOriginal) => ({
    ...(await importOriginal<object>()),
    useNavigate: () => navigate,
    useBlocker: () => ({ status: "idle", proceed: () => undefined, reset: () => undefined }),
    Link: (await import("../card/link-mock")).MockLink,
}));
vi.mock("@/components/providers/page-title", () => ({ usePageTitle: () => undefined }));
vi.mock("@/features/auth/use.permissions", () => ({
    usePermissions: () => ({ has: (key: string) => api.granted.has(key), hasAny: () => true, hasAll: () => true, isSuperAdmin: false }),
}));
vi.mock("@/features/warehouse/item-stock/outlet/use.outlet", async (importOriginal) => ({
    ...(await importOriginal<object>()),
    useOutletItemStockOptions: () => ({ data: [outlet], isLoading: false, isError: false }),
}));
vi.mock("@/features/warehouse/transfer/use.transfer", async (importOriginal) => ({
    ...(await importOriginal<object>()),
    useFormTransferCreate: () => outcome(async (body: unknown) => ({ sent: true, response: await api.create(body) })),
    useFormTransferEdit: () => outcome(async (body: unknown) => ({ sent: true, response: await api.edit(body) })),
    useTransferOutletWarehouses: (query?: unknown) => { if (query) api.warehouseQueries.push(query); return { data: query ? api.warehouses : undefined, isPending: false, isError: false, refetch: vi.fn() }; },
    useTransferOutletItemOptions: (query?: unknown) => { if (query) api.itemQueries.push(query); return { data: query ? api.items : undefined, isPending: false, isError: false, refetch: vi.fn() }; },
}));

beforeEach(() => {
    api.granted = new Set([PERMISSIONS.outlet.itemStockRead, PERMISSIONS.outlet.itemStockTransfer]);
    api.warehouses = [{ slug: "gfg-sby", name: "Pusat SBY", type: ["FINISH_GOODS"] }];
    api.items = [{ item_id: ITEM_ID, sku: "GOR-30", name: "Gor 30", qty: 4, reserved_qty: 3, available_qty: 1 }];
    api.itemQueries = [];
    api.warehouseQueries = [];
    api.create.mockResolvedValue({ slug: "trf-0007", version: 1 });
    vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
    Element.prototype.scrollIntoView = () => undefined;
});
afterEach(() => { cleanup(); vi.clearAllMocks(); });

const store = createStore();
const renderForm = (transfer?: ReturnType<typeof returnFixture>) => render(<Provider store={store}><OutletTransferForm transfer={transfer} /></Provider>);

async function choose(name: string, option: RegExp | string) {
    fireEvent.click(screen.getByRole("combobox", { name }));
    fireEvent.click(await screen.findByRole("option", { name: option }));
}
async function openLine() {
    renderForm();
    await choose("Outlet", /Outlet Tunjungan Plaza/);
    await choose("Gudang tujuan", /Pusat SBY/);
    fireEvent.click(screen.getByRole("button", { name: "Tambah Barang" }));
    await choose("Barang", /Gor 30/);
}
const quantity = (value: string) => fireEvent.change(screen.getByLabelText("Jumlah"), { target: { value } });

describe("OutletTransferForm, a Retur from an outlet (BR78)", () => {
    it("shows Sisa of Penyimpanan Return under the quantity and refuses a quantity above it (AC149)", async () => {
        await openLine();
        expect(screen.getByText("Sisa: 1")).toBeTruthy();
        quantity("2");
        fireEvent.click(screen.getByRole("button", { name: "Simpan" }));
        expect(await screen.findByText("Melebihi sisa Return (Sisa: 1)")).toBeTruthy();
        expect(api.create).not.toHaveBeenCalled();
    });

    it("sends only RETURN lines of FG items and shows no condition select (AC151)", async () => {
        await openLine();
        expect(screen.queryByRole("combobox", { name: "Kondisi" })).toBeNull();
        expect(screen.getByText("Return")).toBeTruthy();
        quantity("1");
        fireEvent.click(screen.getByRole("button", { name: "Simpan" }));
        await waitFor(() => expect(api.create).toHaveBeenCalledWith({
            entity_type: "FG",
            source_outlet_slug: "otl-tp",
            destination_warehouse_slug: "gfg-sby",
            items: [{ item_id: ITEM_ID, qty: 1, stock_condition: "RETURN" }],
        }));
        expect(api.itemQueries.at(-1)).toMatchObject({ source_outlet_slug: "otl-tp" });
        await waitFor(() => expect(navigate).toHaveBeenCalledWith({ to: "/outlet/item-stock/transfer/$slug", params: { slug: "trf-0007" }, ignoreBlocker: true }));
        expect(store.get(notificationAtom).message).toBe("Draft retur disimpan");
    });

    it("lists only the Gudang that supply the outlet in Gudang tujuan (AC152)", async () => {
        renderForm();
        await choose("Outlet", /Outlet Tunjungan Plaza/);
        expect(api.warehouseQueries.at(-1)).toEqual({ outlet_slug: "otl-tp" });
        fireEvent.click(screen.getByRole("combobox", { name: "Gudang tujuan" }));
        expect((await screen.findAllByRole("option")).map((option) => option.textContent)).toEqual(["Pusat SBY"]);
    });

    it("says that the outlet has no supplying Gudang (AC152)", async () => {
        api.warehouses = [];
        renderForm();
        await choose("Outlet", /Outlet Tunjungan Plaza/);
        expect(screen.getByText("Outlet ini belum memiliki gudang pemasok.")).toBeTruthy();
    });

    it("maps a refused Gudang to the field Gudang tujuan (AC152)", async () => {
        api.create.mockRejectedValueOnce(new ApiClientError(422, "Rute tidak valid", { code: "STOCK_TRANSFER_ROUTE_INVALID" }));
        await openLine();
        quantity("1");
        fireEvent.click(screen.getByRole("button", { name: "Simpan" }));
        expect(await screen.findByText("Gudang ini tidak memasok outlet terpilih")).toBeTruthy();
    });

    it("maps the server refusal above Sisa to the quantity with the Sisa from the details (AC149)", async () => {
        api.create.mockRejectedValueOnce(new ApiClientError(409, "Stok tidak cukup", { code: "STOCK_INSUFFICIENT", details: [{ path: ["items", 0, "qty"], available_qty: 1 }] }));
        await openLine();
        quantity("1");
        fireEvent.click(screen.getByRole("button", { name: "Simpan" }));
        expect(await screen.findByText("Melebihi sisa Return (Sisa: 1)")).toBeTruthy();
    });

    it("shows a form error for a line condition the server refuses (AC151)", async () => {
        api.create.mockRejectedValueOnce(new ApiClientError(422, "Kondisi", { code: "STOCK_CONDITION_INVALID" }));
        await openLine();
        quantity("1");
        fireEvent.click(screen.getByRole("button", { name: "Simpan" }));
        expect(await screen.findByText("Kondisi ini tidak bisa ditransfer ke atau dari outlet")).toBeTruthy();
    });

    it("shows the empty state when the outlet holds no Return stock", async () => {
        api.items = [];
        renderForm();
        await choose("Outlet", /Outlet Tunjungan Plaza/);
        await choose("Gudang tujuan", /Pusat SBY/);
        expect(screen.getByText("Tidak ada stok Penyimpanan Return di outlet ini.")).toBeTruthy();
    });

    it("edits a draft: Sisa takes back the Dipesan of the saved line and the save sends the version", async () => {
        api.edit.mockResolvedValue({ slug: "trf-0007", version: 4 });
        renderForm(returnFixture());
        expect(screen.getByText("Sisa: 4")).toBeTruthy();
        fireEvent.click(screen.getByRole("button", { name: "Simpan" }));
        await waitFor(() => expect(api.edit).toHaveBeenCalledWith({
            entity_type: "FG",
            source_outlet_slug: "otl-tp",
            destination_warehouse_slug: "gfg-sby",
            items: [{ item_id: ITEM_ID, qty: 3, stock_condition: "RETURN" }],
            expected_version: 3,
        }));
    });

    it("hides Simpan without the transfer key", async () => {
        api.granted = new Set([PERMISSIONS.outlet.itemStockRead]);
        renderForm();
        expect(screen.queryByRole("button", { name: "Simpan" })).toBeNull();
    });
});

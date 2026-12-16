/** @vitest-environment jsdom */
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { createStore, Provider } from "jotai";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiClientError } from "@/lib/api";
import { ResponseItemStockRmDisposalDocumentSchema } from "@erp/shared/warehouse/stock/disposal/disposal.schema";
import { PERMISSIONS } from "@/shared/permissions";
import { DisposalNewScreen } from "@/features/warehouse/stock/disposal/components/disposal-new-screen";
import { DisposalDetailScreen } from "@/features/warehouse/stock/disposal/components/disposal-detail-screen";
import { DisposalListScreen } from "@/features/warehouse/stock/disposal/components/disposal-list-screen";
import { disposalDocument } from "./disposal-fixtures";

const hooks = vi.hoisted(() => ({
    actionFg: vi.fn(), actionRm: vi.fn(), options: vi.fn(), navigate: vi.fn(), locations: vi.fn(), detail: vi.fn(), approve: vi.fn(), cancel: vi.fn(), upload: vi.fn(), list: vi.fn(), has: vi.fn(),
}));
vi.mock("@/features/warehouse/stock/disposal/use.disposal", () => ({
    useActionDisposalFG: hooks.actionFg, useActionDisposalRM: hooks.actionRm, useDisposalItemOptions: hooks.options,
    useDisposalDetail: hooks.detail, useActionApproveDisposal: hooks.approve, useActionCancelDisposal: hooks.cancel,
    useActionUploadDisposalAttachment: hooks.upload, downloadDisposalAttachment: vi.fn(), useDisposalList: hooks.list,
}));
vi.mock("@/features/warehouse/stock/disposal/use.disposal-search", () => ({ useDisposalSearch: () => ({ search: { page: 1, take: 25 }, patch: vi.fn(), input: { value: "", setValue: vi.fn() } }) }));
vi.mock("@/features/warehouse/stock/stock/use.stock", () => ({ useItemStockLocations: hooks.locations }));
vi.mock("@/features/auth/use.permissions", () => ({ usePermissions: () => ({ has: hooks.has }) }));
vi.mock("@tanstack/react-router", async (original) => ({ ...(await original<object>()), Link: (await import("../card/link-mock")).MockLink, useNavigate: () => hooks.navigate, useBlocker: () => ({ status: "idle", proceed: vi.fn(), reset: vi.fn() }) }));

const idle = { status: "idle" as const, isSaving: false, resending: false, attempt: null, canResend: false, submit: vi.fn(), resend: vi.fn(), acknowledge: vi.fn(), firstSendFailure: null, postReplayRejection: null, error: null, discard: vi.fn() };
const wrap = (node: React.ReactNode) => render(<Provider store={createStore()}>{node}</Provider>);
const answer = (data: unknown) => ({ data: { locations: data }, isLoading: false, isError: false });
const STANDARD = [{ slug: "gfg-sby", name: "Gudang FG Surabaya" }];
const QC = { slug: "gqc", name: "Gudang QC" };
const rmOption = { item_id: "rm-1", sku: "KA-0.6MM", name: "KABEL 0.6MM", reject_qty: 2.5, reject_reserved_qty: 0, reject_available_qty: 2.5 };
const rmLine = { item: { id: "rm-1", sku: "KA-0.6MM", name: "KABEL 0.6MM" }, qty: 2.5, reserved_qty: 2.5, reject_qty: 4.5, reject_reserved_qty: 2.5 };
const mutation = () => ({ mutateAsync: vi.fn().mockResolvedValue({}), isPending: false });

beforeEach(() => {
    vi.setSystemTime(new Date("2026-12-15T05:00:00Z"));
    vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
    Element.prototype.scrollIntoView = () => undefined;
    hooks.actionFg.mockReturnValue({ ...idle });
    hooks.actionRm.mockReturnValue({ ...idle });
    hooks.options.mockReturnValue({ data: [rmOption], isLoading: false, isError: false });
    // purpose=disposal adds Gudang QC to the STANDARD list (N3); the plain list stays STANDARD only.
    hooks.locations.mockImplementation((_type: string, purpose?: string) => answer(purpose ? [...STANDARD, QC] : STANDARD));
    hooks.approve.mockReturnValue(mutation());
    hooks.cancel.mockReturnValue(mutation());
    hooks.upload.mockReturnValue({ ...idle });
    hooks.list.mockReturnValue({ data: { items: [], total: 0 }, isLoading: false, isError: false, isFetching: false, refetch: vi.fn() });
});
afterEach(() => { vi.useRealTimers(); vi.clearAllMocks(); });

async function pick(name: RegExp | string, label: string) {
    fireEvent.click(screen.getByRole("combobox", { name }));
    fireEvent.click(await screen.findByRole("option", { name: label }));
}

describe("RM DisposalNewScreen (AC61)", () => {
    it("offers Gudang QC only, reads the RM hooks, and asks the locations with purpose=disposal", async () => {
        wrap(<DisposalNewScreen type="rm" />);
        expect(hooks.actionRm).toHaveBeenCalled();
        expect(hooks.actionFg).not.toHaveBeenCalled();
        expect(hooks.locations).toHaveBeenCalledWith("rm", "disposal");
        fireEvent.click(screen.getByRole("combobox", { name: /^Gudang/ }));
        expect((await screen.findAllByRole("option")).map((node) => node.textContent?.trim())).toEqual(["Gudang QC"]);
    });

    it("a type change from fg to rm remounts the screen and shows the RM form (Gudang QC) without an error", async () => {
        const view = wrap(<DisposalNewScreen type="fg" />);
        expect(hooks.actionFg).toHaveBeenCalled();
        view.rerender(<Provider store={createStore()}><DisposalNewScreen type="rm" /></Provider>);
        expect(hooks.actionRm).toHaveBeenCalled();
        fireEvent.click(screen.getByRole("combobox", { name: /^Gudang/ }));
        expect((await screen.findAllByRole("option")).map((node) => node.textContent?.trim())).toEqual(["Gudang QC"]);
    });

    it("lists RM items of the chosen Gudang QC, shows Sisa with decimals, and takes 2 decimals", async () => {
        wrap(<DisposalNewScreen type="rm" />);
        await pick(/^Gudang/, "Gudang QC");
        expect(hooks.options).toHaveBeenLastCalledWith("gqc", "", "rm");
        fireEvent.click(screen.getByRole("button", { name: "Tambah barang" }));
        fireEvent.click(await screen.findByRole("option", { name: /KA-0.6MM/ }));
        expect(screen.getByText("Sisa: 2,5")).toBeTruthy();
        fireEvent.change(screen.getByLabelText(/^Alasan/), { target: { value: "Rusak" } });
        const qty = screen.getByLabelText("Jumlah KA-0.6MM");
        expect(qty.getAttribute("inputmode")).toBe("decimal");
        fireEvent.change(qty, { target: { value: "2,555" } });
        fireEvent.click(screen.getByRole("button", { name: "Simpan" }));
        await waitFor(() => expect(idle.submit).not.toHaveBeenCalled());
        fireEvent.change(qty, { target: { value: "2,5" } });
        fireEvent.click(screen.getByRole("button", { name: "Simpan" }));
        await waitFor(() => expect(idle.submit).toHaveBeenCalledWith({ location_slug: "gqc", occurred_on: "2026-12-15", reason: "Rusak", lines: [{ item_id: "rm-1", qty: 2.5 }] }));
    });

    it("maps a 422 on a line quantity to the line field", async () => {
        const failure = { key: "k1", error: new ApiClientError(422, "Validasi gagal", { details: [{ path: ["lines", 0, "qty"], message: "Jumlah maksimal 2 desimal" }] }) };
        hooks.actionRm.mockReturnValue({ ...idle, firstSendFailure: failure });
        wrap(<DisposalNewScreen type="rm" />);
        await pick(/^Gudang/, "Gudang QC");
        fireEvent.click(screen.getByRole("button", { name: "Tambah barang" }));
        fireEvent.click(await screen.findByRole("option", { name: /KA-0.6MM/ }));
        // the rejection arrives after the line exists on a later render
        hooks.actionRm.mockReturnValue({ ...idle, firstSendFailure: { ...failure, key: "k2" } });
        fireEvent.change(screen.getByLabelText("Jumlah KA-0.6MM"), { target: { value: "1" } });
        await waitFor(() => expect(screen.getByText("Jumlah maksimal 2 desimal")).toBeTruthy());
    });
});

describe("FG DisposalNewScreen at Gudang QC (BR47)", () => {
    it("offers the STANDARD Warehouses and Gudang QC, and keeps whole numbers", async () => {
        hooks.options.mockReturnValue({ data: [{ item_id: "item-1", sku: "GOR-30", name: "GORGEOUS", reject_qty: 5, reject_reserved_qty: 0, reject_available_qty: 5 }], isLoading: false, isError: false });
        wrap(<DisposalNewScreen />);
        expect(hooks.actionFg).toHaveBeenCalled();
        expect(hooks.locations).toHaveBeenCalledWith("fg", "disposal");
        fireEvent.click(screen.getByRole("combobox", { name: /^Gudang/ }));
        expect((await screen.findAllByRole("option")).map((node) => node.textContent?.trim())).toEqual(["Gudang FG Surabaya", "Gudang QC"]);
        fireEvent.click(screen.getByRole("option", { name: "Gudang QC" }));
        fireEvent.click(screen.getByRole("button", { name: "Tambah barang" }));
        fireEvent.click(await screen.findByRole("option", { name: /GOR-30/ }));
        expect(screen.getByLabelText("Jumlah GOR-30").getAttribute("inputmode")).toBe("numeric");
        fireEvent.change(screen.getByLabelText("Jumlah GOR-30"), { target: { value: "2,5" } });
        fireEvent.click(screen.getByRole("button", { name: "Simpan" }));
        expect(await screen.findByText("Jumlah harus bilangan bulat")).toBeTruthy();
    });
});

describe("RM DisposalDetailScreen (AC61)", () => {
    const { itemStockRmDispose, itemStockRmApproveDispose, itemStockFgApproveDispose } = PERMISSIONS.warehouse;
    const rmDocument = (overrides: Record<string, unknown>) => ResponseItemStockRmDisposalDocumentSchema.parse({ ...disposalDocument(), location: QC, total_qty: 2.5, lines: [rmLine], ...overrides });
    const show = (overrides: Record<string, unknown> = {}) => hooks.detail.mockReturnValue({ isLoading: false, data: { document: rmDocument(overrides) }, refetch: vi.fn() });
    const allow = (...keys: string[]) => hooks.has.mockImplementation((key: string) => keys.includes(key));

    it("reads the RM hooks and shows quantities with decimals", () => {
        show({ attachments: [{ slug: "a1", title: "Foto", original_name: "b.pdf", mime_type: "application/pdf", size_bytes: 1 }] });
        allow(itemStockRmApproveDispose);
        wrap(<DisposalDetailScreen slug="dsp-1" type="rm" />);
        expect(hooks.detail).toHaveBeenCalledWith("dsp-1", "rm");
        expect(hooks.approve).toHaveBeenCalledWith("dsp-1", "rm");
        const row = screen.getAllByRole("row")[1] as HTMLElement;
        expect(within(row).getAllByRole("cell").map((cell) => cell.textContent?.trim())).toEqual(["KA-0.6MM", "KABEL 0.6MM", "2,5", "4,5", "2,5"]);
        expect(screen.getByRole("link", { name: "Kembali ke Pemusnahan" })).toBeTruthy();
    });

    it("shows Setujui only with the RM approve key, not with the FG key", () => {
        show();
        allow(itemStockFgApproveDispose, itemStockRmDispose);
        const { unmount } = wrap(<DisposalDetailScreen slug="dsp-1" type="rm" />);
        expect(screen.queryByRole("button", { name: "Setujui" })).toBeNull();
        expect(screen.getByRole("button", { name: "Batalkan" })).toBeTruthy();
        unmount();
        allow(itemStockRmApproveDispose);
        wrap(<DisposalDetailScreen slug="dsp-1" type="rm" />);
        expect(screen.getByRole("button", { name: "Setujui" })).toBeTruthy();
    });

    it("needs one proof: the approve dialog refuses without an attachment", () => {
        show({ attachments: [] });
        allow(itemStockRmApproveDispose);
        wrap(<DisposalDetailScreen slug="dsp-1" type="rm" />);
        fireEvent.click(screen.getByRole("button", { name: "Setujui" }));
        expect(screen.getAllByText("Unggah minimal satu lampiran bukti sebelum menyetujui").length).toBeGreaterThan(0);
        expect(screen.getAllByRole("button", { name: "Setujui" }).at(-1)?.hasAttribute("disabled")).toBe(true);
    });
});

describe("RM DisposalListScreen", () => {
    it("reads the RM list, links back to the RM stock, and shows Buat Pemusnahan with the RM dispose key", () => {
        hooks.has.mockImplementation((key: string) => key === PERMISSIONS.warehouse.itemStockRmDispose);
        wrap(<DisposalListScreen type="rm" />);
        expect(hooks.list).toHaveBeenCalledWith({ page: 1, take: 25 }, "rm");
        expect(screen.getByRole("link", { name: "Kembali ke Stok Raw Material" })).toBeTruthy();
        expect(screen.getByRole("link", { name: "Buat Pemusnahan" }).getAttribute("href")).toContain("/warehouse/stock/rm/disposal/new");
    });
});

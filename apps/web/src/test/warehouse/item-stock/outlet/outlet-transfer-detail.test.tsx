/** @vitest-environment jsdom */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { Provider, createStore } from "jotai";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiClientError } from "@/lib/api";
import { OutletTransferDetail } from "@/features/warehouse/item-stock/outlet/components/outlet-transfer-detail";
import { PERMISSIONS } from "@/shared/permissions";
import { ITEM_ID } from "./outlet-fixtures";
import { returnFixture, returnedDifferenceFixture, shipmentFixture } from "./outlet-transfer-fixtures";

const api = vi.hoisted(() => ({
    granted: new Set<string>(),
    transfer: undefined as unknown,
    send: vi.fn(),
    cancel: vi.fn(),
    receipt: vi.fn(),
    confirm: vi.fn(),
    refetch: vi.fn(),
    // The slot that the page hands to the receipt hook on each render (FS12, the page owns the attempt).
    receiptSlots: [] as unknown[],
    // The `open` argument of each render of the Konfirmasi retur hook (FS10, one key per dialog open).
    confirmOpen: [] as unknown[],
}));

vi.mock("@tanstack/react-router", async (importOriginal) => ({
    ...(await importOriginal<object>()),
    useNavigate: () => vi.fn(),
    Link: (await import("../card/link-mock")).MockLink,
}));
vi.mock("@/components/providers/page-title", () => ({ usePageTitle: () => undefined }));
vi.mock("@/features/auth/use.permissions", () => ({
    usePermissions: () => ({ has: (key: string) => api.granted.has(key), hasAny: () => true, hasAll: () => true, isSuperAdmin: false, perms: [...api.granted] }),
}));
vi.mock("@/features/warehouse/transfer/use.transfer", async (importOriginal) => ({
    ...(await importOriginal<object>()),
    useTransferDetail: () => ({ data: api.transfer, isPending: false, isError: false, refetch: api.refetch }),
    useActionTransferSend: () => ({ mutateAsync: api.send, isPending: false }),
    useActionTransferCancel: () => ({ mutateAsync: api.cancel, isPending: false }),
    useActionTransferOutletReceipt: (_slug: string, slot?: unknown) => {
        api.receiptSlots.push(slot);
        return { status: "idle", isSaving: false, canResend: false, resending: false, attempt: null, firstSendFailure: null, postReplayRejection: null, acknowledge: vi.fn(), submit: api.receipt, resend: vi.fn(), checkData: vi.fn() };
    },
    useActionTransferConfirmReturn: (_slug: string, _id: string, open?: boolean) => { api.confirmOpen.push(open); return { mutateAsync: api.confirm, isPending: false }; },
}));

const renderPage = () => render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <Provider store={createStore()}><OutletTransferDetail slug="trf-0007" /></Provider>
    </QueryClientProvider>,
);
const grant = (...keys: string[]) => { api.granted = new Set([PERMISSIONS.outlet.itemStockRead, ...keys]); };
const button = (name: string) => screen.queryByRole("button", { name });

beforeEach(() => {
    grant(PERMISSIONS.outlet.itemStockTransfer);
    api.transfer = returnFixture();
    api.send.mockResolvedValue(undefined);
    api.cancel.mockResolvedValue(undefined);
    api.receipt.mockResolvedValue({ sent: true });
    api.confirm.mockResolvedValue(undefined);
    vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
    Element.prototype.scrollIntoView = () => undefined;
});
afterEach(() => { cleanup(); vi.clearAllMocks(); api.receiptSlots = []; api.confirmOpen = []; });

describe("OutletTransferDetail, the page owns the receipt attempt (FS12) and the dialog state reaches the key hook (FS10)", () => {
    it("hands one slot of the page to the receipt hook, before and after the dialog opens", () => {
        api.transfer = shipmentFixture();
        renderPage();
        fireEvent.click(button("Terima")!);
        const slots = api.receiptSlots.filter((slot) => slot !== undefined);
        expect(slots.length).toBeGreaterThan(0);
        expect(typeof (slots[0] as { get?: unknown }).get).toBe("function");
        expect(new Set(slots).size).toBe(1);
    });

    it("passes the row dialog state to the Konfirmasi retur hook: false closed, true open", () => {
        api.transfer = returnedDifferenceFixture();
        renderPage();
        // The Gudang sections of the same page call the hook with no `open` (S7c1, accepted there): only the row of the outlet page is read.
        const rowOpen = () => api.confirmOpen.filter((value) => value !== undefined).at(-1);
        expect(rowOpen()).toBe(false);
        fireEvent.click(button("Konfirmasi retur")!);
        expect(rowOpen()).toBe(true);
    });
});

describe("OutletTransferDetail, a Retur draft (BR78)", () => {
    it("shows the header and the actions Ubah, Kurangi reservasi, Batalkan, and Kirim, with Kirim as the one primary", () => {
        renderPage();
        expect(screen.getByRole("heading", { level: 1, name: "TRF-2612-0007" })).toBeTruthy();
        expect(screen.getByText("Outlet Tunjungan Plaza → Pusat SBY", { exact: false })).toBeTruthy();
        expect(screen.getByRole("link", { name: /Kembali ke Stok Item Outlet/ }).getAttribute("href")).toContain("tab=transfer");
        expect(screen.getByRole("link", { name: "Ubah" }).getAttribute("href")).toBe("/outlet/item-stock/transfer/trf-0007/edit");
        for (const name of ["Kurangi reservasi", "Batalkan", "Kirim"]) expect(button(name)).toBeTruthy();
        expect(button("Terima")).toBeNull();
        expect(button("Kirim")?.className).toContain("bg-primary");
        expect(button("Batalkan")?.className).not.toContain("bg-primary");
    });

    it("sends with no prepare step and no approval, with the document version", async () => {
        renderPage();
        expect(button("Siapkan")).toBeNull();
        expect(button("Ajukan Persetujuan")).toBeNull();
        fireEvent.click(button("Kirim")!);
        fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Kirim" }));
        await waitFor(() => expect(api.send).toHaveBeenCalledWith({ expected_version: 3 }));
    });

    it("cancels with a reason", async () => {
        renderPage();
        fireEvent.click(button("Batalkan")!);
        fireEvent.change(await screen.findByLabelText(/Alasan/), { target: { value: "Salah pilih" } });
        fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Batalkan Transfer Stok" }));
        await waitFor(() => expect(api.cancel).toHaveBeenCalledWith({ reason: "Salah pilih", expected_version: 3 }));
    });

    it("hides every action without the transfer key", () => {
        grant();
        renderPage();
        for (const name of ["Kurangi reservasi", "Batalkan", "Kirim"]) expect(button(name)).toBeNull();
        expect(screen.queryByRole("link", { name: "Ubah" })).toBeNull();
    });
});

describe("OutletTransferDetail, a Kiriman in transit (BR77, AC147)", () => {
    beforeEach(() => { api.transfer = shipmentFixture(); });

    it("receives in one step with the received quantity per line and no approval", async () => {
        renderPage();
        expect(button("Kirim")).toBeNull();
        expect(screen.queryByRole("link", { name: "Ubah" })).toBeNull();
        fireEvent.click(button("Terima")!);
        const dialog = screen.getByRole("dialog");
        const input = within(dialog).getByLabelText("Jumlah diterima Gor 30") as HTMLInputElement;
        expect(input.value).toBe("10");
        fireEvent.change(input, { target: { value: "9" } });
        fireEvent.click(within(dialog).getByRole("button", { name: "Terima" }));
        await waitFor(() => expect(api.receipt).toHaveBeenCalledWith({ expected_version: 3, lines: [{ item_id: ITEM_ID, received_qty: 9 }] }));
        expect(screen.queryByText("Setujui")).toBeNull();
    });

    it("refuses a received quantity above what is still open", async () => {
        renderPage();
        fireEvent.click(button("Terima")!);
        const dialog = screen.getByRole("dialog");
        fireEvent.change(within(dialog).getByLabelText("Jumlah diterima Gor 30"), { target: { value: "11" } });
        fireEvent.click(within(dialog).getByRole("button", { name: "Terima" }));
        expect(await within(dialog).findByText("Jumlah tidak boleh melebihi 10")).toBeTruthy();
        expect(api.receipt).not.toHaveBeenCalled();
    });

    it("shows a server refusal in the dialog and keeps it open", async () => {
        api.receipt.mockRejectedValueOnce(new ApiClientError(409, "Dokumen berubah. Muat ulang.", { code: "STALE_VERSION" }));
        renderPage();
        fireEvent.click(button("Terima")!);
        fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Terima" }));
        expect(await screen.findByText("Dokumen berubah. Muat ulang.")).toBeTruthy();
        expect(screen.getByRole("dialog")).toBeTruthy();
    });

    it("hides Terima without the transfer key and once nothing is left to receive", () => {
        grant();
        renderPage();
        expect(button("Terima")).toBeNull();
        cleanup();
        grant(PERMISSIONS.outlet.itemStockTransfer);
        api.transfer = shipmentFixture({ status: "COMPLETED", items: [{ ...shipmentFixture().items![0], received_qty: 10, free_qty: 0 }] });
        renderPage();
        expect(button("Terima")).toBeNull();
    });

    it("leaves the differences and approvals to the Gudang page", () => {
        renderPage();
        for (const name of ["Selesaikan Selisih", "Konfirmasi Kembali", "Konfirmasi retur", "Setujui", "Tolak"]) expect(button(name)).toBeNull();
    });
});

describe("OutletTransferDetail, Konfirmasi retur (AC150)", () => {
    beforeEach(() => { api.transfer = returnedDifferenceFixture(); });

    it("shows Konfirmasi retur on a difference that the Gudang returns to the outlet and confirms with the version", async () => {
        renderPage();
        fireEvent.click(button("Konfirmasi retur")!);
        fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Konfirmasi retur" }));
        await waitFor(() => expect(api.confirm).toHaveBeenCalledWith({ expected_version: 3 }));
    });

    it("hides Konfirmasi retur for a loss, a closed difference, a Kiriman, and a user without the key", () => {
        api.transfer = returnedDifferenceFixture("LOSS");
        renderPage();
        expect(button("Konfirmasi retur")).toBeNull();
        cleanup();
        api.transfer = returnedDifferenceFixture("RETURN", "DONE");
        renderPage();
        expect(button("Konfirmasi retur")).toBeNull();
        cleanup();
        api.transfer = shipmentFixture({ resolutions: returnedDifferenceFixture().resolutions });
        renderPage();
        expect(button("Konfirmasi retur")).toBeNull();
        cleanup();
        api.transfer = returnedDifferenceFixture();
        grant();
        renderPage();
        expect(button("Konfirmasi retur")).toBeNull();
        expect(screen.getByText(/Kurang satu/)).toBeTruthy();
    });
});

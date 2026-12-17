/** @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { Provider, createStore } from "jotai";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ResponseItemStockOutletConditionDocumentSchema } from "@erp/shared/warehouse/stock/outlet/outlet.schema";
import { ApiClientError } from "@/lib/api";
import { OutletConditionDetailScreen } from "@/features/warehouse/stock/outlet/components/outlet-condition-detail-screen";
import { PERMISSIONS } from "@/shared/permissions";
import { notificationAtom } from "@/shared/store";
import { conditionDocument } from "./outlet-fixtures";

const mocks = vi.hoisted(() => ({ detail: vi.fn(), reverse: vi.fn(), granted: new Set<string>() }));
vi.mock("@/features/warehouse/stock/outlet/use.outlet", async (importOriginal) => ({
    ...(await importOriginal<object>()),
    useOutletConditionDetail: mocks.detail,
    useActionReverseOutletCondition: mocks.reverse,
}));
vi.mock("@/features/auth/use.permissions", () => ({ usePermissions: () => ({ has: (key: string) => mocks.granted.has(key) }) }));
vi.mock("@tanstack/react-router", async (original) => ({ ...(await original<object>()), Link: (await import("../card/link-mock")).MockLink }));

const parse = (change: object = {}) => ResponseItemStockOutletConditionDocumentSchema.parse({ ...conditionDocument, ...change });
const idle = { status: "idle", isSaving: false, resending: false, canResend: false, submit: vi.fn(), resend: vi.fn(), error: null, attempt: null, firstSendFailure: null, postReplayRejection: null, acknowledge: vi.fn(), discard: vi.fn() };

beforeEach(() => {
    mocks.granted = new Set([PERMISSIONS.outlet.itemStockRead, PERMISSIONS.outlet.itemStockReturn]);
    mocks.detail.mockReturnValue({ data: { document: parse() }, isLoading: false, refetch: vi.fn() });
    mocks.reverse.mockReturnValue(idle);
    vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
});
afterEach(() => { cleanup(); vi.clearAllMocks(); });

describe("OutletConditionDetailScreen", () => {
    it("shows the facts of the document with the outlet, the move, and the balances, and no attachment section", () => {
        render(<OutletConditionDetailScreen slug="irj-1" />);
        expect(screen.getByRole("heading", { level: 1, name: "IRJ-1" })).toBeTruthy();
        expect(screen.getByText("Good → Return")).toBeTruthy();
        expect(screen.getByText("OTL-TP Outlet Tunjungan Plaza")).toBeTruthy();
        expect(screen.getByText("Retur pelanggan", { exact: false })).toBeTruthy();
        expect(screen.getByText("Good 3 ke 2")).toBeTruthy();
        expect(screen.getByText("Return 0 ke 1")).toBeTruthy();
        expect(screen.queryByText(/Lampiran/)).toBeNull();
        expect(screen.getByRole("link", { name: /Kembali ke Stok Item Outlet/ }).getAttribute("href")).toContain("/outlet/stock");
    });

    it("shows Balik Dokumen only for a posted move with the return key", () => {
        const view = render(<OutletConditionDetailScreen slug="irj-1" />);
        expect(screen.getByRole("button", { name: "Balik Dokumen" })).toBeTruthy();
        for (const change of [{ status: "REVERSED" }, { operation: "REVERSAL" }, { reversed_by: { slug: "r", document_number: "IRR-2" } }]) {
            mocks.detail.mockReturnValue({ data: { document: parse(change) }, isLoading: false, refetch: vi.fn() });
            view.rerender(<OutletConditionDetailScreen slug="irj-1" />);
            expect(screen.queryByRole("button", { name: "Balik Dokumen" })).toBeNull();
        }
        mocks.detail.mockReturnValue({ data: { document: parse() }, isLoading: false, refetch: vi.fn() });
        mocks.granted = new Set([PERMISSIONS.outlet.itemStockRead, PERMISSIONS.outlet.itemStockWrite]);
        view.rerender(<OutletConditionDetailScreen slug="irj-1" />);
        expect(screen.queryByRole("button", { name: "Balik Dokumen" })).toBeNull();
    });

    it("reverses with the reason and the document version, then shows the toast (AC155)", async () => {
        const store = createStore();
        const submit = vi.fn().mockResolvedValue({ sent: true });
        mocks.detail.mockReturnValue({ data: { document: parse({ version: 4 }) }, isLoading: false, refetch: vi.fn() });
        mocks.reverse.mockReturnValue({ ...idle, submit });
        render(<Provider store={store}><OutletConditionDetailScreen slug="irj-1" /></Provider>);
        fireEvent.click(screen.getByRole("button", { name: "Balik Dokumen" }));
        fireEvent.change(screen.getByLabelText(/Alasan/), { target: { value: "Salah catat" } });
        fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Balik Dokumen" }));
        await waitFor(() => expect(submit).toHaveBeenCalledWith({ reason: "Salah catat", expected_version: 4 }));
        await waitFor(() => expect(store.get(notificationAtom).message).toBe("Dokumen kondisi dibalik"));
    });

    it("refuses the reversal when Sisa of Return is below the quantity and names the Sisa (AC155)", async () => {
        const error = new ApiClientError(400, "Saldo RETURN 1.", { code: "STOCK_INSUFFICIENT", details: [{ on_hand_qty: 2, reserved_qty: 1, available_qty: 1 }] });
        mocks.reverse.mockReturnValue({ ...idle, status: "failure", firstSendFailure: { key: "k", error } });
        render(<OutletConditionDetailScreen slug="irj-1" />);
        fireEvent.click(screen.getByRole("button", { name: "Balik Dokumen" }));
        expect(await screen.findByText("Tidak dapat dibalik: sisa Return tidak cukup (Sisa: 1)")).toBeTruthy();
        expect(screen.getByRole("dialog")).toBeTruthy();
    });

    it("says that the outlet is not live, not the Gudang text, when the reversal is refused for the location", async () => {
        const error = new ApiClientError(400, "Lokasi tidak valid.", { code: "STOCK_LOCATION_INVALID" });
        mocks.reverse.mockReturnValue({ ...idle, status: "failure", firstSendFailure: { key: "k", error } });
        render(<OutletConditionDetailScreen slug="irj-1" />);
        fireEvent.click(screen.getByRole("button", { name: "Balik Dokumen" }));
        expect(await screen.findByText("Outlet tidak aktif atau sudah dihapus.")).toBeTruthy();
        expect(screen.queryByText(/Gudang pada dokumen ini/)).toBeNull();
    });

    it("shows the integration text when the reversal is refused for a managed outlet (BR16)", async () => {
        const error = new ApiClientError(409, "x", { code: "STOCK_LOCATION_INTEGRATION_MANAGED" });
        mocks.reverse.mockReturnValue({ ...idle, status: "failure", firstSendFailure: { key: "k", error } });
        render(<OutletConditionDetailScreen slug="irj-1" />);
        fireEvent.click(screen.getByRole("button", { name: "Balik Dokumen" }));
        expect(await screen.findByText("Stok outlet ini dikelola client integrasi. Ubah stok lewat dokumen stok client.")).toBeTruthy();
    });

    it("shows a load error with a retry when the document is missing", () => {
        const refetch = vi.fn();
        mocks.detail.mockReturnValue({ data: undefined, isLoading: false, refetch });
        render(<OutletConditionDetailScreen slug="irj-1" />);
        fireEvent.click(screen.getByRole("button", { name: "Coba Lagi" }));
        expect(refetch).toHaveBeenCalledOnce();
    });
});

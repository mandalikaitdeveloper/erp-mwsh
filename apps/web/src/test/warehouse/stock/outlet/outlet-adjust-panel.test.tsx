/** @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ResponseItemStockOutletAdjustSchema, ResponseItemStockOutletListSchema } from "@erp/shared/warehouse/stock/outlet/outlet.schema";
import { ApiClientError } from "@/lib/api";
import { OutletAdjustPanel } from "@/features/warehouse/stock/outlet/components/outlet-adjust-panel";
import { PERMISSIONS } from "@/shared/permissions";
import { ITEM_ID, adjustBody, listBody } from "./outlet-fixtures";

vi.mock("@tanstack/react-router", async (original) => ({ ...(await original<object>()), useBlocker: () => ({ status: "idle" }) }));
const granted = vi.hoisted(() => ({ keys: new Set<string>() }));
vi.mock("@/features/auth/use.permissions", () => ({ usePermissions: () => ({ has: (key: string) => granted.keys.has(key) }) }));

// GOR-30 at OTL-TP with GOOD 9 (AC156, AC157).
const row = ResponseItemStockOutletListSchema.parse({ ...listBody, items: [{ ...listBody.items[0], good_qty: 9, total_qty: 11 }] }).items[0];
const idle = { status: "idle" as const, isSaving: false, resending: false, attempt: null, canResend: false, submit: vi.fn(), resend: vi.fn(), acknowledge: vi.fn(), firstSendFailure: null, postReplayRejection: null, error: null };

beforeEach(() => {
    granted.keys = new Set([PERMISSIONS.outlet.itemStockRead, PERMISSIONS.outlet.itemStockWrite]);
    vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
});
afterEach(() => { cleanup(); vi.clearAllMocks(); });

describe("OutletAdjustPanel", () => {
    it("shows the item and the outlet read-only, and the Saldo under Jumlah", () => {
        render(<OutletAdjustPanel row={row} outcome={idle} onClose={vi.fn()} onSaved={vi.fn()} />);
        expect(screen.getByText("Adjust Stok Outlet")).toBeTruthy();
        expect(screen.getByText("GOR-30 — Gor 30")).toBeTruthy();
        expect(screen.getByText("OTL-TP Outlet Tunjungan Plaza")).toBeTruthy();
        expect(screen.getByText("Saldo: 9")).toBeTruthy();
        expect(screen.queryByRole("combobox")).toBeNull();
        expect(screen.queryByLabelText(/Catatan/)).toBeNull();
    });

    it("sends the signed quantity, the reason, and the outlet of the row (AC156)", async () => {
        const submit = vi.fn().mockResolvedValue({ sent: true, response: ResponseItemStockOutletAdjustSchema.parse(adjustBody) });
        const saved = vi.fn();
        render(<OutletAdjustPanel row={row} outcome={{ ...idle, submit }} onClose={vi.fn()} onSaved={saved} />);
        fireEvent.change(screen.getByLabelText(/Jumlah/), { target: { value: "-4" } });
        fireEvent.change(screen.getByLabelText(/Alasan/), { target: { value: "Penjualan 4 Des" } });
        fireEvent.click(screen.getByRole("button", { name: "Simpan" }));
        await waitFor(() => expect(saved).toHaveBeenCalledOnce());
        expect(submit).toHaveBeenCalledWith({ item_id: ITEM_ID, outlet_slug: "otl-tp", qty: -4, reason: "Penjualan 4 Des" });
    });

    it("refuses a zero quantity and a missing reason without a request", async () => {
        const submit = vi.fn();
        render(<OutletAdjustPanel row={row} outcome={{ ...idle, submit }} onClose={vi.fn()} onSaved={vi.fn()} />);
        fireEvent.change(screen.getByLabelText(/Jumlah/), { target: { value: "0" } });
        fireEvent.click(screen.getByRole("button", { name: "Simpan" }));
        expect(await screen.findByText("Qty tidak boleh 0")).toBeTruthy();
        expect(submit).not.toHaveBeenCalled();
    });

    it("shows the refusal below 0 as a field error on Jumlah with the Saldo (AC157)", async () => {
        const failure = new ApiClientError(400, "Stok kurang", { code: "STOCK_INSUFFICIENT", details: [{ available_qty: 5 }] });
        const attempt = { key: "k", payload: { item_id: ITEM_ID, outlet_slug: "otl-tp", qty: -6, reason: "Penjualan" }, identity: null, target: null, postReplayCodes: [], phase: "failed" as const, replay: false, result: { kind: "failed" as const, error: failure } };
        render(<OutletAdjustPanel row={row} outcome={{ ...idle, attempt, firstSendFailure: { key: "k", error: failure, attempt } }} onClose={vi.fn()} onSaved={vi.fn()} />);
        expect(await screen.findByText("Stok outlet tidak boleh minus (Saldo: 5)")).toBeTruthy();
    });

    it("shows the integration text in the panel Alert when the outlet is set on a client (BR16)", async () => {
        const failure = new ApiClientError(409, "x", { code: "STOCK_LOCATION_INTEGRATION_MANAGED" });
        const attempt = { key: "k", payload: { item_id: ITEM_ID, outlet_slug: "otl-tp", qty: -1, reason: "Penjualan" }, identity: null, target: null, postReplayCodes: [], phase: "failed" as const, replay: false, result: { kind: "failed" as const, error: failure } };
        render(<OutletAdjustPanel row={row} outcome={{ ...idle, attempt, firstSendFailure: { key: "k", error: failure, attempt } }} onClose={vi.fn()} onSaved={vi.fn()} />);
        expect(await screen.findByText("Stok outlet ini dikelola client integrasi. Ubah stok lewat dokumen stok client.")).toBeTruthy();
    });

    it("hides Simpan without the write key", () => {
        granted.keys = new Set([PERMISSIONS.outlet.itemStockRead]);
        render(<OutletAdjustPanel row={row} outcome={idle} onClose={vi.fn()} onSaved={vi.fn()} />);
        expect(screen.queryByRole("button", { name: "Simpan" })).toBeNull();
    });

    it("keeps the form read-only and offers Kirim Ulang after a lost answer", () => {
        const attempt = { key: "k", payload: { item_id: ITEM_ID, outlet_slug: "otl-tp", qty: -4, reason: "Penjualan" }, identity: null, target: null, postReplayCodes: [], phase: "uncertain" as const, replay: false, result: null };
        render(<OutletAdjustPanel row={row} outcome={{ ...idle, status: "uncertain", attempt, canResend: true }} onClose={vi.fn()} onSaved={vi.fn()} />);
        expect(screen.getByText("Status penyimpanan belum pasti")).toBeTruthy();
        expect(screen.getByRole("button", { name: "Kirim Ulang" })).toBeTruthy();
        expect((screen.getByLabelText(/Jumlah/) as HTMLInputElement).value).toBe("-4");
        expect(screen.getByLabelText(/Jumlah/).hasAttribute("disabled")).toBe(true);
    });
});

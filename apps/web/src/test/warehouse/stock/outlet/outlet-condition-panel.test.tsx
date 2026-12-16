/** @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ResponseItemStockOutletConditionSchema, ResponseItemStockOutletListSchema } from "@erp/shared/warehouse/stock/outlet/outlet.schema";
import { ApiClientError } from "@/lib/api";
import { OutletConditionPanel } from "@/features/warehouse/stock/outlet/components/outlet-condition-panel";
import { PERMISSIONS } from "@/shared/permissions";
import { ITEM_ID, conditionBody, listBody } from "./outlet-fixtures";

vi.mock("@tanstack/react-router", async (original) => ({ ...(await original<object>()), useBlocker: () => ({ status: "idle" }) }));
const granted = vi.hoisted(() => ({ keys: new Set<string>() }));
vi.mock("@/features/auth/use.permissions", () => ({ usePermissions: () => ({ has: (key: string) => granted.keys.has(key) }) }));

// GOR-30 at OTL-TP with GOOD 5 and RETURN 0 (AC153).
const row = ResponseItemStockOutletListSchema.parse({ ...listBody, items: [{ ...listBody.items[0], good_qty: 5, return_qty: 0, return_reserved_qty: 0, return_available_qty: 0, total_qty: 5 }] }).items[0];
const idle = { status: "idle" as const, isSaving: false, resending: false, attempt: null, canResend: false, submit: vi.fn(), resend: vi.fn(), acknowledge: vi.fn(), firstSendFailure: null, postReplayRejection: null, error: null };

beforeEach(() => {
    vi.setSystemTime(new Date("2026-12-05T05:00:00Z"));
    granted.keys = new Set([PERMISSIONS.outlet.itemStockRead, PERMISSIONS.outlet.itemStockReturn]);
    vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
    Element.prototype.scrollIntoView = () => undefined;
});
afterEach(() => { cleanup(); vi.useRealTimers(); vi.clearAllMocks(); });

describe("OutletConditionPanel", () => {
    it("shows the fixed move Good → Return, the outlet, and the Saldo Good, in the field order of ui.md", () => {
        render(<OutletConditionPanel row={row} outcome={idle} onClose={vi.fn()} onSaved={vi.fn()} />);
        expect(screen.getByText("Ubah Kondisi Outlet")).toBeTruthy();
        expect(screen.getByText("Good → Return")).toBeTruthy();
        expect(screen.getByText("OTL-TP Outlet Tunjungan Plaza")).toBeTruthy();
        expect(screen.getByText("Saldo Good: 5")).toBeTruthy();
        // The move is text, not a control: no select and no attachment field at an outlet (BR80, ARC 2026-12-05).
        expect(screen.queryByRole("combobox")).toBeNull();
        expect(screen.queryByText(/Lampiran/)).toBeNull();
        const fields = screen.getByRole("dialog").querySelector("form > div");
        expect(Array.from(fields?.children ?? []).map((field) => field.querySelector("label, span")?.textContent?.replace("*", "").trim())).toEqual([
            "Item", "Outlet", "Perpindahan", "Tanggal Kejadian", "Jumlah", "Alasan", "Catatan",
        ]);
    });

    it("moves 2 Good to Return with the reason and sends no condition (AC153)", async () => {
        const response = ResponseItemStockOutletConditionSchema.parse(conditionBody);
        const submit = vi.fn().mockResolvedValue({ sent: true, response });
        const saved = vi.fn();
        render(<OutletConditionPanel row={row} outcome={{ ...idle, submit }} onClose={vi.fn()} onSaved={saved} />);
        fireEvent.change(screen.getByLabelText(/Jumlah/), { target: { value: "2" } });
        fireEvent.change(screen.getByLabelText(/Alasan/), { target: { value: "Kemasan penyok" } });
        fireEvent.click(screen.getByRole("button", { name: "Simpan" }));
        await waitFor(() => expect(saved).toHaveBeenCalledWith(response));
        expect(submit).toHaveBeenCalledWith({ item_id: ITEM_ID, outlet_slug: "otl-tp", occurred_on: "2026-12-05", qty: 2, reason: "Kemasan penyok", notes: undefined });
    });

    it("shows the integration text in the panel Alert when the outlet is set on a client (BR16)", async () => {
        const failure = new ApiClientError(409, "x", { code: "STOCK_LOCATION_INTEGRATION_MANAGED" });
        const attempt = { key: "k", payload: { item_id: ITEM_ID, outlet_slug: "otl-tp", occurred_on: "2026-12-05", qty: 1, reason: "Rusak" }, identity: null, target: null, postReplayCodes: [], phase: "failed" as const, replay: false, result: { kind: "failed" as const, error: failure } };
        render(<OutletConditionPanel row={row} outcome={{ ...idle, attempt, firstSendFailure: { key: "k", error: failure, attempt } }} onClose={vi.fn()} onSaved={vi.fn()} />);
        expect(await screen.findByText("Stok outlet ini dikelola client integrasi. Ubah stok lewat dokumen stok client.")).toBeTruthy();
    });

    it("refuses a decimal or zero quantity without a request", async () => {
        const submit = vi.fn();
        render(<OutletConditionPanel row={row} outcome={{ ...idle, submit }} onClose={vi.fn()} onSaved={vi.fn()} />);
        fireEvent.change(screen.getByLabelText(/Jumlah/), { target: { value: "0" } });
        fireEvent.click(screen.getByRole("button", { name: "Simpan" }));
        expect(await screen.findByText("Jumlah harus lebih dari 0")).toBeTruthy();
        expect(submit).not.toHaveBeenCalled();
    });

    it("shows a quantity above Good as a field error with the Saldo (AC154)", async () => {
        const failure = new ApiClientError(400, "Stok kurang", { code: "STOCK_INSUFFICIENT", details: [{ available_qty: 3 }] });
        const attempt = { key: "k", payload: { item_id: ITEM_ID, outlet_slug: "otl-tp", occurred_on: "2026-12-05", qty: 4, reason: "Penyok" }, identity: null, target: null, postReplayCodes: [], phase: "failed" as const, replay: false, result: { kind: "failed" as const, error: failure } };
        render(<OutletConditionPanel row={row} outcome={{ ...idle, attempt, firstSendFailure: { key: "k", error: failure, attempt } }} onClose={vi.fn()} onSaved={vi.fn()} />);
        expect(await screen.findByText("Stok outlet tidak boleh minus (Saldo: 3)")).toBeTruthy();
    });

    it("hides Simpan without the return key", () => {
        granted.keys = new Set([PERMISSIONS.outlet.itemStockRead]);
        render(<OutletConditionPanel row={row} outcome={idle} onClose={vi.fn()} onSaved={vi.fn()} />);
        expect(screen.queryByRole("button", { name: "Simpan" })).toBeNull();
    });
});

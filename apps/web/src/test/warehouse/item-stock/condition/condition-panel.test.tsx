/** @vitest-environment jsdom */
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ResponseItemStockConditionSchema } from "@erp/shared/warehouse/item-stock/condition/condition.schema";
import type { ResponseItemStockItemDTO } from "@erp/shared/warehouse/item-stock/stock/stock.schema";
import { ApiClientError } from "@/lib/api";
import { ConditionPanel } from "@/features/warehouse/item-stock/condition/components/condition-panel";
import { PERMISSIONS } from "@/shared/permissions";

vi.mock("@tanstack/react-router", async (original) => ({ ...(await original<object>()), useBlocker: () => ({ status: "idle" }) }));
const lookup = vi.hoisted(() => ({ locations: [] as Array<{ slug: string; name: string }>, granted: new Set<string>() }));
vi.mock("@/features/warehouse/item-stock/stock/use.stock", () => ({ useItemStockLocations: () => ({ data: { locations: lookup.locations }, isLoading: false, isError: false }) }));
vi.mock("@/features/auth/use.permissions", () => ({ usePermissions: () => ({ has: (key: string) => lookup.granted.has(key) }) }));

// GOR-30 at Gudang Satu (AC142): Good 7 with 4 reserved (3 available), Reject 4 with 3 reserved, Return 1 with 0 reserved.
const row: ResponseItemStockItemDTO = {
    item_id: "item-1", sku: "GOR-30", name: "GORGEOUS 30ML",
    balances: [{
        location_slug: "wh-1", good_qty: 7, hold_qty: 0, reject_qty: 4, total_qty: 12,
        good_reserved_qty: 4, good_available_qty: 3, return_qty: 1, return_reserved_qty: 0, return_available_qty: 1,
        reject_reserved_qty: 3, reject_available_qty: 1,
    }],
    good_qty: 7, hold_qty: 0, reject_qty: 4, total_qty: 12,
};
const outcome = { status: "idle" as const, isSaving: false, resending: false, attempt: null, canResend: false, submit: vi.fn(), resend: vi.fn(), acknowledge: vi.fn(), firstSendFailure: null, postReplayRejection: null, error: null };

function grant(...keys: string[]) {
    lookup.granted = new Set([PERMISSIONS.warehouse.itemStockFgRead, ...keys]);
}
async function optionNames(): Promise<string[]> {
    fireEvent.click(screen.getByRole("combobox", { name: /Perpindahan/ }));
    return (await screen.findAllByRole("option")).map((option) => option.textContent?.trim() ?? "");
}
async function pickLocation() {
    fireEvent.click(screen.getByRole("combobox", { name: /Lokasi/ }));
    fireEvent.click(await screen.findByText("Gudang Satu"));
}

beforeEach(() => {
    vi.setSystemTime(new Date("2026-12-05T05:00:00Z"));
    lookup.locations = [{ slug: "wh-1", name: "Gudang Satu" }];
    grant(PERMISSIONS.warehouse.itemStockFgReject, PERMISSIONS.warehouse.itemStockFgReturn);
    vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
    Element.prototype.scrollIntoView = () => undefined;
});
afterEach(() => { vi.useRealTimers(); vi.clearAllMocks(); });

describe("ConditionPanel", () => {
    it("shows the title, the item, and Perpindahan right after the item (S7e field order)", () => {
        render(<ConditionPanel row={row} outcome={outcome} onClose={vi.fn()} onSaved={vi.fn()} />);
        expect(screen.getByText("Ubah Kondisi FG")).toBeTruthy();
        expect(screen.getByText("GOR-30 — GORGEOUS 30ML")).toBeTruthy();
        const fields = screen.getByRole("dialog").querySelector("form > div");
        expect(Array.from(fields?.children ?? []).map((field) => field.querySelector("label, span")?.textContent?.replace("*", "").trim())).toEqual([
            "Item", "Perpindahan", "Lokasi", "Tanggal Kejadian", "Jumlah", "Alasan", "Catatan", "Lampiran",
        ]);
    });

    it.each([
        ["both keys", [PERMISSIONS.warehouse.itemStockFgReject, PERMISSIONS.warehouse.itemStockFgReturn], ["Good → Reject", "Good → Return", "Return → Reject"]],
        ["the reject key only", [PERMISSIONS.warehouse.itemStockFgReject], ["Good → Reject"]],
        ["the return key only", [PERMISSIONS.warehouse.itemStockFgReturn], ["Good → Return", "Return → Reject"]],
    ])("lists only the moves of the user's keys: %s", async (_name, keys, expected) => {
        grant(...keys);
        render(<ConditionPanel row={row} outcome={outcome} onClose={vi.fn()} onSaved={vi.fn()} />);
        expect(await optionNames()).toEqual(expected);
    });

    it("selects the first allowed move by default and never offers Return → Good", async () => {
        grant(PERMISSIONS.warehouse.itemStockFgReturn);
        render(<ConditionPanel row={row} outcome={outcome} onClose={vi.fn()} onSaved={vi.fn()} />);
        expect(screen.getByRole("combobox", { name: /Perpindahan/ }).textContent).toContain("Good → Return");
        expect(await optionNames()).not.toContain("Return → Good");
    });

    it("shows Tersedia for a Good source and Sisa for the Return source", async () => {
        render(<ConditionPanel row={row} outcome={outcome} onClose={vi.fn()} onSaved={vi.fn()} />);
        await pickLocation();
        expect(screen.getByText("Tersedia: 3")).toBeTruthy();
        fireEvent.click(screen.getByRole("combobox", { name: /Perpindahan/ }));
        fireEvent.click(await screen.findByRole("option", { name: "Return → Reject" }));
        expect(screen.getByText("Sisa: 1")).toBeTruthy();
        expect(screen.queryByText("Tersedia: 3")).toBeNull();
    });

    it("calls the condition create hook with from_condition and to_condition on Simpan", async () => {
        const response = ResponseItemStockConditionSchema.parse({ document: {
            slug: "doc-1", document_number: "ICD-202612-00001", status: "POSTED", operation: "RECLASSIFY", version: 1,
            item: { id: "item-1", sku: "GOR-30", name: "GORGEOUS 30ML" }, location: { slug: "wh-1", name: "Gudang Satu" },
            occurred_on: "2026-12-05", posted_at: "2026-12-05T05:00:00Z", qty: 1, reason: "Retur", notes: null, created_by: "Operator",
            from_condition: "RETURN", to_condition: "REJECT",
            balances: [{ condition: "RETURN", before: 1, after: 0 }, { condition: "REJECT", before: 4, after: 5 }],
            reversal_of: null, reversed_by: null, attachments: [],
        } });
        const submit = vi.fn().mockResolvedValue({ sent: true, response });
        const saved = vi.fn();
        render(<ConditionPanel row={row} outcome={{ ...outcome, submit }} onClose={vi.fn()} onSaved={saved} />);
        fireEvent.click(screen.getByRole("combobox", { name: /Perpindahan/ }));
        fireEvent.click(await screen.findByRole("option", { name: "Return → Reject" }));
        await pickLocation();
        fireEvent.change(screen.getByLabelText(/Jumlah/), { target: { value: "1" } });
        fireEvent.change(screen.getByLabelText(/Alasan/), { target: { value: "Retur" } });
        fireEvent.click(screen.getByRole("button", { name: "Simpan" }));
        await waitFor(() => expect(saved).toHaveBeenCalledWith(response, null));
        expect(submit).toHaveBeenCalledWith({
            item_id: "item-1", location_slug: "wh-1", occurred_on: "2026-12-05", qty: 1, reason: "Retur", notes: "",
            from_condition: "RETURN", to_condition: "REJECT",
        });
    });

    it("sends Good → Reject for a user with the reject key only", async () => {
        grant(PERMISSIONS.warehouse.itemStockFgReject);
        const submit = vi.fn().mockReturnValue(new Promise(() => undefined));
        render(<ConditionPanel row={row} outcome={{ ...outcome, submit }} onClose={vi.fn()} onSaved={vi.fn()} />);
        await pickLocation();
        fireEvent.change(screen.getByLabelText(/Jumlah/), { target: { value: "2" } });
        fireEvent.change(screen.getByLabelText(/Alasan/), { target: { value: "Rusak" } });
        fireEvent.click(screen.getByRole("button", { name: "Simpan" }));
        await waitFor(() => expect(submit).toHaveBeenCalledOnce());
        expect(submit.mock.calls[0][0]).toMatchObject({ from_condition: "GOOD", to_condition: "REJECT", qty: 2 });
    });

    it("hides Simpan without any move key", () => {
        grant();
        render(<ConditionPanel row={row} outcome={outcome} onClose={vi.fn()} onSaved={vi.fn()} />);
        expect(screen.queryByRole("button", { name: "Simpan" })).toBeNull();
    });

    it("shows the quantity above Sisa as a field error with the new text", async () => {
        const failure = new ApiClientError(400, "Stok kurang", { code: "STOCK_INSUFFICIENT", details: [{ available_qty: 1 }] });
        const attempt = { key: "stock", payload: { item_id: "item-1", location_slug: "wh-1", occurred_on: "2026-12-05", qty: 5, reason: "Retur", from_condition: "RETURN" as const, to_condition: "REJECT" as const }, identity: null, target: null, postReplayCodes: [], phase: "failed" as const, replay: false, result: { kind: "failed" as const, error: failure } };
        render(<ConditionPanel row={row} outcome={{ ...outcome, attempt, firstSendFailure: { key: "stock", error: failure, attempt } }} onClose={vi.fn()} onSaved={vi.fn()} />);
        expect(await screen.findByText("Melebihi sisa Return (Sisa: 1)")).toBeTruthy();
    });
});

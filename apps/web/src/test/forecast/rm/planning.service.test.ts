import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/api", () => ({ apiFetch: vi.fn() }));
import { apiFetch } from "@/lib/api";
import * as planning from "@/features/forecast/rm/planning.service";

const A = "0f6a5c2e-8b1d-4c3a-9e7f-1a2b3c4d5e6f";
const B = "1a7b6d3f-9c2e-4d4b-8f80-2b3c4d5e6f70";
const fetchMock = vi.mocked(apiFetch);
beforeEach(() => { fetchMock.mockReset(); });

describe("RM planning transport", () => {
    it("sets the horizon for the selected RMs", async () => {
        fetchMock.mockResolvedValue({ count: 2 });
        const body = { item_ids: [A, B], total_need_horizon: 4 };
        await expect(planning.setHorizon(body)).resolves.toEqual({ count: 2 });
        expect(fetchMock).toHaveBeenCalledWith("/forecast/rm/planning/horizon", { method: "PATCH", json: body });
    });
    it("preserves zero override quantity and exact period", async () => {
        fetchMock.mockResolvedValue({ message: "saved" });
        const body = { item_id: A, month: 12, year: 2026, quantity: 0 };
        await expect(planning.saveOverride(body)).resolves.toEqual({ message: "saved" });
        expect(fetchMock).toHaveBeenCalledWith("/forecast/rm/planning/override", { method: "PUT", json: body });
    });
    it("encodes the reset item_id and forwards only period params", async () => {
        fetchMock.mockResolvedValue({ message: "reset" });
        await planning.resetOverride(A, { month: 1, year: 2027 });
        expect(fetchMock).toHaveBeenCalledWith(`/forecast/rm/planning/override/${A}`, {
            method: "DELETE", searchParams: { month: 1, year: 2027 },
        });
    });
    it("preserves false when restoring visibility", async () => {
        fetchMock.mockResolvedValue({ count: 1 });
        const body = { item_ids: [A], month: 1, year: 2027, hidden: false };
        await planning.setVisibility(body);
        expect(fetchMock).toHaveBeenCalledWith("/forecast/rm/planning/visibility", { method: "PATCH", json: body });
    });
    it("fetches report with filters and selected item scope", async () => {
        fetchMock.mockResolvedValue([]);
        const params = { group: "FFO" as const, visibility: "ALL" as const, start_month: 12, start_year: 2026, selected_item_ids: `${A},${B}` };
        await expect(planning.report(params)).resolves.toEqual([]);
        expect(fetchMock).toHaveBeenCalledWith("/forecast/rm/planning/report", { searchParams: expect.objectContaining(params) });
    });
    it("forwards the PO horizon for table reports", async () => {
        fetchMock.mockResolvedValue([]);
        await planning.report({ export_mode: "table", po_months: 6 });
        expect(fetchMock).toHaveBeenLastCalledWith("/forecast/rm/planning/report", {
            searchParams: expect.objectContaining({ export_mode: "table", po_months: 6 }),
        });
    });
    it("omits the UI-only PO horizon from non-table reports", async () => {
        fetchMock.mockResolvedValue([]);
        await planning.report({ po_months: 6 });
        expect(fetchMock.mock.calls.at(-1)?.[1]?.searchParams).not.toHaveProperty("po_months");
    });
    it("rejects malformed report rows", async () => {
        fetchMock.mockResolvedValue([{ item_id: "bad" }]);
        await expect(planning.report({})).rejects.toThrow();
    });
    it("rejects malformed mutation responses", async () => {
        fetchMock.mockResolvedValue({ count: -1 });
        await expect(planning.setHorizon({ item_ids: [A], total_need_horizon: 1 })).rejects.toThrow();
    });
    it("propagates transport errors unchanged", async () => {
        const error = new Error("Forbidden");
        fetchMock.mockRejectedValue(error);
        await expect(planning.saveOverride({ item_id: A, month: 1, year: 2027, quantity: 0 })).rejects.toBe(error);
        await expect(planning.report({})).rejects.toBe(error);
    });

    // rm-category-filter AC5: the bulk material list follows the screen filter.
    it("sends category_slugs to /forecast/rm/planning/report", async () => {
        fetchMock.mockResolvedValue([]);
        await planning.report({ group: "FFO", category_slugs: "botol,kemasan" });
        expect(fetchMock).toHaveBeenCalledWith("/forecast/rm/planning/report", { searchParams: expect.objectContaining({ category_slugs: "botol,kemasan" }) });
    });
});

import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/api", () => ({ apiFetch: vi.fn() }));

import { apiFetch } from "@/lib/api";
import * as settingsService from "@/features/forecast/rm/recommendation-settings.service";

const apiFetchMock = vi.mocked(apiFetch);
const row = { group: "FFO", need_horizon: 6, open_po_months: 2, updated_by: "a@b.c", updated_at: "2026-10-12T08:00:00.000Z" };

afterEach(() => apiFetchMock.mockReset());

describe("recommendationSettingsService", () => {
    it("list reads every group from /forecast/rm/settings and parses dates", async () => {
        apiFetchMock.mockResolvedValueOnce([row, { ...row, group: "FP_IMPORT" }, { ...row, group: "FP_LOCAL" }]);
        const result = await settingsService.list();
        expect(apiFetchMock).toHaveBeenCalledWith("/forecast/rm/settings");
        expect(result).toHaveLength(3);
        expect(result[0]?.updated_at).toBeInstanceOf(Date);
        expect(result.map((item) => item.group)).toEqual(["FFO", "FP_IMPORT", "FP_LOCAL"]);
    });

    it("list rejects a malformed response", async () => {
        apiFetchMock.mockResolvedValueOnce([{ ...row, need_horizon: 13 }]);
        await expect(settingsService.list()).rejects.toThrow();
    });

    it("update PUTs both horizons for one group", async () => {
        apiFetchMock.mockResolvedValueOnce({ ...row, group: "FP_IMPORT", need_horizon: 9, open_po_months: 4 });
        const result = await settingsService.update("FP_IMPORT", { need_horizon: 9, open_po_months: 4 });
        expect(apiFetchMock).toHaveBeenCalledWith("/forecast/rm/settings/FP_IMPORT", { method: "PUT", json: { need_horizon: 9, open_po_months: 4 } });
        expect(result).toMatchObject({ group: "FP_IMPORT", need_horizon: 9, open_po_months: 4 });
    });
});

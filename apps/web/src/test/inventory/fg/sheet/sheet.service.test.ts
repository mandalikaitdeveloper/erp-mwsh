import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/api", () => ({
    apiFetch: vi.fn(),
}));

import { apiFetch } from "@/lib/api";
import * as sheetService from "@/features/inventory/fg/sheet/sheet.service";

const apiFetchMock = vi.mocked(apiFetch);

afterEach(() => {
    apiFetchMock.mockReset();
});

describe("sheet.service.resyncOne", () => {
    it("POSTs /inventory/fg/sheet/resync/:slug and returns the enqueued job (uuid fgId)", async () => {
        const job = { fgId: "a1b2c3d4-0000-4000-8000-000000000001", jobId: "upsert-a1b2", state: "queued" };
        apiFetchMock.mockResolvedValueOnce(job);

        const result = await sheetService.resyncOne("fg-01");

        expect(apiFetchMock).toHaveBeenCalledWith("/inventory/fg/sheet/resync/fg-01", { method: "POST" });
        expect(result).toEqual(job);
    });
});

describe("sheet.service.resyncFailed", () => {
    it("POSTs /inventory/fg/sheet/resync-failed and returns the enqueued/total counts", async () => {
        apiFetchMock.mockResolvedValueOnce({ enqueued: 3, total: 3 });

        const result = await sheetService.resyncFailed();

        expect(apiFetchMock).toHaveBeenCalledWith("/inventory/fg/sheet/resync-failed", { method: "POST" });
        expect(result).toEqual({ enqueued: 3, total: 3 });
    });
});

describe("sheet.service.resyncAll", () => {
    it("POSTs /inventory/fg/sheet/resync-all and returns the queued job", async () => {
        apiFetchMock.mockResolvedValueOnce({ jobId: "fg-sheet-resync-all", state: "queued" });

        const result = await sheetService.resyncAll();

        expect(apiFetchMock).toHaveBeenCalledWith("/inventory/fg/sheet/resync-all", { method: "POST" });
        expect(result).toEqual({ jobId: "fg-sheet-resync-all", state: "queued" });
    });
});

describe("sheet.service.getResyncAllStatus", () => {
    it("GETs /inventory/fg/sheet/resync-all/status and returns the progress snapshot", async () => {
        const status = {
            jobId: "fg-sheet-resync-all",
            state: "active",
            synced: 7500,
            total: 12000,
            percent: 62.5,
        };
        apiFetchMock.mockResolvedValueOnce(status);

        const result = await sheetService.getResyncAllStatus();

        expect(apiFetchMock).toHaveBeenCalledWith("/inventory/fg/sheet/resync-all/status", { method: "GET" });
        expect(result).toEqual(status);
    });
});

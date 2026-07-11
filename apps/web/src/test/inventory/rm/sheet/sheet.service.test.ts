import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/api", () => ({
    apiFetch: vi.fn(),
}));

import { apiFetch } from "@/lib/api";
import * as sheetService from "@/features/inventory/rm/sheet/sheet.service";

const apiFetchMock = vi.mocked(apiFetch);

afterEach(() => {
    apiFetchMock.mockReset();
});

describe("rm sheet.service.resyncOne", () => {
    it("POSTs /inventory/rm/sheet/resync/:slug and returns the queued job (keyed by rawMaterialId)", async () => {
        const job = { rawMaterialId: "rm-uuid-1", jobId: "upsert-rm-uuid-1", state: "queued" };
        apiFetchMock.mockResolvedValueOnce(job);

        const result = await sheetService.resyncOne("besi-hollow");

        expect(apiFetchMock).toHaveBeenCalledWith("/inventory/rm/sheet/resync/besi-hollow", {
            method: "POST",
        });
        expect(result).toEqual(job);
    });
});

describe("rm sheet.service.resyncFailed", () => {
    it("POSTs /inventory/rm/sheet/resync-failed and returns enqueued/total counts", async () => {
        apiFetchMock.mockResolvedValueOnce({ enqueued: 3, total: 5 });

        const result = await sheetService.resyncFailed();

        expect(apiFetchMock).toHaveBeenCalledWith("/inventory/rm/sheet/resync-failed", {
            method: "POST",
        });
        expect(result).toEqual({ enqueued: 3, total: 5 });
    });
});

describe("rm sheet.service.resyncAll", () => {
    it("POSTs /inventory/rm/sheet/resync-all and returns the queued job", async () => {
        apiFetchMock.mockResolvedValueOnce({ jobId: "rm-sheet-resync-all", state: "queued" });

        const result = await sheetService.resyncAll();

        expect(apiFetchMock).toHaveBeenCalledWith("/inventory/rm/sheet/resync-all", {
            method: "POST",
        });
        expect(result).toEqual({ jobId: "rm-sheet-resync-all", state: "queued" });
    });
});

describe("rm sheet.service.getResyncAllStatus", () => {
    it("GETs /inventory/rm/sheet/resync-all/status and returns the progress snapshot", async () => {
        const status = { jobId: "rm-sheet-resync-all", state: "active", synced: 12, total: 80, percent: 15 };
        apiFetchMock.mockResolvedValueOnce(status);

        const result = await sheetService.getResyncAllStatus();

        expect(apiFetchMock).toHaveBeenCalledWith("/inventory/rm/sheet/resync-all/status", {
            method: "GET",
        });
        expect(result).toEqual(status);
    });
});

import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/api", () => ({
    apiFetch: vi.fn(),
}));

import { apiFetch } from "@/lib/api";
import * as sheetService from "@/features/suppliers/sheet/sheet.service";

const apiFetchMock = vi.mocked(apiFetch);

afterEach(() => {
    apiFetchMock.mockReset();
});

describe("suppliers sheet.service.resyncOne", () => {
    it("POSTs /suppliers/sheet/resync/:slug and returns the queued job (keyed by slug)", async () => {
        const job = { slug: "pt-aroma", jobId: "upsert-pt-aroma", state: "queued" };
        apiFetchMock.mockResolvedValueOnce(job);

        const result = await sheetService.resyncOne("pt-aroma");

        expect(apiFetchMock).toHaveBeenCalledWith("/suppliers/sheet/resync/pt-aroma", { method: "POST" });
        expect(result).toEqual(job);
    });
});

describe("suppliers sheet.service.resyncFailed", () => {
    it("POSTs /suppliers/sheet/resync-failed and returns enqueued/total counts", async () => {
        apiFetchMock.mockResolvedValueOnce({ enqueued: 2, total: 4 });

        const result = await sheetService.resyncFailed();

        expect(apiFetchMock).toHaveBeenCalledWith("/suppliers/sheet/resync-failed", { method: "POST" });
        expect(result).toEqual({ enqueued: 2, total: 4 });
    });
});

describe("suppliers sheet.service.resyncAll", () => {
    it("POSTs /suppliers/sheet/resync-all and returns the queued job", async () => {
        apiFetchMock.mockResolvedValueOnce({ jobId: "supplier-sheet-resync-all", state: "queued" });

        const result = await sheetService.resyncAll();

        expect(apiFetchMock).toHaveBeenCalledWith("/suppliers/sheet/resync-all", { method: "POST" });
        expect(result).toEqual({ jobId: "supplier-sheet-resync-all", state: "queued" });
    });
});

describe("suppliers sheet.service.getResyncAllStatus", () => {
    it("GETs /suppliers/sheet/resync-all/status and returns the progress snapshot", async () => {
        const status = { jobId: "supplier-sheet-resync-all", state: "active", synced: 30, total: 120, percent: 25 };
        apiFetchMock.mockResolvedValueOnce(status);

        const result = await sheetService.getResyncAllStatus();

        expect(apiFetchMock).toHaveBeenCalledWith("/suppliers/sheet/resync-all/status", { method: "GET" });
        expect(result).toEqual(status);
    });
});

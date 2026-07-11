import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/api", () => ({
    apiFetch: vi.fn(),
}));

import { apiFetch } from "@/lib/api";
import * as sheetService from "@/features/suppliers/fragrance/sheet/sheet.service";

const apiFetchMock = vi.mocked(apiFetch);

afterEach(() => {
    apiFetchMock.mockReset();
});

describe("fragrance sheet.service.resyncOne", () => {
    it("POSTs the fragrance-scoped /suppliers/fragrance/sheet/resync/:slug path", async () => {
        const job = { slug: "pt-wangi", jobId: "upsert-pt-wangi", state: "queued" };
        apiFetchMock.mockResolvedValueOnce(job);

        const result = await sheetService.resyncOne("pt-wangi");

        expect(apiFetchMock).toHaveBeenCalledWith(
            "/suppliers/fragrance/sheet/resync/pt-wangi",
            { method: "POST" },
        );
        expect(result).toEqual(job);
    });
});

describe("fragrance sheet.service.resyncFailed", () => {
    it("POSTs the fragrance-scoped /suppliers/fragrance/sheet/resync-failed path", async () => {
        apiFetchMock.mockResolvedValueOnce({ enqueued: 1, total: 1 });

        const result = await sheetService.resyncFailed();

        expect(apiFetchMock).toHaveBeenCalledWith(
            "/suppliers/fragrance/sheet/resync-failed",
            { method: "POST" },
        );
        expect(result).toEqual({ enqueued: 1, total: 1 });
    });
});

describe("fragrance sheet.service.resyncAll + status", () => {
    it("POSTs the fragrance-scoped resync-all path", async () => {
        apiFetchMock.mockResolvedValueOnce({ jobId: "supplier-fragrance-sheet-resync-all", state: "queued" });

        const result = await sheetService.resyncAll();

        expect(apiFetchMock).toHaveBeenCalledWith(
            "/suppliers/fragrance/sheet/resync-all",
            { method: "POST" },
        );
        expect(result).toEqual({ jobId: "supplier-fragrance-sheet-resync-all", state: "queued" });
    });

    it("GETs the fragrance-scoped resync-all/status path", async () => {
        const status = { jobId: "supplier-fragrance-sheet-resync-all", state: "completed", synced: 12, total: 12, percent: 100 };
        apiFetchMock.mockResolvedValueOnce(status);

        const result = await sheetService.getResyncAllStatus();

        expect(apiFetchMock).toHaveBeenCalledWith(
            "/suppliers/fragrance/sheet/resync-all/status",
            { method: "GET" },
        );
        expect(result).toEqual(status);
    });
});

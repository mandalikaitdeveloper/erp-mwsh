import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/api", () => ({
    apiFetch: vi.fn(),
    apiFetchBlob: vi.fn(),
}));

import { apiFetch, apiFetchBlob } from "@/lib/api";
import * as issuanceService from "@/features/inventory/issuance/fg/issuance.service";

const apiFetchMock = vi.mocked(apiFetch);
const apiFetchBlobMock = vi.mocked(apiFetchBlob);

afterEach(() => {
    apiFetchMock.mockReset();
    apiFetchBlobMock.mockReset();
});

describe("issuanceService.list", () => {
    it("GETs /inventory/issuance/fg forwarding list query params", async () => {
        apiFetchMock.mockResolvedValueOnce({ items: [], total: 0, page: 1, take: 10 } as never);

        await issuanceService.list({
            search: "parfum",
            channel_code: "OFFLINE",
            page: 2,
            take: 10,
            sortBy: "total_qty",
            sortOrder: "desc",
        });

        expect(apiFetchMock).toHaveBeenCalledWith("/inventory/issuance/fg", {
            searchParams: expect.objectContaining({
                search: "parfum",
                channel_code: "OFFLINE",
                page: 2,
                take: 10,
            }),
        });
    });
});

describe("issuanceService.rekap", () => {
    it("GETs /inventory/issuance/fg/rekap with year + month", async () => {
        apiFetchMock.mockResolvedValueOnce({ items: [], total: 0, year: 2026, month: 7 } as never);

        await issuanceService.rekap({ year: 2026, month: 7, page: 1, take: 25, sortBy: "total_qty", sortOrder: "desc" });

        expect(apiFetchMock).toHaveBeenCalledWith("/inventory/issuance/fg/rekap", {
            searchParams: expect.objectContaining({ year: 2026, month: 7 }),
        });
    });
});

describe("issuanceService.saveBulk", () => {
    it("PUTs /inventory/issuance/fg with the bulk body", async () => {
        apiFetchMock.mockResolvedValueOnce({ items: [], updated: 2 } as never);

        const body = {
            fg_slug: "fg-perfume-01",
            year: 2026,
            month: 7,
            channels: [{ channel_code: "OFFLINE", qty: 10 }],
        };
        await issuanceService.saveBulk(body);

        expect(apiFetchMock).toHaveBeenCalledWith("/inventory/issuance/fg", {
            method: "PUT",
            json: body,
        });
    });
});

describe("issuanceService.lock", () => {
    it("POSTs /inventory/issuance/fg/lock with the lock body", async () => {
        apiFetchMock.mockResolvedValueOnce({ affected: 3 } as never);

        const body = { fg_slug: "fg-perfume-01", year: 2026, month: 7, action: "lock" as const };
        await issuanceService.lock(body);

        expect(apiFetchMock).toHaveBeenCalledWith("/inventory/issuance/fg/lock", {
            method: "POST",
            json: body,
        });
    });
});

describe("issuanceService.exportCsv", () => {
    it("GETs /inventory/issuance/fg/export as blob, dropping pagination", async () => {
        apiFetchBlobMock.mockResolvedValueOnce(new Blob() as never);

        await issuanceService.exportCsv({ channel_code: "OFFLINE", page: 2, take: 10, sortBy: "total_qty", sortOrder: "desc" });

        expect(apiFetchBlobMock).toHaveBeenCalledWith("/inventory/issuance/fg/export", {
            searchParams: expect.objectContaining({
                channel_code: "OFFLINE",
                page: undefined,
                take: undefined,
            }),
            headers: { Accept: "text/csv" },
        });
    });
});

describe("issuanceService.exportRekapCsv", () => {
    it("GETs /inventory/issuance/fg/rekap/export as blob, dropping pagination", async () => {
        apiFetchBlobMock.mockResolvedValueOnce(new Blob() as never);

        await issuanceService.exportRekapCsv({ year: 2026, month: 7, page: 1, take: 25, sortBy: "total_qty", sortOrder: "desc" });

        expect(apiFetchBlobMock).toHaveBeenCalledWith("/inventory/issuance/fg/rekap/export", {
            searchParams: expect.objectContaining({ year: 2026, month: 7, page: undefined, take: undefined }),
            headers: { Accept: "text/csv" },
        });
    });
});

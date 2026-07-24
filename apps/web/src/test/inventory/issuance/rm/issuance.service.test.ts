import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/api", () => ({
    apiFetch: vi.fn(),
    apiFetchBlob: vi.fn(),
}));

import { apiFetch, apiFetchBlob } from "@/lib/api";
import * as issuanceService from "@/features/inventory/issuance/rm/issuance.service";

const apiFetchMock = vi.mocked(apiFetch);
const apiFetchBlobMock = vi.mocked(apiFetchBlob);

afterEach(() => {
    apiFetchMock.mockReset();
    apiFetchBlobMock.mockReset();
});

describe("rmIssuanceService.list", () => {
    it("GETs /inventory/issuance/rm forwarding list query params", async () => {
        apiFetchMock.mockResolvedValueOnce({ items: [], total: 0, page: 1, take: 10 } as never);

        await issuanceService.list({
            search: "alkohol",
            channel_code: "WEB",
            page: 2,
            take: 10,
            sortBy: "total_qty",
            sortOrder: "desc",
        });

        expect(apiFetchMock).toHaveBeenCalledWith("/inventory/issuance/rm", {
            searchParams: expect.objectContaining({
                search: "alkohol",
                channel_code: "WEB",
                page: 2,
                take: 10,
            }),
        });
    });
});

describe("rmIssuanceService.rekap", () => {
    it("GETs /inventory/issuance/rm/rekap with year + month", async () => {
        apiFetchMock.mockResolvedValueOnce({ items: [], total: 0, year: 2026, month: 7 } as never);

        await issuanceService.rekap({ year: 2026, month: 7, page: 1, take: 25, sortBy: "total_qty", sortOrder: "desc" });

        expect(apiFetchMock).toHaveBeenCalledWith("/inventory/issuance/rm/rekap", {
            searchParams: expect.objectContaining({ year: 2026, month: 7 }),
        });
    });
});

describe("rmIssuanceService.saveBulk", () => {
    it("PUTs /inventory/issuance/rm with the bulk body", async () => {
        apiFetchMock.mockResolvedValueOnce({ items: [], updated: 2 } as never);

        const body = {
            rm_slug: "rm-alkohol-01",
            year: 2026,
            month: 7,
            channels: [{ channel_code: "WEB", qty: 1.5 }],
        };
        await issuanceService.saveBulk(body);

        expect(apiFetchMock).toHaveBeenCalledWith("/inventory/issuance/rm", {
            method: "PUT",
            json: body,
        });
    });
});

describe("rmIssuanceService.lock", () => {
    it("POSTs /inventory/issuance/rm/lock with the lock body", async () => {
        apiFetchMock.mockResolvedValueOnce({ affected: 3 } as never);

        const body = { rm_slug: "rm-alkohol-01", year: 2026, month: 7, action: "lock" as const };
        await issuanceService.lock(body);

        expect(apiFetchMock).toHaveBeenCalledWith("/inventory/issuance/rm/lock", {
            method: "POST",
            json: body,
        });
    });
});

describe("rmIssuanceService.exportCsv", () => {
    it("GETs /inventory/issuance/rm/export as blob, dropping pagination", async () => {
        apiFetchBlobMock.mockResolvedValueOnce(new Blob() as never);

        await issuanceService.exportCsv({ channel_code: "WEB", page: 2, take: 10, sortBy: "total_qty", sortOrder: "desc" });

        expect(apiFetchBlobMock).toHaveBeenCalledWith("/inventory/issuance/rm/export", {
            searchParams: expect.objectContaining({
                channel_code: "WEB",
                page: undefined,
                take: undefined,
            }),
            headers: { Accept: "text/csv" },
        });
    });
});

describe("rmIssuanceService.exportRekapCsv", () => {
    it("GETs /inventory/issuance/rm/rekap/export as blob, dropping pagination", async () => {
        apiFetchBlobMock.mockResolvedValueOnce(new Blob() as never);

        await issuanceService.exportRekapCsv({ year: 2026, month: 7, page: 1, take: 25, sortBy: "total_qty", sortOrder: "desc" });

        expect(apiFetchBlobMock).toHaveBeenCalledWith("/inventory/issuance/rm/rekap/export", {
            searchParams: expect.objectContaining({ year: 2026, month: 7, page: undefined, take: undefined }),
            headers: { Accept: "text/csv" },
        });
    });
});

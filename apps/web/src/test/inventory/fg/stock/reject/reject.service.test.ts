import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/api", async (importOriginal) => {
    const actual = await importOriginal<typeof import("@/lib/api")>();
    return { ...actual, apiFetch: vi.fn() };
});

import { apiFetch, ApiClientError } from "@/lib/api";
import * as rejectService from "@/features/inventory/fg/stock/reject/reject.service";
import type { RequestRejectFGDTO, QueryRejectFGDTO } from "@erp/shared/inventory/fg/stock/reject/reject.schema";

const apiFetchMock = vi.mocked(apiFetch);
afterEach(() => {
    apiFetchMock.mockReset();
});

describe("rejectService", () => {
    it("GETs /inventory/fg/stock/rejects with searchParams", async () => {
        const query: QueryRejectFGDTO = {
            search: "defect",
            status: "POSTED",
            location_type: "WAREHOUSE",
            page: 1,
            take: 25,
            sortBy: "created_at",
            sortOrder: "desc",
        };
        apiFetchMock.mockResolvedValueOnce({ data: [], meta: { page: 1, take: 25, total: 0, total_pages: 0 } } as never);

        await rejectService.list(query);

        expect(apiFetchMock).toHaveBeenCalledWith("/inventory/fg/stock/rejects", {
            searchParams: query,
        });
    });

    it("GETs /inventory/fg/stock/rejects/:slug", async () => {
        apiFetchMock.mockResolvedValueOnce({ slug: "rej-123" } as never);

        await rejectService.detail("rej-123");

        expect(apiFetchMock).toHaveBeenCalledWith("/inventory/fg/stock/rejects/rej-123");
    });

    it("POSTs /inventory/fg/stock/rejects to create reject", async () => {
        const body: RequestRejectFGDTO = {
            fg_slug: "parfum-a",
            location_type: "WAREHOUSE",
            location_slug: "wh-main",
            occurred_on: "2026-10-16",
            qty: 5,
            reason: "Botol retak",
            notes: "Batch 4",
            idempotency_key: "11111111-1111-4111-8111-111111111111",
        };
        apiFetchMock.mockResolvedValueOnce({ slug: "rej-123" } as never);

        await rejectService.create(body);

        expect(apiFetchMock).toHaveBeenCalledWith("/inventory/fg/stock/rejects", {
            method: "POST",
            json: body,
        });
    });

    it("POSTs /inventory/fg/stock/rejects/:slug/reverse", async () => {
        const body = {
            expected_version: 1,
            idempotency_key: "22222222-2222-4222-8222-222222222222",
            reason: "Salah catat jumlah",
        };
        apiFetchMock.mockResolvedValueOnce({ slug: "rev-123" } as never);

        await rejectService.reverse("rej-123", body);

        expect(apiFetchMock).toHaveBeenCalledWith("/inventory/fg/stock/rejects/rej-123/reverse", {
            method: "POST",
            json: body,
        });
    });

    it("POSTs /inventory/fg/stock/rejects/:slug/attachments with formData", async () => {
        const formData = new FormData();
        formData.append("file", new Blob(["data"]), "photo.jpg");
        apiFetchMock.mockResolvedValueOnce({ slug: "att-1" } as never);

        await rejectService.uploadAttachment("rej-123", formData);

        expect(apiFetchMock).toHaveBeenCalledWith("/inventory/fg/stock/rejects/rej-123/attachments", {
            method: "POST",
            formData,
        });
    });

    it("GETs /inventory/fg/stock/rejects/:slug/attachments/:attSlug/download", async () => {
        apiFetchMock.mockResolvedValueOnce({ url: "https://example.com/download", expires_at: new Date() } as never);

        await rejectService.downloadAttachment("rej-123", "att-1");

        expect(apiFetchMock).toHaveBeenCalledWith("/inventory/fg/stock/rejects/rej-123/attachments/att-1/download");
    });

    it("DELETEs /inventory/fg/stock/rejects/:slug/attachments/:attSlug", async () => {
        const body = {
            expected_version: 1,
            idempotency_key: "33333333-3333-4333-8333-333333333333",
            reason: "Foto salah",
        };
        apiFetchMock.mockResolvedValueOnce({ slug: "att-1", deleted_at: new Date() } as never);

        await rejectService.deleteAttachment("rej-123", "att-1", body);

        expect(apiFetchMock).toHaveBeenCalledWith("/inventory/fg/stock/rejects/rej-123/attachments/att-1", {
            method: "DELETE",
            json: body,
        });
    });

    it("propagates ApiClientError on failure", async () => {
        apiFetchMock.mockRejectedValueOnce(new ApiClientError(403, "Forbidden"));

        await expect(rejectService.detail("rej-123")).rejects.toBeInstanceOf(ApiClientError);
    });
});

import { afterEach, describe, expect, expectTypeOf, it, vi } from "vitest";

vi.mock("@/lib/api", async (importOriginal) => {
    const actual = await importOriginal<typeof import("@/lib/api")>();
    return { ...actual, apiFetch: vi.fn() };
});

import { apiFetch, ApiClientError } from "@/lib/api";
import * as rejectService from "@/features/inventory/fg/stock/reject/reject.service";
import type { RequestRejectFGDTO, QueryRejectFGDTO, ResponseRejectFGDTO } from "@erp/shared/inventory/fg/stock/reject/reject.schema";
import type {
    ResponseDocumentAttachmentDTO,
    ResponseDocumentAttachmentDownloadDTO,
} from "@erp/shared/inventory/document-attachment/document-attachment.schema";

const apiFetchMock = vi.mocked(apiFetch);
afterEach(() => {
    apiFetchMock.mockReset();
});

const mockRejectItem: ResponseRejectFGDTO = {
    slug: "rej-123",
    document_number: "REJ-2026-0001",
    version: 1,
    status: "POSTED",
    operation: "RECLASSIFY",
    fg: { slug: "fg-1", code: "FG01", name: "Parfum A" },
    location: { type: "WAREHOUSE", slug: "wh-1", name: "Gudang Utama" },
    occurred_on: "2026-10-16",
    qty: 5,
    reason: "Botol retak",
    notes: "Batch 4",
    balances: {
        good: { before: 10, after: 5 },
        reject: { before: 0, after: 5 },
    },
    posting_group_id: "11111111-1111-4111-8111-111111111111",
    created_by: "user@example.com",
    created_at: new Date("2026-10-16T10:00:00.000Z"),
    reversal_of: null,
    reversed_by: null,
    attachments: [],
};

const mockAttachment: ResponseDocumentAttachmentDTO = {
    slug: "att-1",
    title: "Foto Bukti",
    original_name: "photo.jpg",
    mime_type: "image/jpeg",
    size_bytes: 1024,
    uploaded_by: "user@example.com",
    created_at: new Date("2026-10-16T10:00:00.000Z"),
    deleted_at: null,
};

const mockAttachmentDownload: ResponseDocumentAttachmentDownloadDTO = {
    url: "https://example.com/download.jpg",
    expires_at: new Date("2026-10-16T11:00:00.000Z"),
};

describe("rejectService", () => {
    it("GETs /inventory/fg/stock/rejects with searchParams and parses response", async () => {
        const query: QueryRejectFGDTO = {
            search: "defect",
            status: "POSTED",
            location_type: "WAREHOUSE",
            page: 1,
            take: 25,
            sortBy: "created_at",
            sortOrder: "desc",
        };
        apiFetchMock.mockResolvedValueOnce({
            items: [mockRejectItem],
            total: 1,
            page: 1,
            take: 25,
            query: {},
        } as never);

        const res = await rejectService.list(query);

        expect(apiFetchMock).toHaveBeenCalledWith("/inventory/fg/stock/rejects", {
            searchParams: query,
        });
        expect(res.items).toHaveLength(1);
        expect(res.items[0]?.slug).toBe("rej-123");
    });

    it("GETs /inventory/fg/stock/rejects/:slug and parses response", async () => {
        apiFetchMock.mockResolvedValueOnce(mockRejectItem as never);

        const res = await rejectService.detail("rej-123");

        expect(apiFetchMock).toHaveBeenCalledWith("/inventory/fg/stock/rejects/rej-123");
        expect(res.slug).toBe("rej-123");
    });

    it("POSTs /inventory/fg/stock/rejects to create reject and parses response", async () => {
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
        apiFetchMock.mockResolvedValueOnce(mockRejectItem as never);

        const res = await rejectService.create(body);

        expect(apiFetchMock).toHaveBeenCalledWith("/inventory/fg/stock/rejects", {
            method: "POST",
            json: body,
        });
        expect(res.slug).toBe("rej-123");
    });

    it("POSTs /inventory/fg/stock/rejects/:slug/reverse and parses response", async () => {
        const body = {
            expected_version: 1,
            idempotency_key: "22222222-2222-4222-8222-222222222222",
            reason: "Salah catat jumlah",
        };
        apiFetchMock.mockResolvedValueOnce({
            ...mockRejectItem,
            slug: "rev-123",
            operation: "REVERSAL",
        } as never);

        const res = await rejectService.reverse("rej-123", body);

        expect(apiFetchMock).toHaveBeenCalledWith("/inventory/fg/stock/rejects/rej-123/reverse", {
            method: "POST",
            json: body,
        });
        expect(res.slug).toBe("rev-123");
    });

    it("POSTs /inventory/fg/stock/rejects/:slug/attachments with formData and parses response", async () => {
        const formData = new FormData();
        formData.append("file", new Blob(["data"]), "photo.jpg");
        apiFetchMock.mockResolvedValueOnce(mockAttachment as never);

        const res = await rejectService.uploadAttachment("rej-123", formData);

        expect(apiFetchMock).toHaveBeenCalledWith("/inventory/fg/stock/rejects/rej-123/attachments", {
            method: "POST",
            formData,
        });
        expect(res.slug).toBe("att-1");
    });

    it("GETs /inventory/fg/stock/rejects/:slug/attachments/:attSlug/download and parses response", async () => {
        apiFetchMock.mockResolvedValueOnce(mockAttachmentDownload as never);

        const res = await rejectService.downloadAttachment("rej-123", "att-1");

        expect(apiFetchMock).toHaveBeenCalledWith("/inventory/fg/stock/rejects/rej-123/attachments/att-1/download");
        expect(res.url).toBe("https://example.com/download.jpg");
    });

    it("DELETEs /inventory/fg/stock/rejects/:slug/attachments/:attSlug and parses response", async () => {
        const body = {
            expected_version: 1,
            idempotency_key: "33333333-3333-4333-8333-333333333333",
            reason: "Foto salah",
        };
        apiFetchMock.mockResolvedValueOnce({
            ...mockAttachment,
            deleted_at: new Date("2026-10-16T10:05:00.000Z"),
        } as never);

        const res = await rejectService.deleteAttachment("rej-123", "att-1", body);

        expect(apiFetchMock).toHaveBeenCalledWith("/inventory/fg/stock/rejects/rej-123/attachments/att-1", {
            method: "DELETE",
            json: body,
        });
        expect(res.slug).toBe("att-1");
    });

    it("throws ApiClientError(502) when detail response fails schema validation", async () => {
        apiFetchMock.mockResolvedValueOnce({ invalid: true } as never);

        await expect(rejectService.detail("rej-123")).rejects.toMatchObject({
            status: 502,
        });
    });

    it("throws ApiClientError(502) when list response fails schema validation", async () => {
        apiFetchMock.mockResolvedValueOnce({ invalid: true } as never);

        await expect(rejectService.list()).rejects.toMatchObject({
            status: 502,
        });
    });

    it("throws ApiClientError(502) when uploadAttachment response fails schema validation", async () => {
        apiFetchMock.mockResolvedValueOnce({ invalid: true } as never);

        await expect(rejectService.uploadAttachment("rej-123", new FormData())).rejects.toMatchObject({
            status: 502,
        });
    });

    it("propagates ApiClientError on failure", async () => {
        apiFetchMock.mockRejectedValueOnce(new ApiClientError(403, "Forbidden"));

        await expect(rejectService.detail("rej-123")).rejects.toBeInstanceOf(ApiClientError);
    });

    it("throws ApiClientError(502) when list response query has invalid property like take (F15)", async () => {
        apiFetchMock.mockResolvedValueOnce({
            items: [mockRejectItem],
            total: 1,
            page: 1,
            take: 25,
            query: { take: "salah" },
        } as never);

        await expect(rejectService.list()).rejects.toMatchObject({
            status: 502,
        });
    });

    it("passes a valid list response with typed query (F15)", async () => {
        const validQuery = {
            search: "defect",
            status: "POSTED" as const,
            page: 1,
            take: 25,
            sortBy: "created_at" as const,
            sortOrder: "desc" as const,
        };
        apiFetchMock.mockResolvedValueOnce({
            items: [mockRejectItem],
            total: 1,
            page: 1,
            take: 25,
            query: validQuery,
        } as never);

        const res = await rejectService.list();
        expect(res.query).toEqual(validQuery);
        expect(res.query.take).toBe(25);
    });
});

describe("deleteAttachment body type", () => {
    it("requires reason, as the API route does", () => {
        expectTypeOf<Parameters<typeof rejectService.deleteAttachment>[2]>().toEqualTypeOf<{
            expected_version: number;
            idempotency_key: string;
            reason: string;
        }>();
    });
});

// PU3 T49 (transaction-control): the reads of the signed PO document (BR4, api.md → Endpoints). FQ01, FQ07: exact calls.
import { beforeEach, describe, expect, test, vi, type Mock } from "vitest";

vi.mock("@/lib/api", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/lib/api")>()), apiFetch: vi.fn() }));

import { apiFetch } from "@/lib/api";
import * as signedDocumentService from "@/features/purchase/po/signed-document/signed-document.service";

const apiFetchMock = apiFetch as Mock<typeof apiFetch>;

const row = (over: Record<string, unknown> = {}) => ({
    slug: "doc-1",
    revision_no: 1,
    original_name: "po-signed-rev1.pdf",
    mime_type: "application/pdf",
    size_bytes: 2_000_000,
    uploaded_by: "andi@example.test",
    uploaded_by_name: "Andi",
    uploaded_at: "2026-12-29T08:02:00.000Z",
    source: "REVISION",
    is_active: true,
    ...over,
});

describe("signed-document service", () => {
    beforeEach(() => apiFetchMock.mockReset());

    test("list() GETs /signed-documents of the PO with the slug encoded, and parses the rows", async () => {
        apiFetchMock.mockResolvedValue({ items: [row(), row({ slug: "doc-0", revision_no: 0, source: "APPROVE", is_active: false })] } as never);
        const result = await signedDocumentService.list("po/a");
        expect(apiFetchMock.mock.calls).toEqual([["/purchase/po/po%2Fa/signed-documents", { method: "GET" }]]);
        expect(result.items.map((item) => [item.slug, item.is_active])).toEqual([["doc-1", true], ["doc-0", false]]);
    });

    test("list() rejects two active rows", async () => {
        apiFetchMock.mockResolvedValue({ items: [row(), row({ slug: "doc-0" })] } as never);
        await expect(signedDocumentService.list("po-a")).rejects.toThrow();
    });

    test("list() rejects a row that carries the storage key (strict contract, H04)", async () => {
        apiFetchMock.mockResolvedValue({ items: [row({ file_key: "secret" })] } as never);
        await expect(signedDocumentService.list("po-a")).rejects.toThrow();
    });

    test("download() GETs the download of one document with both slugs encoded", async () => {
        apiFetchMock.mockResolvedValue({ url: "https://files.example.test/doc-1?sig=1", expires_at: "2026-12-29T09:00:00.000Z" } as never);
        const result = await signedDocumentService.download("po/a", "doc/1");
        expect(apiFetchMock.mock.calls).toEqual([["/purchase/po/po%2Fa/signed-documents/doc%2F1/download", { method: "GET" }]]);
        expect(result.url).toBe("https://files.example.test/doc-1?sig=1");
    });

    test("download() rejects an answer without a URL", async () => {
        apiFetchMock.mockResolvedValue({ expires_at: "2026-12-29T09:00:00.000Z" } as never);
        await expect(signedDocumentService.download("po-a", "doc-1")).rejects.toThrow();
    });
});

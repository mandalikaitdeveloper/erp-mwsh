// T16 (api.md → Endpoints, Supplier change): each service function calls its path with the T6 request, and nothing else.
import { afterEach, describe, expect, it, vi } from "vitest";
import type { RequestSupplierChangeDTO, RequestSupplierChangePreviewDTO, ResponseSupplierChangeDTO } from "@erp/shared/purchase/po/supplier-change/supplier-change.schema";

vi.mock("@/lib/api", () => ({ apiFetch: vi.fn() }));

import { apiFetch } from "@/lib/api";
import * as supplierChangeService from "@/features/purchase/po/supplier-change/supplier-change.service";

const apiFetchMock = vi.mocked(apiFetch);
afterEach(() => vi.resetAllMocks());

const KEY = "0b0f1a52-5d0e-4a39-9d3f-0e8f3a9a7c11";
const PREVIEW: RequestSupplierChangePreviewDTO = { expected_version: 3, supplier_slug: "sinar", line_slugs: ["line-a", "line-b"], target: { kind: "NEW" } };
const WRITE: RequestSupplierChangeDTO = { ...PREVIEW, note: "Harga lebih murah", idempotency_key: KEY };
const WRITE_RESPONSE: ResponseSupplierChangeDTO = { origin: { slug: "po-a", version: 4, line_count: 1 }, target: { slug: "po-b", version: 1, created: true }, replayed: false };

describe("supplier change service transport (api.md → Endpoints)", () => {
    it("reads the supplier options with line_slugs as one comma list", async () => {
        apiFetchMock.mockResolvedValueOnce({ line_count: 2, suppliers: [] }).mockResolvedValueOnce({ line_count: 5, suppliers: [] });

        await supplierChangeService.supplierOptions("po-a", { line_slugs: "line-a,line-b" });
        await supplierChangeService.supplierOptions("po-a");

        expect(apiFetchMock.mock.calls).toEqual([
            ["/purchase/po/po-a/supplier-options", { searchParams: { line_slugs: "line-a,line-b" } }],
            ["/purchase/po/po-a/supplier-options", { searchParams: {} }],
        ]);
    });

    it("BR9: the preview is a POST of the request without note and key, and writes nothing", async () => {
        apiFetchMock.mockResolvedValueOnce({ drafts: [], lines: [], targets: [], blockers: [], warnings: [] });

        await supplierChangeService.previewSupplierChange("po-a", PREVIEW);

        expect(apiFetchMock.mock.calls).toEqual([["/purchase/po/po-a/supplier-change/preview", { method: "POST", json: PREVIEW }]]);
    });

    it("FS: the slug is one encoded path segment in all three calls", async () => {
        apiFetchMock
            .mockResolvedValueOnce({ line_count: 2, suppliers: [] })
            .mockResolvedValueOnce({ drafts: [], lines: [], targets: [], blockers: [], warnings: [] })
            .mockResolvedValueOnce(WRITE_RESPONSE);

        await supplierChangeService.supplierOptions("a/../b?c");
        await supplierChangeService.previewSupplierChange("a/../b?c", PREVIEW);
        await supplierChangeService.changeSupplier("a/../b?c", WRITE);

        expect(apiFetchMock.mock.calls.map((call) => call[0])).toEqual([
            "/purchase/po/a%2F..%2Fb%3Fc/supplier-options",
            "/purchase/po/a%2F..%2Fb%3Fc/supplier-change/preview",
            "/purchase/po/a%2F..%2Fb%3Fc/supplier-change",
        ]);
    });

    it("BR18: the write is a POST with the key, the identity guard, and the lost-answer error (FS12)", async () => {
        apiFetchMock.mockResolvedValueOnce(WRITE_RESPONSE);
        const isCurrent = vi.fn(() => true);

        const response = await supplierChangeService.changeSupplier("po-a", WRITE, isCurrent);

        expect(response).toEqual(WRITE_RESPONSE);
        expect(apiFetchMock.mock.calls).toEqual([["/purchase/po/po-a/supplier-change", { method: "POST", json: WRITE, isCurrent, throwOnUnknownOutcome: true }]]);
    });

    it("an answer that does not match the contract throws: the outcome stays uncertain, never a false success", async () => {
        apiFetchMock.mockResolvedValueOnce({ origin: { slug: "po-a" } });

        await expect(supplierChangeService.changeSupplier("po-a", WRITE)).rejects.toThrow();
    });
});

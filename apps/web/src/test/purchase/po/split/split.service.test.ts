// T16 (api.md → Endpoints, Split): each service function calls its path with the T6 request, and nothing else.
import { afterEach, describe, expect, it, vi } from "vitest";
import type { RequestSplitDTO, RequestSplitPreviewDTO, ResponseSplitDTO } from "@erp/shared/purchase/po/split/split.schema";

vi.mock("@/lib/api", () => ({ apiFetch: vi.fn() }));

import { apiFetch } from "@/lib/api";
import * as splitService from "@/features/purchase/po/split/split.service";

const apiFetchMock = vi.mocked(apiFetch);
afterEach(() => vi.resetAllMocks());

const KEY = "0b0f1a52-5d0e-4a39-9d3f-0e8f3a9a7c11";
const PREVIEW: RequestSplitPreviewDTO = {
    expected_version: 3,
    kind: "LINES",
    parts: [{ lines: [{ line_slug: "line-a", quantity: 4000 }] }],
    keep: [{ line_slug: "line-a", quantity: 6000 }],
};
const WRITE: RequestSplitDTO = { ...PREVIEW, reason: "Dua pengiriman", idempotency_key: KEY };
const WRITE_RESPONSE: ResponseSplitDTO = { origin: { slug: "po-a", version: 4, line_count: 1 }, created: [{ slug: "po-b", version: 1, line_count: 1 }], replayed: false };

describe("split service transport (api.md → Endpoints)", () => {
    it("BR9: the preview is a POST of the split without reason and key, and writes nothing", async () => {
        apiFetchMock.mockResolvedValueOnce({ drafts: [], blockers: [] });

        await splitService.previewSplit("po-a", PREVIEW);

        expect(apiFetchMock.mock.calls).toEqual([["/purchase/po/po-a/split/preview", { method: "POST", json: PREVIEW }]]);
    });

    it("FS: the slug is one encoded path segment in both calls", async () => {
        apiFetchMock.mockResolvedValueOnce({ drafts: [], blockers: [] }).mockResolvedValueOnce(WRITE_RESPONSE);

        await splitService.previewSplit("a/../b?c", PREVIEW);
        await splitService.splitDraft("a/../b?c", WRITE);

        expect(apiFetchMock.mock.calls.map((call) => call[0])).toEqual(["/purchase/po/a%2F..%2Fb%3Fc/split/preview", "/purchase/po/a%2F..%2Fb%3Fc/split"]);
    });

    it("BR18: the write is a POST with the key, the identity guard, and the lost-answer error (FS12)", async () => {
        apiFetchMock.mockResolvedValueOnce(WRITE_RESPONSE);
        const isCurrent = vi.fn(() => true);

        const response = await splitService.splitDraft("po-a", WRITE, isCurrent);

        expect(response).toEqual(WRITE_RESPONSE);
        expect(apiFetchMock.mock.calls).toEqual([["/purchase/po/po-a/split", { method: "POST", json: WRITE, isCurrent, throwOnUnknownOutcome: true }]]);
    });

    it("a split by Priority sends no parts and no keep", async () => {
        apiFetchMock.mockResolvedValueOnce({ drafts: [], blockers: [] });
        const byPriority: RequestSplitPreviewDTO = { expected_version: 3, kind: "PRIORITY" };

        await splitService.previewSplit("po-a", byPriority);

        expect(apiFetchMock.mock.calls).toEqual([["/purchase/po/po-a/split/preview", { method: "POST", json: { expected_version: 3, kind: "PRIORITY" } }]]);
    });

    it("an answer that does not match the contract throws: the outcome stays uncertain, never a false success", async () => {
        apiFetchMock.mockResolvedValueOnce({ origin: { slug: "po-a" }, created: [] });

        await expect(splitService.splitDraft("po-a", WRITE)).rejects.toThrow();
    });
});

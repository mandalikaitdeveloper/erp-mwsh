// T16 (api.md → Endpoints, Merge): each service function calls its path with the T6 request, and nothing else.
import { afterEach, describe, expect, it, vi } from "vitest";
import type { RequestMergeDTO, RequestMergePreviewDTO, ResponseMergeDTO } from "@erp/shared/purchase/po/merge/merge.schema";

vi.mock("@/lib/api", () => ({ apiFetch: vi.fn() }));

import { apiFetch } from "@/lib/api";
import * as mergeService from "@/features/purchase/po/merge/merge.service";

const apiFetchMock = vi.mocked(apiFetch);
afterEach(() => vi.resetAllMocks());

const KEY = "0b0f1a52-5d0e-4a39-9d3f-0e8f3a9a7c11";
const PREVIEW: RequestMergePreviewDTO = { drafts: [{ slug: "po-a", expected_version: 3 }, { slug: "po-b", expected_version: 2 }], main_slug: "po-a" };
const WRITE: RequestMergeDTO = { ...PREVIEW, reason: "Satu supplier", idempotency_key: KEY };
const WRITE_RESPONSE: ResponseMergeDTO = { main: { slug: "po-a", version: 4, line_count: 5 }, removed: [{ slug: "po-b", po_label: "DPO-002" }], replayed: false };

describe("merge service transport (api.md → Endpoints)", () => {
    it("BR9: the preview is a POST of the drafts and the main draft, and writes nothing", async () => {
        apiFetchMock.mockResolvedValueOnce({ drafts: [], differences: [], result: null, blockers: [] });

        await mergeService.previewMerge(PREVIEW);

        expect(apiFetchMock.mock.calls).toEqual([["/purchase/po/merge/preview", { method: "POST", json: PREVIEW }]]);
    });

    it("BR18: the write is a POST with the key, the identity guard, and the lost-answer error (FS12)", async () => {
        apiFetchMock.mockResolvedValueOnce(WRITE_RESPONSE);
        const isCurrent = vi.fn(() => true);

        const response = await mergeService.mergeDrafts(WRITE, isCurrent);

        expect(response).toEqual(WRITE_RESPONSE);
        expect(apiFetchMock.mock.calls).toEqual([["/purchase/po/merge", { method: "POST", json: WRITE, isCurrent, throwOnUnknownOutcome: true }]]);
    });

    it("an answer that does not match the contract throws: the outcome stays uncertain, never a false success", async () => {
        apiFetchMock.mockResolvedValueOnce({ main: { slug: "po-a" } });

        await expect(mergeService.mergeDrafts(WRITE)).rejects.toThrow();
    });
});

import { beforeEach, describe, expect, it, vi } from "vitest";

const apiFetch = vi.fn();
vi.mock("@/lib/api", () => ({ apiFetch: (...args: unknown[]) => apiFetch(...args) }));

import * as approvalService from "@/features/purchase/po/recommendation-approval/recommendation-approval.service";
import { recommendationApprovalQueries, RECOMMENDATION_APPROVAL_KEY } from "@/features/purchase/po/recommendation-approval/recommendation-approval.queries";
import { approveResponse, FINGERPRINT, MAKER_ID, UNIT, UNIT_B } from "@/test/forecast/recommendation/fixtures";

const KEY = "8d7c2a0e-3f4b-4de5-a06b-879203a4b5c6";
const units = [
    { mode: "SIGNED" as const, unit: UNIT, fingerprint: FINGERPRINT, maker_sign_off_id: MAKER_ID },
    { mode: "EMPTY" as const, unit: UNIT_B, fingerprint: FINGERPRINT, lifecycle_id: null },
];
const preview = {
    unit_count: 2, work_order_count: 4, merge_po_count: 1, separate_po_count: 2, grouping_required: true, empty_unit_count: 1, skipped: [], min_buy_notes: [],
};

beforeEach(() => {
    apiFetch.mockReset();
});

describe("recommendation approval service", () => {
    it("reads the preview with a POST that sends no key and no grouping", async () => {
        apiFetch.mockResolvedValueOnce(preview);
        expect(await approvalService.preview({ units })).toEqual(preview);
        expect(apiFetch.mock.calls).toEqual([["/purchase/po/recommendation-approval/preview", { method: "POST", json: { units } }]]);
    });

    it("sends the approve with the identity guard and the lost-answer error", async () => {
        apiFetch.mockResolvedValueOnce(approveResponse);
        const isCurrent = () => true;
        const body = { idempotency_key: KEY, grouping: "MERGE" as const, units };
        expect(await approvalService.approve(body, isCurrent)).toEqual(approveResponse);
        expect(apiFetch.mock.calls).toEqual([
            ["/purchase/po/recommendation-approval/approve", { method: "POST", json: body, isCurrent, throwOnUnknownOutcome: true }],
        ]);
    });

    it("refuses an unreadable approve answer", async () => {
        apiFetch.mockResolvedValueOnce({ approved_count: "1" });
        await expect(approvalService.approve({ idempotency_key: KEY, units }, () => true)).rejects.toThrow();
    });
});

describe("recommendation approval queries", () => {
    // S1-R1-F2: a scope that the dialog read before is read again; the cache never answers for an earlier read.
    it("keys the preview by its body under the feature root, with staleTime 0", () => {
        const options = recommendationApprovalQueries.preview({ units });
        expect(options.queryKey).toEqual([RECOMMENDATION_APPROVAL_KEY, "preview", { units }]);
        expect(options.staleTime).toBe(0);
    });
});

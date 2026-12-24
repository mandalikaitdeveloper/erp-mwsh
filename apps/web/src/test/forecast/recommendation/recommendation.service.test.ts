import { beforeEach, describe, expect, it, vi } from "vitest";

const apiFetch = vi.fn();
vi.mock("@/lib/api", () => ({ apiFetch: (...args: unknown[]) => apiFetch(...args) }));

import * as recommendationService from "@/features/forecast/recommendation/recommendation.service";
import {
    APPROVER_ID, confirmEmptyResponse, FINGERPRINT, LIFECYCLE_ID, MAKER_ID, rejectResponse, reviseResponse, submitResponse, UNIT, UNIT_B,
} from "./fixtures";

const isCurrent = () => true;
const KEY = "3e2c7f5b-8a9d-4eaf-b0c1-324d5e6f7081";

beforeEach(() => {
    apiFetch.mockReset();
});

describe("recommendation reads", () => {
    it("reads the unit with the unit triple as search params", async () => {
        apiFetch.mockResolvedValueOnce({});
        await recommendationService.unit(UNIT);
        expect(apiFetch.mock.calls).toEqual([["/forecast/recommendation/unit", { searchParams: UNIT }]]);
    });

    it("reads the Draft PO and history pages of a unit", async () => {
        apiFetch.mockResolvedValue({ items: [], total: 0, page: 1, take: 20 });
        await recommendationService.draftPos({ ...UNIT, page: 2, take: 20 });
        await recommendationService.history({ ...UNIT, page: 1, take: 20 });
        expect(apiFetch.mock.calls).toEqual([
            ["/forecast/recommendation/unit/draft-pos", { searchParams: { ...UNIT, page: 2, take: 20 } }],
            ["/forecast/recommendation/unit/history", { searchParams: { ...UNIT, page: 1, take: 20 } }],
        ]);
    });

    it("sends the Sheet months as a comma list of month-year pairs", async () => {
        apiFetch.mockResolvedValueOnce({ units: [], next_cursor: null, counts: { all: 0, ready: 0, empty: 0, not_ready: 0, done: 0 } });
        await recommendationService.units({ months: [{ month: 12, year: 2026 }, { month: 1, year: 2027 }], filter: "READY", cursor: "c1", limit: 50 });
        expect(apiFetch.mock.calls).toEqual([
            ["/forecast/recommendation/units", { searchParams: { months: "12-2026,1-2027", filter: "READY", cursor: "c1", limit: 50 } }],
        ]);
    });
});

describe("recommendation writes", () => {
    it("sets the Priority without an idempotency key", async () => {
        apiFetch.mockResolvedValueOnce({ updated_count: 1, rows: [{ work_order_id: 7, version: 3 }] });
        const body = { unit: UNIT, rows: [{ work_order_id: 7, expected_version: 2 }], priority: "PRIORITY" as const };
        await recommendationService.setWorkOrderPriority(body);
        expect(apiFetch.mock.calls).toEqual([["/forecast/recommendation/work-orders/priority", { method: "PATCH", json: body }]]);
    });

    it("sends the four signed actions with the identity guard and the lost-answer error", async () => {
        apiFetch
            .mockResolvedValueOnce(submitResponse)
            .mockResolvedValueOnce(reviseResponse)
            .mockResolvedValueOnce(rejectResponse)
            .mockResolvedValueOnce(confirmEmptyResponse);
        const submit = { idempotency_key: KEY, unit: UNIT, fingerprint: FINGERPRINT, lifecycle_id: LIFECYCLE_ID };
        const revise = { idempotency_key: KEY, unit: UNIT, approver_sign_off_id: APPROVER_ID };
        const reject = { idempotency_key: KEY, units: [{ unit: UNIT, fingerprint: FINGERPRINT, maker_sign_off_id: MAKER_ID }], reason: "Qty salah" };
        const confirmEmpty = { idempotency_key: KEY, units: [{ unit: UNIT_B, fingerprint: FINGERPRINT, lifecycle_id: null }] };

        expect(await recommendationService.submit(submit, isCurrent)).toEqual(submitResponse);
        expect(await recommendationService.revise(revise, isCurrent)).toEqual(reviseResponse);
        expect(await recommendationService.reject(reject, isCurrent)).toEqual(rejectResponse);
        expect(await recommendationService.confirmEmpty(confirmEmpty, isCurrent)).toEqual(confirmEmptyResponse);

        const options = (json: unknown) => ({ method: "POST", json, isCurrent, throwOnUnknownOutcome: true });
        expect(apiFetch.mock.calls).toEqual([
            ["/forecast/recommendation/submit", options(submit)],
            ["/forecast/recommendation/revise", options(revise)],
            ["/forecast/recommendation/reject", options(reject)],
            ["/forecast/recommendation/confirm-empty", options(confirmEmpty)],
        ]);
    });

    it("refuses an unreadable signed answer", async () => {
        apiFetch.mockResolvedValueOnce({ stage: "DRAFT" });
        await expect(recommendationService.submit({ idempotency_key: KEY, unit: UNIT, fingerprint: FINGERPRINT, lifecycle_id: null }, isCurrent)).rejects.toThrow();
    });
});

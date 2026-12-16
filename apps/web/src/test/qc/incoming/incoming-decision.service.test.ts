import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/api", async (importOriginal) => {
    const actual = await importOriginal<typeof import("@/lib/api")>();
    return { ...actual, apiFetch: vi.fn() };
});

import { apiFetch, ApiClientError } from "@/lib/api";
import * as incomingDecisionService from "@/features/qc/incoming/incoming-decision.service";
import { KEY_1, wireIncoming } from "../qc.fixtures";

const apiFetchMock = vi.mocked(apiFetch);
afterEach(() => {
    apiFetchMock.mockReset();
});

const decideBody: Parameters<typeof incomingDecisionService.decide>[1] = {
    expected_version: 3,
    idempotency_key: KEY_1,
    decision_items: [{ lot_slug: "lot-1", expected_lot_version: 2, good_qty: 90, reject_qty: 8, reason: "Kemasan rusak", sampling_plan_key: "a".repeat(64) }],
};
// sampling-standard-simplify BR12, BR13: a lot with a chosen version carries its slug and the reason.
const chosenDecideBody: Parameters<typeof incomingDecisionService.decide>[1] = {
    expected_version: 3,
    idempotency_key: KEY_1,
    decision_items: [
        {
            lot_slug: "lot-1", expected_lot_version: 2, good_qty: 80, reject_qty: 0, sampling_plan_key: "b".repeat(64),
            sampling_standard_slug: "kritis-aql-1", sampling_reason: "Bahan kritis untuk produk ekspor",
        },
        { lot_slug: "lot-2", expected_lot_version: 1, good_qty: 50, reject_qty: 0, sampling_plan_key: "c".repeat(64) },
    ],
};
const plan = {
    state: "APPLICABLE", level: "II", lot_min: 501, lot_max: 1200, lot_qty: 1000, is_provisional: false,
    cell_sample_size: 80, cell_ac: 2, sample_size: 80, ac: 2, re: 3, full_inspection: null, plan_key: "b".repeat(64),
    standard: { slug: "kritis-aql-1", version_number: 2, document_code: "", revision: "", name: "Kritis AQL 1,0", is_default: false },
};
const samplingPlans = {
    standard: { slug: "kritis-aql-1", version_number: 2, name: "Kritis AQL 1,0", is_default: false },
    lots: [
        { lot_slug: "lot-1", sampling_plan: plan },
        { lot_slug: "lot-2", sampling_plan: { state: "NOT_APPLICABLE", reason: "UNIT_NOT_PCS", unit: "Kg", plan_key: "d".repeat(64) } },
    ],
};

describe("incomingDecisionService reads", () => {
    it("T16 sampling-plans reads the plans of one chosen version with the guard (AC14)", async () => {
        apiFetchMock.mockResolvedValueOnce(samplingPlans);

        const isCurrent = () => true;
        const res = await incomingDecisionService.samplingPlans("inc/1", "kritis-aql-1", isCurrent);

        expect(apiFetchMock.mock.calls).toEqual([["/qc/incoming/inc%2F1/sampling-plans", { searchParams: { standard: "kritis-aql-1" }, isCurrent }]]);
        expect(res).toEqual(samplingPlans);
    });

    it("T16 sampling-plans refuses an answer outside the contract", async () => {
        apiFetchMock.mockResolvedValueOnce({ ...samplingPlans, lots: [{ lot_slug: "lot-1", sampling_plan: { ...plan, plan_key: undefined } }] });

        await expect(incomingDecisionService.samplingPlans("inc-1", "kritis-aql-1", () => true)).rejects.toMatchObject({ status: 502 });
    });
});

describe("incomingDecisionService mutations", () => {
    const isCurrent = () => true;
    const cases = [
        { name: "T24.1 decide", call: () => incomingDecisionService.decide("inc-1", decideBody, isCurrent), path: "/qc/incoming/inc-1/decisions", method: "POST", body: decideBody },
        { name: "T16 decide with a chosen version", call: () => incomingDecisionService.decide("inc-1", chosenDecideBody, isCurrent), path: "/qc/incoming/inc-1/decisions", method: "POST", body: chosenDecideBody },
    ];

    it.each(cases)("$name sends $method $path with the contract body and parses the response", async ({ call, path, method, body }) => {
        apiFetchMock.mockResolvedValueOnce(wireIncoming);

        const res = await call();

        expect(apiFetchMock).toHaveBeenCalledTimes(1);
        expect(apiFetchMock.mock.calls).toEqual([[path, { method, json: body, isCurrent, throwOnUnknownOutcome: true }]]);
        expect(res.created_at).toBeInstanceOf(Date);
    });

    it.each(cases)("$name throws ApiClientError(502) when the response fails the shared schema", async ({ call }) => {
        apiFetchMock.mockResolvedValueOnce({ ...wireIncoming, status: "UNKNOWN" });

        const error = await call().catch((e: unknown) => e);

        expect(error).toBeInstanceOf(ApiClientError);
        expect(error).toMatchObject({ status: 502 });
    });
});

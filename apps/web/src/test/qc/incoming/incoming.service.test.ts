import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/api", async (importOriginal) => {
    const actual = await importOriginal<typeof import("@/lib/api")>();
    return { ...actual, apiFetch: vi.fn() };
});

import { apiFetch, ApiClientError } from "@/lib/api";
import * as incomingService from "@/features/qc/incoming/incoming.service";
import { KEY_1, wireIncoming, wirePage } from "../qc.fixtures";

const apiFetchMock = vi.mocked(apiFetch);
afterEach(() => {
    apiFetchMock.mockReset();
});

const editBody: Parameters<typeof incomingService.edit>[1] = {
    expected_version: 3,
    idempotency_key: KEY_1,
    sj_number: "SJ-001A",
    items: [{ po_item_slug: "poi-1", sj_qty: 90 }],
};
const receiveBody: Parameters<typeof incomingService.receive>[1] = {
    expected_version: 3,
    expected_po_version: 5,
    idempotency_key: KEY_1,
    received_on: "2026-10-17",
    items: [{ po_item_slug: "poi-1", received_qty: 100, supplier_batch: "B-1" }],
};
const countBody: Parameters<typeof incomingService.count>[1] = {
    expected_version: 3,
    expected_po_version: 5,
    idempotency_key: KEY_1,
    count_items: [{ lot_slug: "lot-1", expected_lot_version: 2, matches_sj: false, actual_qty: 98, reason: "Kurang 2" }],
};
const decideBody: Parameters<typeof incomingService.decide>[1] = {
    expected_version: 3,
    idempotency_key: KEY_1,
    decision_items: [{ lot_slug: "lot-1", expected_lot_version: 2, good_qty: 90, reject_qty: 8, reason: "Kemasan rusak", sampling_plan_key: "a".repeat(64) }],
};
// sampling-standard-simplify BR12, BR13: a lot with a chosen version carries its slug and the reason.
const chosenDecideBody: Parameters<typeof incomingService.decide>[1] = {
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
const correctBody: Parameters<typeof incomingService.correct>[1] = {
    expected_version: 3,
    expected_po_version: 5,
    idempotency_key: KEY_1,
    correction_kind: "COUNT",
    source_event_slug: "cnt-1",
    reason: "Salah hitung",
    count_items: [{ lot_slug: "lot-1", expected_lot_version: 4, matches_sj: false, actual_qty: 28, reason: "Salah hitung" }],
};
const cancelBody: Parameters<typeof incomingService.cancel>[1] = {
    expected_version: 3,
    idempotency_key: KEY_1,
    reason: "SJ batal",
};

describe("incomingService reads", () => {
    it("GETs /qc/incoming with the contract query keys and parses the page", async () => {
        const query = { search: "QCI", status: "QUANTITY_CHECK" as const, po_slug: "po-1", date_from: "2026-10-01", date_to: "2026-10-31", page: 2, take: 50 };
        apiFetchMock.mockResolvedValueOnce(wirePage(wireIncoming, query));

        const res = await incomingService.list(query);

        expect(apiFetchMock).toHaveBeenCalledWith("/qc/incoming", { searchParams: query });
        expect(res.total).toBe(1);
        expect(res.items[0]?.created_at).toBeInstanceOf(Date);
        expect(res.query.date_from).toBe("2026-10-01");
    });

    it("T40.6 passes the guard to apiFetch with the encoded slug and parses dates", async () => {
        apiFetchMock.mockResolvedValueOnce(wireIncoming);

        const isCurrent = () => true;
        const res = await incomingService.detail("inc/1", isCurrent);

        expect(apiFetchMock.mock.calls).toEqual([["/qc/incoming/inc%2F1", { isCurrent }]]);
        expect(res.slug).toBe("inc-1");
        expect(res.updated_at).toBeInstanceOf(Date);
    });

    it("T16 sampling-plans reads the plans of one chosen version with the guard (AC14)", async () => {
        apiFetchMock.mockResolvedValueOnce(samplingPlans);

        const isCurrent = () => true;
        const res = await incomingService.samplingPlans("inc/1", "kritis-aql-1", isCurrent);

        expect(apiFetchMock.mock.calls).toEqual([["/qc/incoming/inc%2F1/sampling-plans", { searchParams: { standard: "kritis-aql-1" }, isCurrent }]]);
        expect(res).toEqual(samplingPlans);
    });

    it("T16 sampling-plans refuses an answer outside the contract", async () => {
        apiFetchMock.mockResolvedValueOnce({ ...samplingPlans, lots: [{ lot_slug: "lot-1", sampling_plan: { ...plan, plan_key: undefined } }] });

        await expect(incomingService.samplingPlans("inc-1", "kritis-aql-1", () => true)).rejects.toMatchObject({ status: 502 });
    });
});

describe("incomingService mutations", () => {
    const isCurrent = () => true;
    const cases = [
        { name: "edit", call: () => incomingService.edit("inc-1", editBody), path: "/qc/incoming/inc-1", method: "PATCH", body: editBody },
        { name: "receive", call: () => incomingService.receive("inc-1", receiveBody), path: "/qc/incoming/inc-1/receive", method: "POST", body: receiveBody },
        { name: "count", call: () => incomingService.count("inc-1", countBody), path: "/qc/incoming/inc-1/counts", method: "POST", body: countBody },
        { name: "T24.1 decide", call: () => incomingService.decide("inc-1", decideBody, isCurrent), path: "/qc/incoming/inc-1/decisions", method: "POST", body: decideBody },
        { name: "T16 decide with a chosen version", call: () => incomingService.decide("inc-1", chosenDecideBody, isCurrent), path: "/qc/incoming/inc-1/decisions", method: "POST", body: chosenDecideBody },
        { name: "correct", call: () => incomingService.correct("inc-1", correctBody), path: "/qc/incoming/inc-1/corrections", method: "POST", body: correctBody },
        { name: "cancel", call: () => incomingService.cancel("inc-1", cancelBody), path: "/qc/incoming/inc-1/cancel", method: "POST", body: cancelBody },
    ];

    it.each(cases)("$name sends $method $path with the contract body and parses the response", async ({ call, path, method, body }) => {
        apiFetchMock.mockResolvedValueOnce(wireIncoming);

        const res = await call();

        expect(apiFetchMock).toHaveBeenCalledTimes(1);
        const outcome = body === decideBody || body === chosenDecideBody ? { isCurrent, throwOnUnknownOutcome: true } : {};
        expect(apiFetchMock.mock.calls).toEqual([[path, { method, json: body, ...outcome }]]);
        expect(res.created_at).toBeInstanceOf(Date);
    });

    it.each(cases)("$name throws ApiClientError(502) when the response fails the shared schema", async ({ call }) => {
        apiFetchMock.mockResolvedValueOnce({ ...wireIncoming, status: "UNKNOWN" });

        const error = await call().catch((e: unknown) => e);

        expect(error).toBeInstanceOf(ApiClientError);
        expect(error).toMatchObject({ status: 502 });
    });
});

describe("incomingService errors", () => {
    it("throws ApiClientError(502) when the list page fails the shared schema", async () => {
        apiFetchMock.mockResolvedValueOnce({ items: [{ slug: "inc-1" }], total: 1, page: 1, take: 25, query: {} });

        await expect(incomingService.list({})).rejects.toMatchObject({ status: 502 });
    });

    it("propagates an API error status unchanged (409 stale version)", async () => {
        apiFetchMock.mockRejectedValueOnce(new ApiClientError(409, "Versi sudah berubah", { code: "STALE_VERSION" }));

        const error = await incomingService.cancel("inc-1", cancelBody).catch((e: unknown) => e);

        expect(error).toBeInstanceOf(ApiClientError);
        expect(error).toMatchObject({ status: 409, body: { code: "STALE_VERSION" } });
    });
});

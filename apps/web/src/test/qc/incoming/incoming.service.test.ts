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

    // BR29, AC35: an item arrival carries the item identity and no RM or FG identity; the detail adds penyerahan[] (BR40).
    it("T23 detail reads the item identity of the incoming item and the lot, and penyerahan[], without an RM or FG field", async () => {
        const item = { id: "7b0e1d2c-3f4a-4b5c-8d6e-9f0a1b2c3d4e", sku: "SHR-10", name: "Shrink 10", type: "RM" };
        const identity = { item, unit: { id: 12, name: "ROLL" }, item_unit_ratio: { n: "500", d: "1" }, item_unit: { id: 3, name: "PCS" }, item_unit_qty: 1500 };
        const lot = {
            slug: "lot-1", lot_code: "LOT-0001", version: 2, supplier_batch: null, receipt_item_slug: "rcp-item-1",
            received_qty: 3, accepted_qty: 3, counted_at: null, good_qty: 3, hold_qty: 0, reject_qty: 0, allocated_good_qty: 0,
            free_good_qty: 3, permanent_issue_qty: 0, outstanding_loan_qty: 0, counts: [], decisions: [], corrections: [], ...identity,
        };
        const penyerahan = {
            slug: "pyr-a", penyerahan_number: null, status: "DRAFT", destination_kind: "RM", destination_warehouse: null,
            line_count: 1, submitted_at: null, submitted_by: null,
        };
        apiFetchMock.mockResolvedValueOnce({
            ...wireIncoming,
            items: [{ slug: "item-1", po_item_slug: "po-item-1", sj_qty: 3, allocated_qty: 0, received_qty: 3, accepted_qty: 3, difference_qty: 0, lots: [lot], ...identity }],
            penyerahan: [penyerahan],
        });

        const res = await incomingService.detail("inc-1", () => true);

        const first = res.items?.[0];
        expect(first).toMatchObject({ item: { sku: "SHR-10" }, unit: { name: "ROLL" }, item_unit: { name: "PCS" }, item_unit_qty: 1500 });
        expect(first?.lots[0]).toMatchObject({ item: { sku: "SHR-10" }, unit: { name: "ROLL" }, item_unit_qty: 1500 });
        expect(first).not.toHaveProperty("rm");
        expect(first?.lots[0]).not.toHaveProperty("paired_fg");
        expect(res.penyerahan).toEqual([{ ...penyerahan, submitted_at: null }]);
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

describe("incomingService receive (multipart)", () => {
    const sjFile = (id: string, name: string) => ({ id, file: new File(["%PDF-1.4"], name, { type: "application/pdf" }) });
    const receiveWithFiles = {
        expected_version: 3,
        expected_po_version: 5,
        idempotency_key: KEY_1,
        received_on: "2026-12-10",
        sj_number: "SJ-01",
        sj_date: "2026-12-08",
        items: [{ po_item_slug: "poi-1", received_qty: 60 }],
    };
    it("AC7: sends one payload part and one sj_files part per file, in order, with no JSON body", async () => {
        apiFetchMock.mockResolvedValueOnce(wireIncoming);
        const sj_files = [sjFile("sel-1", "sj-1.pdf"), sjFile("sel-2", "sj-2.pdf")];

        await incomingService.receive("inc-1", { ...receiveWithFiles, sj_files });

        expect(apiFetchMock).toHaveBeenCalledTimes(1);
        const [url, init] = apiFetchMock.mock.calls[0] ?? [];
        expect(url).toBe("/qc/incoming/inc-1/receive");
        expect(Object.keys(init ?? {}).sort()).toEqual(["formData", "method", "throwOnUnknownOutcome"]);
        expect(init?.method).toBe("POST");
        expect(init?.throwOnUnknownOutcome).toBe(true);
        const form = init?.formData as FormData;
        expect([...form.keys()]).toEqual(["payload", "sj_files", "sj_files"]);
        expect(JSON.parse(form.get("payload") as string)).toEqual(receiveWithFiles);
        expect((form.getAll("sj_files") as File[]).map((file) => file.name)).toEqual(["sj-1.pdf", "sj-2.pdf"]);
    });

    it("AC7: sends only the payload part when the request has no SJ file", async () => {
        apiFetchMock.mockResolvedValueOnce(wireIncoming);

        await incomingService.receive("inc-1", receiveWithFiles);

        const form = apiFetchMock.mock.calls[0]?.[1]?.formData as FormData;
        expect([...form.keys()]).toEqual(["payload"]);
        expect(JSON.parse(form.get("payload") as string)).toEqual(receiveWithFiles);
    });

    it("AC32: sends the QC-changed destination of one row in the payload part, the other row without one", async () => {
        apiFetchMock.mockResolvedValueOnce(wireIncoming);
        const body = {
            ...receiveWithFiles,
            items: [
                { po_item_slug: "poi-1", received_qty: 60, destination_warehouse_slug: "rm-b" },
                { po_item_slug: "poi-2", received_qty: 50 },
            ],
        };

        await incomingService.receive("inc-1", body);

        const form = apiFetchMock.mock.calls[0]?.[1]?.formData as FormData;
        expect(JSON.parse(form.get("payload") as string)).toEqual(body);
        expect(JSON.parse(form.get("payload") as string).items).toEqual([
            { po_item_slug: "poi-1", received_qty: 60, destination_warehouse_slug: "rm-b" },
            { po_item_slug: "poi-2", received_qty: 50 },
        ]);
    });

    it("AC7: throws ApiClientError(502) when the multipart response fails the shared schema", async () => {
        apiFetchMock.mockResolvedValueOnce({ ...wireIncoming, status: "UNKNOWN" });

        const error = await incomingService.receive("inc-1", receiveWithFiles).catch((e: unknown) => e);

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

describe("incomingService destination lookup (FS01-B1)", () => {
    it("FS01-B1: GETs /qc/incoming/destination-warehouses with no search params and parses the RM and FG warehouses", async () => {
        const warehouses = [
            { slug: "gudang-rm-a", name: "Gudang RM A", kind: "RM" },
            { slug: "gudang-fg-a", name: "Gudang FG A", kind: "FG" },
        ];
        apiFetchMock.mockResolvedValueOnce(warehouses);

        const res = await incomingService.destinationWarehouses();

        expect(apiFetchMock.mock.calls).toEqual([["/qc/incoming/destination-warehouses"]]);
        expect(res).toEqual(warehouses);
    });
});

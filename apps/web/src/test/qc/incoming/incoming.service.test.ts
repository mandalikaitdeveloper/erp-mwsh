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

const createPayload: Parameters<typeof incomingService.create>[0]["payload"] = {
    po_slug: "po-1",
    expected_po_version: 5,
    idempotency_key: KEY_1,
    sj_number: "SJ-001",
    sj_date: "2026-10-16",
    qc_warehouse_slug: "wh-qc",
    notes: "Kiriman pertama",
    items: [{ po_item_slug: "poi-1", sj_qty: 100 }],
};
const pdf = (name: string) => new File(["%PDF-1.7"], name, { type: "application/pdf" });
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
    decision_items: [{ lot_slug: "lot-1", expected_lot_version: 2, good_qty: 90, reject_qty: 8, reason: "Kemasan rusak" }],
};
const correctBody: Parameters<typeof incomingService.correct>[1] = {
    expected_version: 3,
    expected_po_version: 5,
    idempotency_key: KEY_1,
    correction_kind: "COUNT",
    source_event_slug: "cnt-1",
    reason: "Salah hitung",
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

    it("GETs /qc/incoming/:slug with an encoded slug and parses dates", async () => {
        apiFetchMock.mockResolvedValueOnce(wireIncoming);

        const res = await incomingService.detail("inc/1");

        expect(apiFetchMock).toHaveBeenCalledWith("/qc/incoming/inc%2F1");
        expect(res.slug).toBe("inc-1");
        expect(res.updated_at).toBeInstanceOf(Date);
    });
});

describe("incomingService mutations", () => {
    const cases = [
        { name: "edit", call: () => incomingService.edit("inc-1", editBody), path: "/qc/incoming/inc-1", method: "PATCH", body: editBody },
        { name: "receive", call: () => incomingService.receive("inc-1", receiveBody), path: "/qc/incoming/inc-1/receive", method: "POST", body: receiveBody },
        { name: "count", call: () => incomingService.count("inc-1", countBody), path: "/qc/incoming/inc-1/counts", method: "POST", body: countBody },
        { name: "decide", call: () => incomingService.decide("inc-1", decideBody), path: "/qc/incoming/inc-1/decisions", method: "POST", body: decideBody },
        { name: "correct", call: () => incomingService.correct("inc-1", correctBody), path: "/qc/incoming/inc-1/corrections", method: "POST", body: correctBody },
        { name: "cancel", call: () => incomingService.cancel("inc-1", cancelBody), path: "/qc/incoming/inc-1/cancel", method: "POST", body: cancelBody },
    ];

    it.each(cases)("$name sends $method $path with the contract body and parses the response", async ({ call, path, method, body }) => {
        apiFetchMock.mockResolvedValueOnce(wireIncoming);

        const res = await call();

        expect(apiFetchMock).toHaveBeenCalledTimes(1);
        expect(apiFetchMock).toHaveBeenCalledWith(path, { method, json: body });
        expect(res.created_at).toBeInstanceOf(Date);
    });

    it.each(cases)("$name throws ApiClientError(502) when the response fails the shared schema", async ({ call }) => {
        apiFetchMock.mockResolvedValueOnce({ ...wireIncoming, status: "UNKNOWN" });

        const error = await call().catch((e: unknown) => e);

        expect(error).toBeInstanceOf(ApiClientError);
        expect(error).toMatchObject({ status: 502 });
    });
});

describe("incomingService.create (multipart)", () => {
    const sjA = pdf("sj-a.pdf");
    const sjB = pdf("sj-b.pdf");
    const packing = pdf("packing.pdf");
    const input = {
        payload: createPayload,
        sj_files: [
            { id: "sel-1", file: sjA },
            { id: "sel-2", file: sjB },
        ],
        packing_list_files: [{ id: "sel-3", file: packing }],
    };

    function sentFormData(): FormData {
        const options = apiFetchMock.mock.calls[0]?.[1];
        if (!(options?.formData instanceof FormData)) throw new Error("create did not send FormData");
        return options.formData;
    }

    it("POSTs one multipart request to /qc/incoming and parses the arrival", async () => {
        apiFetchMock.mockResolvedValueOnce(wireIncoming);

        const res = await incomingService.create(input);

        expect(apiFetchMock.mock.calls).toEqual([["/qc/incoming", { method: "POST", formData: expect.any(FormData) }]]);
        expect(res.created_at).toBeInstanceOf(Date);
    });

    it("sends the payload as one JSON text and each file under its part name", async () => {
        apiFetchMock.mockResolvedValueOnce(wireIncoming);

        await incomingService.create(input);

        const formData = sentFormData();
        expect([...formData.keys()]).toEqual(["payload", "sj_files", "sj_files", "packing_list_files"]);
        expect(JSON.parse(String(formData.get("payload")))).toEqual(createPayload);
        expect(formData.getAll("sj_files")).toEqual([sjA, sjB]);
        expect(formData.getAll("packing_list_files")).toEqual([packing]);
    });

    it("keeps the selection ids out of the request (N5)", async () => {
        apiFetchMock.mockResolvedValueOnce(wireIncoming);

        await incomingService.create(input);

        const formData = sentFormData();
        const texts = [...formData.values()].filter((value): value is string => typeof value === "string");
        expect(texts.join(" ")).not.toContain("sel-");
        expect([...formData.keys()]).not.toContain("id");
    });

    it("sends no packing_list_files part when the area is empty", async () => {
        apiFetchMock.mockResolvedValueOnce(wireIncoming);

        await incomingService.create({ ...input, packing_list_files: [] });

        expect([...sentFormData().keys()]).toEqual(["payload", "sj_files", "sj_files"]);
    });

    it("throws ApiClientError(502) when the response fails the shared schema", async () => {
        apiFetchMock.mockResolvedValueOnce({ ...wireIncoming, status: "UNKNOWN" });

        const error = await incomingService.create(input).catch((e: unknown) => e);

        expect(error).toBeInstanceOf(ApiClientError);
        expect(error).toMatchObject({ status: 502 });
    });

    it("propagates 400 QC_SJ_DOCUMENT_REQUIRED and 413 unchanged", async () => {
        apiFetchMock.mockRejectedValueOnce(new ApiClientError(400, "File Surat Jalan wajib diunggah", { code: "QC_SJ_DOCUMENT_REQUIRED" }));
        apiFetchMock.mockRejectedValueOnce(new ApiClientError(413, "Ukuran file maksimal 50 MB", { code: "DOCUMENT_FILE_TOO_LARGE" }));

        const first = await incomingService.create(input).catch((e: unknown) => e);
        const second = await incomingService.create(input).catch((e: unknown) => e);

        expect(first).toMatchObject({ status: 400, body: { code: "QC_SJ_DOCUMENT_REQUIRED" } });
        expect(second).toMatchObject({ status: 413 });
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

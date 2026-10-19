import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/api", async (importOriginal) => {
    const actual = await importOriginal<typeof import("@/lib/api")>();
    return { ...actual, apiFetch: vi.fn() };
});

import { apiFetch, ApiClientError } from "@/lib/api";
import * as handoverService from "@/features/qc/handover/handover.service";
import { KEY_1, USER_ID, wireHandover, wireHandoverPrintData, wirePage } from "../qc.fixtures";

const apiFetchMock = vi.mocked(apiFetch);
afterEach(() => {
    apiFetchMock.mockReset();
});

const items = [{ lot_slug: "lot-1", expected_lot_version: 2, qty: 40 }];
const createBody: Parameters<typeof handoverService.create>[0] = {
    source_warehouse_slug: "wh-qc",
    destination_warehouse_slug: "wh-rm",
    occurred_on: "2026-10-18",
    idempotency_key: KEY_1,
    items,
};
const editBody: Parameters<typeof handoverService.edit>[1] = {
    expected_version: 4,
    idempotency_key: KEY_1,
    notes: "Revisi jumlah",
    items,
};
const submitBody: Parameters<typeof handoverService.submit>[1] = { expected_version: 4, idempotency_key: KEY_1 };
const decideBody: Parameters<typeof handoverService.approveQc>[1] = { expected_version: 4, expected_revision: 2, idempotency_key: KEY_1 };
const rejectBody: Parameters<typeof handoverService.reject>[1] = {
    expected_version: 4,
    expected_revision: 2,
    idempotency_key: KEY_1,
    reason: "Jumlah tidak sesuai",
};
const receiveBody: Parameters<typeof handoverService.receive>[1] = {
    expected_version: 4,
    expected_revision: 2,
    idempotency_key: KEY_1,
    surrendered_by_user_slug: USER_ID,
};
const cancelBody: Parameters<typeof handoverService.cancel>[1] = { expected_version: 4, idempotency_key: KEY_1, reason: "Batal kirim" };
const reverseBody: Parameters<typeof handoverService.reverse>[1] = {
    expected_version: 4,
    idempotency_key: KEY_1,
    reason: "Salah gudang",
    physical_return_confirmed: true,
};

describe("handoverService reads", () => {
    it("GETs /qc/handover with the contract query keys and parses the page", async () => {
        const query = { status: "PENDING_QC_APPROVAL" as const, pending_stage: "QC" as const, source_warehouse_slug: "wh-qc", page: 1, take: 25 };
        apiFetchMock.mockResolvedValueOnce(wirePage(wireHandover, query));

        const res = await handoverService.list(query);

        expect(apiFetchMock).toHaveBeenCalledWith("/qc/handover", { searchParams: query });
        expect(res.items[0]?.created_at).toBeInstanceOf(Date);
        expect(res.query.pending_stage).toBe("QC");
    });

    it("GETs /qc/handover/:slug with an encoded slug and parses dates", async () => {
        apiFetchMock.mockResolvedValueOnce(wireHandover);

        const res = await handoverService.detail("hdo/1");

        expect(apiFetchMock).toHaveBeenCalledWith("/qc/handover/hdo%2F1");
        expect(res.updated_at).toBeInstanceOf(Date);
    });

    it("GETs /qc/handover/:slug/print-data and parses the five signature positions", async () => {
        apiFetchMock.mockResolvedValueOnce(wireHandoverPrintData);

        const res = await handoverService.printData("hdo-1");

        expect(apiFetchMock).toHaveBeenCalledWith("/qc/handover/hdo-1/print-data");
        expect(res.signatures.map((row) => row.position)).toEqual(["CREATED_BY", "QC_APPROVER", "RM_APPROVER", "SURRENDERED_BY", "RECEIVED_BY"]);
        expect(res.generated_at).toBeInstanceOf(Date);
    });

    it("throws ApiClientError(502) when print data has the signatures in the wrong order", async () => {
        apiFetchMock.mockResolvedValueOnce({ ...wireHandoverPrintData, signatures: [...wireHandoverPrintData.signatures].reverse() });

        await expect(handoverService.printData("hdo-1")).rejects.toMatchObject({ status: 502 });
    });
});

describe("handoverService mutations", () => {
    const cases = [
        { name: "create", call: () => handoverService.create(createBody), path: "/qc/handover", method: "POST", body: createBody },
        { name: "edit", call: () => handoverService.edit("hdo-1", editBody), path: "/qc/handover/hdo-1", method: "PATCH", body: editBody },
        { name: "submit", call: () => handoverService.submit("hdo-1", submitBody), path: "/qc/handover/hdo-1/submit", method: "POST", body: submitBody },
        { name: "approveQc", call: () => handoverService.approveQc("hdo-1", decideBody), path: "/qc/handover/hdo-1/approve-qc", method: "POST", body: decideBody },
        { name: "approveRm", call: () => handoverService.approveRm("hdo-1", decideBody), path: "/qc/handover/hdo-1/approve-rm", method: "POST", body: decideBody },
        { name: "reject", call: () => handoverService.reject("hdo-1", rejectBody), path: "/qc/handover/hdo-1/reject", method: "POST", body: rejectBody },
        { name: "receive", call: () => handoverService.receive("hdo-1", receiveBody), path: "/qc/handover/hdo-1/receive", method: "POST", body: receiveBody },
        { name: "cancel", call: () => handoverService.cancel("hdo-1", cancelBody), path: "/qc/handover/hdo-1/cancel", method: "POST", body: cancelBody },
        { name: "reverse", call: () => handoverService.reverse("hdo-1", reverseBody), path: "/qc/handover/hdo-1/reverse", method: "POST", body: reverseBody },
    ];

    it.each(cases)("$name sends $method $path with the contract body and parses the response", async ({ call, path, method, body }) => {
        apiFetchMock.mockResolvedValueOnce(wireHandover);

        const res = await call();

        expect(apiFetchMock).toHaveBeenCalledTimes(1);
        expect(apiFetchMock).toHaveBeenCalledWith(path, { method, json: body });
        expect(res.created_at).toBeInstanceOf(Date);
    });

    it.each(cases)("$name throws ApiClientError(502) when the response fails the shared schema", async ({ call }) => {
        apiFetchMock.mockResolvedValueOnce({ ...wireHandover, revision: 0 });

        const error = await call().catch((e: unknown) => e);

        expect(error).toBeInstanceOf(ApiClientError);
        expect(error).toMatchObject({ status: 502 });
    });
});

describe("handoverService errors", () => {
    it("throws ApiClientError(502) when the list page fails the shared schema", async () => {
        apiFetchMock.mockResolvedValueOnce({ items: [{ ...wireHandover, status: "OPEN" }], total: 1, page: 1, take: 25, query: {} });

        await expect(handoverService.list({})).rejects.toMatchObject({ status: 502 });
    });

    it("propagates an API error status unchanged (403 wrong approval stage)", async () => {
        apiFetchMock.mockRejectedValueOnce(new ApiClientError(403, "Permission required: qc:handover:approve-rm"));

        const error = await handoverService.reject("hdo-1", rejectBody).catch((e: unknown) => e);

        expect(error).toBeInstanceOf(ApiClientError);
        expect(error).toMatchObject({ status: 403 });
    });
});

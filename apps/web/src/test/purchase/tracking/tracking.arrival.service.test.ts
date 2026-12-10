import { describe, test, expect, vi, beforeEach, type Mock } from "vitest";

vi.mock("@/lib/api", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/lib/api")>()), apiFetch: vi.fn() }));

import { ApiClientError, apiFetch } from "@/lib/api";
import * as trackingService from "@/features/purchase/tracking/tracking.service";
import {
    PURCHASE_TRACKING_ARRIVAL_PACKING_LIST_FILES_FIELD,
    PURCHASE_TRACKING_ARRIVAL_PAYLOAD_FIELD,
    PURCHASE_TRACKING_ARRIVAL_SJ_FILES_FIELD,
} from "@erp/shared/purchase/tracking/tracking.schema";
import { KEY } from "./fixtures";

const apiFetchMock = apiFetch as Mock<typeof apiFetch>;
const calls = () => apiFetchMock.mock.calls;

const body = {
    idempotency_key: KEY,
    expected_revision: 3,
    arrived_on: "2026-11-21",
    destination_warehouse_slug: "rm-a",
    items: [{ po_item_slug: "poi-kt-1", destination_warehouse_slug: "fg-a" }],
    sj_number: "SJ-OASE-0001",
    sj_date: "2026-11-21",
    notes: "Datang pagi",
};

const arrival = (overrides: Record<string, unknown> = {}) => ({
    slug: "ship-a",
    arrived_on: "2026-11-21T00:00:00.000Z",
    shipped_on: "2026-11-21T00:00:00.000Z",
    revision: 4,
    qc_incoming: { slug: "qci-1", code: "QCI-0003", status: "AWAITING_RECEIPT" },
    ...overrides,
});

beforeEach(() => {
    apiFetchMock.mockReset();
});

const pdf = (name: string, content = "%PDF-1.7") => new File([content], name, { type: "application/pdf", lastModified: 1 });
const input = (overrides: Partial<Parameters<typeof trackingService.arrival>[2]> = {}): Parameters<typeof trackingService.arrival>[2] => ({
    payload: body,
    sj_files: [{ id: "sel-sj-1", file: pdf("sj-1.pdf") }],
    packing_list_files: [],
    ...overrides,
});

/** The one multipart body of the single arrival call, as [name, value] entries. */
const sentForm = (): FormData => {
    const options = calls()[0]?.[1];
    if (!options || !(options.formData instanceof FormData)) throw new Error("the arrival call carries no FormData");
    return options.formData;
};

describe("tracking.service arrival", () => {
    test("arrival sends ONE multipart request: payload as JSON text, then sj_files, then packing_list_files", async () => {
        apiFetchMock.mockResolvedValueOnce(arrival());
        const sj = [pdf("sj-1.pdf"), pdf("sj-2.pdf")];
        const packing = [pdf("pl-1.pdf")];
        const result = await trackingService.arrival("po/a b", "ship/a", {
            payload: body,
            sj_files: [{ id: "sel-1", file: sj[0] as File }, { id: "sel-2", file: sj[1] as File }],
            packing_list_files: [{ id: "sel-3", file: packing[0] as File }],
        });
        expect(calls()).toHaveLength(1);
        expect(calls()[0]?.[0]).toBe("/purchase/tracking/po%2Fa%20b/shipments/ship%2Fa/arrival");
        expect(calls()[0]?.[1]).toEqual({ method: "POST", formData: expect.any(FormData), throwOnUnknownOutcome: true });
        expect(calls()[0]?.[1]).not.toHaveProperty("json");
        const form = sentForm();
        expect([...form.keys()]).toEqual(["payload", "sj_files", "sj_files", "packing_list_files"]);
        expect(JSON.parse(form.get("payload") as string)).toEqual(body);
        expect(form.getAll("sj_files")).toEqual(sj);
        expect(form.getAll("packing_list_files")).toEqual(packing);
        expect(result.qc_incoming).toEqual({ slug: "qci-1", code: "QCI-0003", status: "AWAITING_RECEIPT" });
        expect(result.arrived_on).toBeInstanceOf(Date);
        expect(result.revision).toBe(4);
    });

    test("AC30: the payload part carries the RM destination and the Kertas Tester override, and no QC warehouse", async () => {
        apiFetchMock.mockResolvedValueOnce(arrival());
        await trackingService.arrival("po-a", "ship-a", input());
        const sent = JSON.parse(sentForm().get("payload") as string) as Record<string, unknown>;
        expect(sent).toEqual(body);
        expect(sent).toMatchObject({ destination_warehouse_slug: "rm-a", items: [{ po_item_slug: "poi-kt-1", destination_warehouse_slug: "fg-a" }] });
        expect(sent).not.toHaveProperty("qc_warehouse_slug");
    });

    test("the part names are the constants of the shared contract", () => {
        expect([PURCHASE_TRACKING_ARRIVAL_PAYLOAD_FIELD, PURCHASE_TRACKING_ARRIVAL_SJ_FILES_FIELD, PURCHASE_TRACKING_ARRIVAL_PACKING_LIST_FILES_FIELD]).toEqual([
            "payload",
            "sj_files",
            "packing_list_files",
        ]);
    });

    test("the selection id never goes on the wire", async () => {
        apiFetchMock.mockResolvedValueOnce(arrival());
        await trackingService.arrival("po-a", "ship-a", input({ sj_files: [{ id: "sel-secret-1", file: pdf("sj.pdf") }] }));
        const form = sentForm();
        const entries: string[] = [];
        form.forEach((value, name) => entries.push(`${name}=${value instanceof File ? value.name : value}`));
        const everything = entries.join("|");
        expect(everything).not.toContain("sel-secret-1");
        expect(JSON.parse(form.get("payload") as string)).not.toHaveProperty("id");
    });

    test("without a Packing List file the request has no packing_list_files part", async () => {
        apiFetchMock.mockResolvedValueOnce(arrival());
        await trackingService.arrival("po-a", "ship-a", input());
        expect([...sentForm().keys()]).toEqual(["payload", "sj_files"]);
    });

    test("a replayed response keeps the replayed flag", async () => {
        apiFetchMock.mockResolvedValueOnce(arrival({ replayed: true }));
        const result = await trackingService.arrival("po-a", "ship-a", input());
        expect(result.replayed).toBe(true);
    });

    test("a response without the QC incoming becomes a generic API error", async () => {
        const { qc_incoming: _omit, ...broken } = arrival();
        apiFetchMock.mockResolvedValueOnce(broken);
        const error = await trackingService.arrival("po-a", "ship-a", input()).catch((caught: unknown) => caught);
        expect(error).toBeInstanceOf(ApiClientError);
        expect(error).toMatchObject({ status: 500, message: expect.stringContaining("Respons server tidak dapat dibaca") });
    });

    test("an API error from the route reaches the caller unchanged", async () => {
        apiFetchMock.mockRejectedValueOnce(new ApiClientError(409, "Pengiriman sudah tiba"));
        await expect(trackingService.arrival("po-a", "ship-a", input())).rejects.toMatchObject({ status: 409, message: "Pengiriman sudah tiba" });
    });
});

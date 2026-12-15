import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/api", async (importOriginal) => {
    const actual = await importOriginal<typeof import("@/lib/api")>();
    return { ...actual, apiFetch: vi.fn() };
});

import { apiFetch, ApiClientError } from "@/lib/api";
import * as penyerahanService from "@/features/qc/penyerahan/penyerahan.service";
import { KEY_1, wirePenyerahan, wirePenyerahanPage, wirePenyerahanPrint } from "./penyerahan.fixtures";

const apiFetchMock = vi.mocked(apiFetch);
afterEach(() => {
    apiFetchMock.mockReset();
});

describe("penyerahanService reads", () => {
    it("GETs /qc/penyerahan with page, take 50, status, destination_kind, and search, and parses the page", async () => {
        const query = { page: 2, take: 50, status: "POSTED" as const, destination_kind: "RM" as const, search: "QCP" };
        apiFetchMock.mockResolvedValueOnce(wirePenyerahanPage(query));

        const res = await penyerahanService.list(query);

        expect(apiFetchMock.mock.calls).toEqual([["/qc/penyerahan", { searchParams: query }]]);
        expect(res.items[0]?.created_at).toBeInstanceOf(Date);
        expect(res.items[0]?.destination_warehouse?.name).toBe("Gudang RM");
    });

    it("GETs /qc/penyerahan/:slug with an encoded slug and reads the item identity of each line (BR29)", async () => {
        apiFetchMock.mockResolvedValueOnce(wirePenyerahan);

        const res = await penyerahanService.detail("pyr a");

        expect(apiFetchMock.mock.calls).toEqual([["/qc/penyerahan/pyr%20a"]]);
        expect(res.submitted_at).toBeInstanceOf(Date);
        expect(res.lines[0]).toMatchObject({ item: { sku: "SHR-10" }, unit: { name: "ROLL" }, item_unit: { name: "PCS" }, item_unit_qty: 1500 });
        expect(res.lines[0]).not.toHaveProperty("rm");
        expect(res.lines[0]).not.toHaveProperty("fg");
    });

    it("GETs /qc/penyerahan/:slug/print-data and parses the print data", async () => {
        apiFetchMock.mockResolvedValueOnce(wirePenyerahanPrint);

        const res = await penyerahanService.printData("pyr-a");

        expect(apiFetchMock.mock.calls).toEqual([["/qc/penyerahan/pyr-a/print-data"]]);
        expect(res.submitted_at).toBeInstanceOf(Date);
        expect(res.lines[0]).toMatchObject({ lot_code: "LOT-202612-0001", qty: 3, unit: { name: "ROLL" }, item_unit_qty: 1500 });
    });

    it("turns a response that breaks the shared schema into a 502 ApiClientError", async () => {
        apiFetchMock.mockResolvedValueOnce({ slug: "pyr-a" });

        await expect(penyerahanService.detail("pyr-a")).rejects.toMatchObject({ status: 502 });
        apiFetchMock.mockResolvedValueOnce({ items: "x" });
        await expect(penyerahanService.list({})).rejects.toBeInstanceOf(ApiClientError);
    });
});

describe("penyerahanService writes", () => {
    const submitBody = { expected_version: 1, idempotency_key: KEY_1, lines: [{ line_slug: "pyr-line-a", qty: 3 }] };
    const reverseBody = { expected_version: 2, idempotency_key: KEY_1, reason: "Salah serah" };

    it("POSTs the submit to /qc/penyerahan/:slug/submit with the body and parses the posted document", async () => {
        apiFetchMock.mockResolvedValueOnce({ ...wirePenyerahan, replayed: false });

        const res = await penyerahanService.submit("pyr a", submitBody);

        expect(apiFetchMock.mock.calls).toEqual([["/qc/penyerahan/pyr%20a/submit", { method: "POST", json: submitBody }]]);
        expect(res.status).toBe("POSTED");
    });

    it("POSTs the reverse to /qc/penyerahan/:slug/reverse with the body", async () => {
        apiFetchMock.mockResolvedValueOnce({ ...wirePenyerahan, status: "REVERSED", reversed_by: "qc@test.local", reversed_at: "2026-12-15T04:00:00.000Z", reverse_reason: "Salah serah" });

        const res = await penyerahanService.reverse("pyr-a", reverseBody);

        expect(apiFetchMock.mock.calls).toEqual([["/qc/penyerahan/pyr-a/reverse", { method: "POST", json: reverseBody }]]);
        expect(res.status).toBe("REVERSED");
        expect(res.reversed_at).toBeInstanceOf(Date);
    });

    it("lets an API error bubble to the hook", async () => {
        apiFetchMock.mockRejectedValueOnce(new ApiClientError(409, "Gudang utama belum diatur", { code: "WAREHOUSE_MAIN_NOT_SET" }));

        await expect(penyerahanService.submit("pyr-a", submitBody)).rejects.toMatchObject({ status: 409 });
    });
});

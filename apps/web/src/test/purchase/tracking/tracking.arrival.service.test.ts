import { describe, test, expect, vi, beforeEach, type Mock } from "vitest";

vi.mock("@/lib/api", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/lib/api")>()), apiFetch: vi.fn() }));

import { ApiClientError, apiFetch } from "@/lib/api";
import * as trackingService from "@/features/purchase/tracking/tracking.service";
import { KEY } from "./fixtures";

const apiFetchMock = apiFetch as Mock<typeof apiFetch>;
const calls = () => apiFetchMock.mock.calls;

const body = {
    idempotency_key: KEY,
    expected_revision: 3,
    arrived_on: "2026-11-21",
    qc_warehouse_slug: "qc-pusat",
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

describe("tracking.service arrival", () => {
    test("arrival posts the Tandai Tiba body to the shipment arrival route and parses the QC incoming", async () => {
        apiFetchMock.mockResolvedValueOnce(arrival());
        const result = await trackingService.arrival("po/a b", "ship/a", body);
        expect(calls()).toEqual([["/purchase/tracking/po%2Fa%20b/shipments/ship%2Fa/arrival", { method: "POST", json: body }]]);
        expect(result.qc_incoming).toEqual({ slug: "qci-1", code: "QCI-0003", status: "AWAITING_RECEIPT" });
        expect(result.arrived_on).toBeInstanceOf(Date);
        expect(result.revision).toBe(4);
    });

    test("a replayed response keeps the replayed flag", async () => {
        apiFetchMock.mockResolvedValueOnce(arrival({ replayed: true }));
        const result = await trackingService.arrival("po-a", "ship-a", body);
        expect(result.replayed).toBe(true);
    });

    test("a response without the QC incoming becomes a generic API error", async () => {
        const { qc_incoming: _omit, ...broken } = arrival();
        apiFetchMock.mockResolvedValueOnce(broken);
        const error = await trackingService.arrival("po-a", "ship-a", body).catch((caught: unknown) => caught);
        expect(error).toBeInstanceOf(ApiClientError);
        expect(error).toMatchObject({ status: 500, message: expect.stringContaining("Respons server tidak dapat dibaca") });
    });

    test("an API error from the route reaches the caller unchanged", async () => {
        apiFetchMock.mockRejectedValueOnce(new ApiClientError(409, "Pengiriman sudah tiba"));
        await expect(trackingService.arrival("po-a", "ship-a", body)).rejects.toMatchObject({ status: 409, message: "Pengiriman sudah tiba" });
    });
});

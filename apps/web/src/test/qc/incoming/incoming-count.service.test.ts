import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/api", async (importOriginal) => {
    const actual = await importOriginal<typeof import("@/lib/api")>();
    return { ...actual, apiFetch: vi.fn() };
});

import { apiFetch, ApiClientError } from "@/lib/api";
import * as incomingCountService from "@/features/qc/incoming/incoming-count.service";
import { KEY_1, wireIncoming } from "../qc.fixtures";

const apiFetchMock = vi.mocked(apiFetch);
afterEach(() => {
    apiFetchMock.mockReset();
});

const countBody: Parameters<typeof incomingCountService.count>[1] = {
    expected_version: 3,
    expected_po_version: 5,
    idempotency_key: KEY_1,
    count_items: [{ lot_slug: "lot-1", expected_lot_version: 2, matches_sj: false, actual_qty: 98, reason: "Kurang 2" }],
};

describe("incomingCountService", () => {
    const cases = [
        { name: "count", call: () => incomingCountService.count("inc-1", countBody), path: "/qc/incoming/inc-1/counts", method: "POST", body: countBody },
    ];

    it.each(cases)("$name sends $method $path with the contract body and parses the response", async ({ call, path, method, body }) => {
        apiFetchMock.mockResolvedValueOnce(wireIncoming);

        const res = await call();

        expect(apiFetchMock).toHaveBeenCalledTimes(1);
        expect(apiFetchMock.mock.calls).toEqual([[path, { method, json: body }]]);
        expect(res.created_at).toBeInstanceOf(Date);
    });

    it.each(cases)("$name throws ApiClientError(502) when the response fails the shared schema", async ({ call }) => {
        apiFetchMock.mockResolvedValueOnce({ ...wireIncoming, status: "UNKNOWN" });

        const error = await call().catch((e: unknown) => e);

        expect(error).toBeInstanceOf(ApiClientError);
        expect(error).toMatchObject({ status: 502 });
    });
});

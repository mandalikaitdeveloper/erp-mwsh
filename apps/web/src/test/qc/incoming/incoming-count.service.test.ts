import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/api", async (importOriginal) => {
    const actual = await importOriginal<typeof import("@/lib/api")>();
    return { ...actual, apiFetch: vi.fn() };
});

import { apiFetch, ApiClientError } from "@/lib/api";
import { RequestQCIncomingCountCorrectionSchema, RequestQCIncomingCountSchema } from "@erp/shared/qc/incoming/incoming-count.schema";
import * as incomingCountService from "@/features/qc/incoming/incoming-count.service";
import { KEY_1, wireIncoming } from "../qc.fixtures";

const apiFetchMock = vi.mocked(apiFetch);
afterEach(() => {
    apiFetchMock.mockReset();
});

const isCurrent = () => true;
const countBody: Parameters<typeof incomingCountService.count>[1] = {
    expected_version: 3,
    expected_po_version: 5,
    idempotency_key: KEY_1,
    count_items: [{
        lot_slug: "lot-1", expected_lot_version: 2, opened_box_count: 3, findings: [{ line_position: 1, box_count: 1, content_qty: 8 }],
        box_lines: [{ box_content_qty: 10, box_count: 10, has_remainder_box: false }],
    }],
};
const correctionBody: Parameters<typeof incomingCountService.correctCount>[1] = {
    ...countBody, correction_kind: "COUNT", source_event_slug: "count-1", reason: "Salah hitung",
};

describe("incomingCountService", () => {
    const cases = [
        { name: "count", call: () => incomingCountService.count("inc-1", countBody, isCurrent), path: "/qc/incoming/inc-1/counts", body: countBody, schema: RequestQCIncomingCountSchema },
        { name: "correctCount", call: () => incomingCountService.correctCount("inc-1", correctionBody, isCurrent), path: "/qc/incoming/inc-1/corrections", body: correctionBody, schema: RequestQCIncomingCountCorrectionSchema },
    ];

    it.each(cases)("$name posts the contract body to $path, reports a lost answer, and parses the response", async ({ call, path, body, schema }) => {
        apiFetchMock.mockResolvedValueOnce(wireIncoming);

        const res = await call();

        expect(apiFetchMock.mock.calls).toEqual([[path, { method: "POST", json: body, isCurrent, throwOnUnknownOutcome: true }]]);
        expect(schema.safeParse(body).success).toBe(true);
        expect(res.created_at).toBeInstanceOf(Date);
    });

    it.each(cases)("$name throws ApiClientError(502) when the response fails the shared schema", async ({ call }) => {
        apiFetchMock.mockResolvedValueOnce({ ...wireIncoming, status: "UNKNOWN" });

        const error = await call().catch((e: unknown) => e);

        expect(error).toBeInstanceOf(ApiClientError);
        expect(error).toMatchObject({ status: 502 });
    });
});

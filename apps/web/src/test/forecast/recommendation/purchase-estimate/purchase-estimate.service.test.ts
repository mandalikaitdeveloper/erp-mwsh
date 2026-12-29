import { beforeEach, describe, expect, it, vi } from "vitest";

const apiFetch = vi.fn();
vi.mock("@/lib/api", () => ({ apiFetch: (...args: unknown[]) => apiFetch(...args) }));

import * as purchaseEstimateService from "@/features/forecast/recommendation/purchase-estimate/purchase-estimate.service";
import { ESTIMATE_QUERY, estimateResponse } from "./purchase-estimate.fixtures";

beforeEach(() => {
    apiFetch.mockReset();
});

/** The body as the wire carries it: every date is an ISO string, never a `Date`. */
const wire = <T,>(value: T): unknown => JSON.parse(JSON.stringify(value));

describe("purchase estimate service (FQ07)", () => {
    it("calls GET unit/purchase-estimate with kind, key, month, and year only", async () => {
        apiFetch.mockResolvedValueOnce(wire(estimateResponse));
        await purchaseEstimateService.read(ESTIMATE_QUERY);
        expect(apiFetch.mock.calls).toEqual([
            ["/forecast/recommendation/unit/purchase-estimate", { searchParams: { kind: "RM_GROUP", key: "FFO", month: 3, year: 2027 } }],
        ]);
    });

    it("returns the shared DTO with the rate date turned into a Date", async () => {
        const rate = { value: 15500, source: "SNAPSHOT", fetched_at: "2027-03-01T02:00:00.000Z", stale: false };
        const row = {
            work_order_id: 7, item_id: "3e2c7f5b-8a9d-4eaf-b0c1-324d5e6f7081", sku: "RM-A", name: "RM A", quantity: 10, unit_name: "KG",
            allocated_qty: 0, remaining_qty: 10, supplier_name: "Supplier A", unit_price: 2.5, currency: "USD", min_buy: null, estimate: 25, rate, idr_value: 387500,
        };
        apiFetch.mockResolvedValueOnce(wire({ ...estimateResponse, rows: [row] }));
        const read = await purchaseEstimateService.read(ESTIMATE_QUERY);
        expect(read.rows[0]?.rate?.fetched_at).toBeInstanceOf(Date);
        expect(read.rows[0]?.estimate).toBe(25);
    });

    it("lets an API error bubble to the hook", async () => {
        apiFetch.mockRejectedValueOnce(new Error("boom"));
        await expect(purchaseEstimateService.read(ESTIMATE_QUERY)).rejects.toThrow("boom");
    });
});

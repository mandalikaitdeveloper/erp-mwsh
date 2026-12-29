import { beforeEach, describe, expect, it, vi } from "vitest";

const read = vi.fn();
vi.mock("@/features/forecast/recommendation/purchase-estimate/purchase-estimate.service", () => ({ read: (...args: unknown[]) => read(...args) }));

import { RECOMMENDATION_KEY } from "@/features/forecast/recommendation/recommendation.queries";
import { purchaseEstimateQueries } from "@/features/forecast/recommendation/purchase-estimate/purchase-estimate.queries";
import { ESTIMATE_QUERY, estimateResponse } from "./purchase-estimate.fixtures";

beforeEach(() => {
    read.mockReset();
});

describe("purchase estimate query factory", () => {
    it("nests the key under the Recommendation root and holds the four params", () => {
        expect(purchaseEstimateQueries.detail(ESTIMATE_QUERY).queryKey).toEqual([RECOMMENDATION_KEY, "purchase-estimate", ESTIMATE_QUERY]);
    });

    it("splits the key per kind, key, month, and year", () => {
        const base = purchaseEstimateQueries.detail(ESTIMATE_QUERY).queryKey;
        expect(purchaseEstimateQueries.detail({ ...ESTIMATE_QUERY, month: 4 }).queryKey).not.toEqual(base);
        expect(purchaseEstimateQueries.detail({ ...ESTIMATE_QUERY, year: 2028 }).queryKey).not.toEqual(base);
        expect(purchaseEstimateQueries.detail({ ...ESTIMATE_QUERY, key: "FP_LOCAL" }).queryKey).not.toEqual(base);
        expect(purchaseEstimateQueries.detail({ kind: "DISCONTINUE", key: "DISCONTINUE", month: 3, year: 2027 }).queryKey).not.toEqual(base);
    });

    it("stays fresh for 30 seconds", () => {
        expect(purchaseEstimateQueries.detail(ESTIMATE_QUERY).staleTime).toBe(30_000);
    });

    it("reads once through the service with the four params and no page window", async () => {
        read.mockResolvedValueOnce(estimateResponse);
        const options = purchaseEstimateQueries.detail(ESTIMATE_QUERY);
        const queryFn = options.queryFn as () => Promise<unknown>;
        await expect(queryFn()).resolves.toBe(estimateResponse);
        expect(read.mock.calls).toEqual([[ESTIMATE_QUERY]]);
    });
});

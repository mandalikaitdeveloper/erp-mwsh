import { afterEach, describe, expect, it, vi } from "vitest";
import { skipToken } from "@tanstack/react-query";

vi.mock("@/lib/api", () => ({
    apiFetch: vi.fn(),
    apiFetchBlob: vi.fn(),
}));

import { ResponseIssuanceChannelSchema } from "@erp/shared/inventory/issuance/channel/channel.schema";
import { apiFetch } from "@/lib/api";
import { ITEM_ISSUANCE_KEY, itemIssuanceQueries } from "@/features/item/issuance/issuance.queries";

const apiFetchMock = vi.mocked(apiFetch);
const ITEM_ID = "3f2c9a1e-8b7d-4c6a-9e5f-1a2b3c4d5e6f";
const LIST = { page: 1, take: 25, sortBy: "total_qty", sortOrder: "desc" } as const;

afterEach(() => apiFetchMock.mockReset());

describe("item issuance query keys", () => {
    it("nests every key under the root, split by type and params", () => {
        expect(ITEM_ISSUANCE_KEY).toBe("item.issuance");
        expect(itemIssuanceQueries.list("fg", LIST).queryKey).toEqual([ITEM_ISSUANCE_KEY, "fg", "list", LIST]);
        expect(itemIssuanceQueries.list("rm", LIST).queryKey).toEqual([ITEM_ISSUANCE_KEY, "rm", "list", LIST]);
        expect(itemIssuanceQueries.rekap("fg", { ...LIST, year: 2026, month: 10 }).queryKey)
            .toEqual([ITEM_ISSUANCE_KEY, "fg", "rekap", { ...LIST, year: 2026, month: 10 }]);
        expect(itemIssuanceQueries.entry("rm", { item_id: ITEM_ID, year: 2026, month: 10 }).queryKey)
            .toEqual([ITEM_ISSUANCE_KEY, "rm", "entry", { item_id: ITEM_ID, year: 2026, month: 10 }]);
        expect(itemIssuanceQueries.eligibleItems("fg", { search: "G", take: 25 }).queryKey)
            .toEqual([ITEM_ISSUANCE_KEY, "fg", "items", { search: "G", take: 25 }]);
    });

    it("keeps two period ranges in two keys", () => {
        const a = itemIssuanceQueries.list("fg", { ...LIST, start_year: 2026, start_month: 1 }).queryKey;
        const b = itemIssuanceQueries.list("fg", { ...LIST, start_year: 2026, start_month: 2 }).queryKey;
        expect(a).not.toEqual(b);
    });
});

describe("item issuance query gate", () => {
    it("uses skipToken for rekap and entry without params, and sends no request", () => {
        expect(itemIssuanceQueries.rekap("fg", undefined).queryFn).toBe(skipToken);
        expect(itemIssuanceQueries.entry("fg", undefined).queryFn).toBe(skipToken);
        expect(apiFetchMock.mock.calls).toEqual([]);
    });

    it("list query fetches /item/issuance/rm once through the service", async () => {
        apiFetchMock.mockResolvedValueOnce({ items: [], total: 0, page: 1, take: 25 });
        const options = itemIssuanceQueries.list("rm", LIST);
        if (typeof options.queryFn !== "function") throw new Error("list query must have a queryFn");

        // reason: the factory's queryFn reads no QueryFunctionContext field, so an empty context suffices
        await options.queryFn({} as never);

        expect(apiFetchMock.mock.calls).toEqual([["/item/issuance/rm", { searchParams: LIST }]]);
    });
});

describe("item issuance channel lookup query", () => {
    const CHANNEL = ResponseIssuanceChannelSchema.parse({ id: 1, code: "SHOPEE", name: "Shopee", is_active: true, created_at: "2026-11-01T00:00:00.000Z" });

    it("nests the key under the root and splits the active filter from all channels", () => {
        expect(itemIssuanceQueries.channels({ is_active: true }).queryKey).toEqual([ITEM_ISSUANCE_KEY, "channels", { is_active: true }]);
        expect(itemIssuanceQueries.channels().queryKey).toEqual([ITEM_ISSUANCE_KEY, "channels", {}]);
    });

    it("fetches page 1 with take 100 and asks for the next page while the total is larger", async () => {
        apiFetchMock.mockResolvedValueOnce({ items: [CHANNEL], total: 150, page: 1, take: 100 });
        const options = itemIssuanceQueries.channels({ is_active: true });
        if (typeof options.queryFn !== "function") throw new Error("channels query must have a queryFn");

        // reason: the factory's queryFn reads only pageParam of the QueryFunctionContext
        const page = await options.queryFn({ pageParam: 1 } as never);

        expect(apiFetchMock.mock.calls).toEqual([
            ["/inventory/issuance/channels", { searchParams: { is_active: true, page: 1, take: 100 } }],
        ]);
        expect(options.initialPageParam).toBe(1);
        expect(options.getNextPageParam(page, [page], 1, [1])).toBe(2);
        expect(options.getNextPageParam({ ...page, total: 100 }, [page], 1, [1])).toBeUndefined();
    });
});

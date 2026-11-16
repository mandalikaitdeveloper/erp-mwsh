import { describe, expect, it, vi } from "vitest";
import { GENERAL_ITEM_KEY, generalItemQueries } from "@/features/purchase/general-item/general-item.queries";
import * as service from "@/features/purchase/general-item/general-item.service";

vi.mock("@/features/purchase/general-item/general-item.service", () => ({ list: vi.fn(), detail: vi.fn(), suppliers: vi.fn() }));

const query = { page: 1, take: 25, trash: false, sortBy: "updated_at", sortOrder: "desc" } as const;

describe("general item query factory", () => {
    it("nests every key under the feature root", () => {
        expect(GENERAL_ITEM_KEY).toBe("purchase.general-item");
        expect(generalItemQueries.list(query).queryKey).toEqual([GENERAL_ITEM_KEY, query]);
        expect(generalItemQueries.detail("kertas-a4").queryKey).toEqual([GENERAL_ITEM_KEY, "kertas-a4"]);
        expect(generalItemQueries.suppliers("kertas-a4").queryKey).toEqual([GENERAL_ITEM_KEY, "kertas-a4", "suppliers"]);
    });

    it("keeps the trash filter in the list key so Trash and active pages never mix", () => {
        expect(generalItemQueries.list({ ...query, trash: true }).queryKey).not.toEqual(generalItemQueries.list(query).queryKey);
    });

    it("sets no retry (L165)", () => {
        expect("retry" in generalItemQueries.list(query)).toBe(false);
    });

    it("calls the service from the query function", async () => {
        vi.mocked(service.list).mockResolvedValueOnce({ items: [], total: 0, page: 1, take: 25, query });
        const options = generalItemQueries.list(query);
        const fn = options.queryFn;
        if (typeof fn !== "function") throw new Error("queryFn is not a function");
        await fn({} as never);
        expect(vi.mocked(service.list).mock.calls).toEqual([[query]]);
    });
});

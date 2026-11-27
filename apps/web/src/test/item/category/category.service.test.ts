import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/api", () => ({
    apiFetch: vi.fn(),
    apiFetchBlob: vi.fn(),
}));

import { apiFetch } from "@/lib/api";
import * as categoryService from "@/features/item/category/category.service";
import { itemCategoryQueries, ITEM_CATEGORY_KEY } from "@/features/item/category/category.queries";

const apiFetchMock = vi.mocked(apiFetch);

afterEach(() => {
    apiFetchMock.mockReset();
});

describe("categoryService.list", () => {
    it("GETs /item/category once with search and take", async () => {
        apiFetchMock.mockResolvedValueOnce([{ id: 1, slug: "parfum", name: "Parfum" }]);

        const result = await categoryService.list({ search: "par", take: 10 });

        expect(apiFetchMock.mock.calls).toEqual([
            ["/item/category", { searchParams: { search: "par", take: 10 } }],
        ]);
        expect(result).toEqual([{ id: 1, slug: "parfum", name: "Parfum" }]);
    });

    it("omits search when the caller sends none", async () => {
        apiFetchMock.mockResolvedValueOnce([]);

        await categoryService.list();

        expect(apiFetchMock.mock.calls).toEqual([
            ["/item/category", { searchParams: {} }],
        ]);
    });
});

describe("itemCategoryQueries.list", () => {
    it("keys the lookup under the category root and the params", () => {
        const options = itemCategoryQueries.list({ search: "par", take: 10 });

        expect(options.queryKey).toEqual([ITEM_CATEGORY_KEY, { search: "par", take: 10 }]);
        expect(ITEM_CATEGORY_KEY).toBe("item.category");
    });
});

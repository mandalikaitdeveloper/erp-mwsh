import { describe, expect, it, vi } from "vitest";

vi.mock("@/features/forecast/settings/anchor-group.service", () => ({
    list: vi.fn(),
    detail: vi.fn(),
    preview: vi.fn(),
    materials: vi.fn(),
}));

import * as service from "@/features/forecast/settings/anchor-group.service";
import type { QueryFGRecipeDTO } from "@erp/shared/forecast/recipe/recipe.schema";
import {
    ANCHOR_GROUP_KEY,
    anchorGroupQueries,
} from "@/features/forecast/settings/anchor-group.queries";

describe("anchorGroupQueries", () => {
    it("has a stable root key", () => {
        expect(ANCHOR_GROUP_KEY).toBe("forecast.settings.anchor-group");
    });

    it("list queryOptions builds key and invokes service.list", async () => {
        const params = { page: 2, take: 20, search: "kertas" };
        const query = anchorGroupQueries.list(params);
        expect(query.queryKey).toEqual([ANCHOR_GROUP_KEY, "list", params]);
        expect(query.staleTime).toBe(30_000);

        await query.queryFn?.({} as never);
        expect(service.list).toHaveBeenCalledWith(params);
    });

    it("detail queryOptions builds key and invokes service.detail", async () => {
        const query = anchorGroupQueries.detail(42);
        expect(query.queryKey).toEqual([ANCHOR_GROUP_KEY, "detail", 42]);

        await query.queryFn?.({} as never);
        expect(service.detail).toHaveBeenCalledWith(42);
    });

    it("preview queryOptions builds key and invokes service.preview", async () => {
        const params = { month: 11, year: 2026 };
        const query = anchorGroupQueries.preview(9, params);
        expect(query.queryKey).toEqual([ANCHOR_GROUP_KEY, "preview", 9, params]);

        await query.queryFn?.({} as never);
        expect(service.preview).toHaveBeenCalledWith(9, params);
    });

    it("materials queryOptions builds key and invokes service.materials", async () => {
        const params: QueryFGRecipeDTO = { search: "kertas", page: 1, take: 50 };
        const query = anchorGroupQueries.materials(params);
        expect(query.queryKey).toEqual(["forecast.rm.anchor-groups.materials", params]);

        await query.queryFn?.({} as never);
        expect(service.materials).toHaveBeenCalledWith(params);
    });
});

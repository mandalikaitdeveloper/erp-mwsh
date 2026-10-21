import { beforeEach, describe, expect, it, vi, type Mock } from "vitest";

vi.mock("@/lib/api", () => ({ apiFetch: vi.fn() }));

import { apiFetch } from "@/lib/api";
import * as anchorGroupService from "@/features/forecast/settings/anchor-group.service";
import type {
    QueryRmAnchorGroupDTO,
    QueryRmAnchorGroupPreviewDTO,
    RequestRmAnchorGroupDTO,
} from "@erp/shared/forecast/rm/anchor-group.schema";
import type { QueryFGRecipeDTO } from "@erp/shared/forecast/recipe/recipe.schema";

const apiFetchMock = apiFetch as unknown as Mock;

beforeEach(() => {
    apiFetchMock.mockReset();
});

describe("anchorGroupService", () => {
    it("list calls GET /forecast/rm/anchor-groups with searchParams", async () => {
        const query: QueryRmAnchorGroupDTO = { page: 1, take: 20, search: "absorb" };
        apiFetchMock.mockResolvedValueOnce({ items: [], total: 0, page: 1, take: 20, query });

        const result = await anchorGroupService.list(query);
        expect(result).toEqual({ items: [], total: 0, page: 1, take: 20, query });
        expect(apiFetchMock.mock.calls).toEqual([
            ["/forecast/rm/anchor-groups", { searchParams: query }],
        ]);
    });

    it("detail calls GET /forecast/rm/anchor-groups/:id", async () => {
        const mockDetail = { id: 10, name: "Grup 1", is_valid: true, items: [] };
        apiFetchMock.mockResolvedValueOnce(mockDetail);

        const result = await anchorGroupService.detail(10);
        expect(result).toEqual(mockDetail);
        expect(apiFetchMock.mock.calls).toEqual([
            ["/forecast/rm/anchor-groups/10"],
        ]);
    });

    it("create calls POST /forecast/rm/anchor-groups with JSON body", async () => {
        const body: RequestRmAnchorGroupDTO = {
            name: "Grup Baru",
            anchor_rm_slug: "rm-anchor",
            anchor_unit_label: "lembar",
            units_per_pack: 100,
            reference_packs: 10,
            reference_stock_quantity: 1000,
            minimum_order_packs: null,
            members: [{ rm_slug: "rm-member-1", yield_per_anchor_unit: 2 }],
        };
        const mockResponse = { id: 1, ...body, is_valid: true, items: [] };
        apiFetchMock.mockResolvedValueOnce(mockResponse);

        const result = await anchorGroupService.create(body);
        expect(result).toEqual(mockResponse);
        expect(apiFetchMock.mock.calls).toEqual([
            ["/forecast/rm/anchor-groups", { method: "POST", json: body }],
        ]);
    });

    it("update calls PUT /forecast/rm/anchor-groups/:id with JSON body", async () => {
        const body: RequestRmAnchorGroupDTO = {
            name: "Grup Update",
            anchor_rm_slug: "rm-anchor",
            anchor_unit_label: "lembar",
            units_per_pack: 100,
            reference_packs: 10,
            reference_stock_quantity: 1000,
            minimum_order_packs: 20,
            members: [{ rm_slug: "rm-member-1", yield_per_anchor_unit: 2 }],
        };
        const mockResponse = { id: 5, ...body, is_valid: true, items: [] };
        apiFetchMock.mockResolvedValueOnce(mockResponse);

        const result = await anchorGroupService.update(5, body);
        expect(result).toEqual(mockResponse);
        expect(apiFetchMock.mock.calls).toEqual([
            ["/forecast/rm/anchor-groups/5", { method: "PUT", json: body }],
        ]);
    });

    it("remove calls DELETE /forecast/rm/anchor-groups/:id", async () => {
        apiFetchMock.mockResolvedValueOnce(undefined);

        await anchorGroupService.remove(7);
        expect(apiFetchMock.mock.calls).toEqual([
            ["/forecast/rm/anchor-groups/7", { method: "DELETE" }],
        ]);
    });

    it("preview calls GET /forecast/rm/anchor-groups/:id/preview with searchParams", async () => {
        const params: QueryRmAnchorGroupPreviewDTO = { month: 10, year: 2026 };
        const mockPreview = {
            group_id: 3,
            group_name: "Grup 3",
            month: 10,
            year: 2026,
            anchor_unit_label: "lembar",
            members: [],
            anchor: {
                rm_slug: "rm-anchor",
                rm_barcode: null,
                rm_name: "Anchor RM",
                sheets: 100,
                packs: 1,
                stock_unit_need: 50,
            },
        };
        apiFetchMock.mockResolvedValueOnce(mockPreview);

        const result = await anchorGroupService.preview(3, params);
        expect(result).toEqual(mockPreview);
        expect(apiFetchMock.mock.calls).toEqual([
            ["/forecast/rm/anchor-groups/3/preview", { searchParams: params }],
        ]);
    });

    it("materials calls GET /forecast/rm/anchor-groups/lookup/materials with searchParams and parses response", async () => {
        const query: QueryFGRecipeDTO = { search: "rm-test", page: 1, take: 50 };
        const mockLookupResponse = {
            items: [{ slug: "rm-test", name: "RM Test", barcode: "BC-123" }],
            total: 1,
            page: 1,
            take: 50,
            query: { search: "rm-test" },
        };
        apiFetchMock.mockResolvedValueOnce(mockLookupResponse);

        const result = await anchorGroupService.materials(query);
        expect(result.items).toEqual([{ slug: "rm-test", name: "RM Test", barcode: "BC-123" }]);
        expect(apiFetchMock.mock.calls).toEqual([
            [
                "/forecast/rm/anchor-groups/lookup/materials",
                {
                    searchParams: {
                        page: 1,
                        recipe_state: "all",
                        search: "rm-test",
                        sortBy: "updated_at",
                        sortOrder: "desc",
                        take: 50,
                    },
                },
            ],
        ]);
    });
});

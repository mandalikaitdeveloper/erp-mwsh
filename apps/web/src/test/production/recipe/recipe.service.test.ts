import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/api", async () => ({
    ...(await vi.importActual<typeof import("@/lib/api")>("@/lib/api")),
    apiFetch: vi.fn(),
    apiFetchBlob: vi.fn(),
}));

import { ApiClientError, apiFetch, apiFetchBlob } from "@/lib/api";
import * as recipeService from "@/features/production/recipe/recipe.service";
import {
    ResponseProductionRecipeComponentSchema,
    ResponseProductionRecipeDeleteSchema,
    ResponseProductionRecipeListSchema,
    ResponseProductionRecipeLookupListSchema,
    ResponseProductionRecipeSchema,
    PRODUCTION_RECIPE_REPORT_COLUMN_KEYS,
} from "@erp/shared/production/recipe/recipe.schema";

const FG_ID = "11111111-1111-4111-8111-111111111111";
const RM_ID = "22222222-2222-4222-8222-222222222222";

const apiFetchMock = vi.mocked(apiFetch);
const apiFetchBlobMock = vi.mocked(apiFetchBlob);

afterEach(() => vi.clearAllMocks());

// Values the server sends, parsed by their @erp/shared schemas (L275).
const amountUnavailable = { available: false, value: null } as const;
const salesHistory = [7, 8, 9, 10].map((month) => ({ month, year: 2026, amount: { available: true, value: 0 } }));
const recipePayload = {
    item_id: FG_ID,
    sku: "GOR-30",
    name: "Gorgeous 30",
    unit: "PCS",
    status: "ACTIVE",
    description: null,
    line_count: 1,
    lines: [{
        component_item_id: RM_ID,
        component_sku: "KTB-GOR",
        component_name: "Ketubuh",
        component_unit: "GR",
        component_type: "RM",
        quantity: 1.5,
        use_size_calc: false,
        valid: true,
        invalid_reason: null,
    }],
    updated_by: null,
    updated_at: "2026-11-30T08:00:00.000Z",
    version: 3,
};
const period = { start_month: 11, start_year: 2026, horizon: 4 };

describe("production recipe service paths and query strings (api.md)", () => {
    it("lists under /production/recipe with every query key and no path page", async () => {
        apiFetchMock.mockResolvedValueOnce(ResponseProductionRecipeListSchema.parse({ items: [], total: 0, page: 2, take: 50, query: {} }));

        await recipeService.list({
            page: 2, take: 50, recipe_state: "with_recipe", search: "GOR", category_id: 5, size: 30,
            status: "ACTIVE", sortBy: "sku", sortOrder: "asc", ...period,
        });

        expect(apiFetchMock.mock.calls).toEqual([["/production/recipe", { searchParams: {
            page: 2, take: 50, recipe_state: "with_recipe", search: "GOR", category_id: 5, size: 30,
            status: "ACTIVE", sortBy: "sku", sortOrder: "asc", start_month: 11, start_year: 2026, horizon: 4,
        } }]]);
    });

    it("reads one recipe by the FG item id", async () => {
        apiFetchMock.mockResolvedValueOnce(ResponseProductionRecipeSchema.parse(recipePayload));

        await recipeService.detail(FG_ID);

        expect(apiFetchMock.mock.calls).toEqual([[`/production/recipe/${FG_ID}`]]);
    });

    it("saves with PUT, the sent version in the body, and the outcome flag for a lost answer", async () => {
        apiFetchMock.mockResolvedValueOnce(ResponseProductionRecipeSchema.parse(recipePayload));
        const body = { version: 3, description: null, items: [{ component_item_id: RM_ID, quantity: 1.5, use_size_calc: false }] };

        await recipeService.save(FG_ID, body);

        expect(apiFetchMock.mock.calls).toEqual([[`/production/recipe/${FG_ID}`, { method: "PUT", json: body, throwOnUnknownOutcome: true }]]);
    });

    it("saves a line with its unit_id, null for the item unit, and reads the unit fields back (BR37, BR39)", async () => {
        const unitLine = {
            ...recipePayload.lines[0],
            unit_id: 4,
            unit: "PCS KTP",
            quantity_in_item_unit: "0.001437",
            unit_options: [{ unit_id: 1, name: "GR", ratio: { n: "1", d: "1" } }, { unit_id: 4, name: "PCS KTP", ratio: { n: "1", d: "696" } }],
        };
        apiFetchMock.mockResolvedValueOnce(ResponseProductionRecipeSchema.parse({ ...recipePayload, lines: [unitLine] }));
        const body = {
            version: 3,
            description: null,
            items: [
                { component_item_id: RM_ID, quantity: 1, unit_id: 4, use_size_calc: false },
                { component_item_id: RM_ID, quantity: 0.002, unit_id: null, use_size_calc: false },
            ],
        };

        const saved = await recipeService.save(FG_ID, body);

        expect(apiFetchMock.mock.calls).toEqual([[`/production/recipe/${FG_ID}`, { method: "PUT", json: body, throwOnUnknownOutcome: true }]]);
        expect(saved.lines[0]).toMatchObject({ unit_id: 4, unit: "PCS KTP", quantity_in_item_unit: "0.001437" });
        expect(saved.lines[0]?.unit_options?.[1]?.ratio).toEqual({ n: "1", d: "696" });
    });

    it("keeps the lookup unit_options of a component (BR43)", async () => {
        const unitOptions = [{ unit_id: 1, name: "GR", ratio: { n: "1", d: "1" } }, { unit_id: 4, name: "PCS KTP", ratio: { n: "1", d: "696" } }];
        apiFetchMock.mockResolvedValueOnce(ResponseProductionRecipeLookupListSchema.parse({
            items: [{ item_id: RM_ID, sku: "KTB-GOR", name: "Ketubuh", unit: "GR", type: "RM", unit_options: unitOptions }],
            total: 1, page: 1, take: 20,
        }));

        const result = await recipeService.lookupComponents({ take: 20 });

        expect(result.items[0]?.unit_options).toEqual(unitOptions);
    });

    it("deletes the recipe of one item with DELETE", async () => {
        apiFetchMock.mockResolvedValueOnce(ResponseProductionRecipeDeleteSchema.parse({ message: "Resep dihapus" }));

        await recipeService.destroy(FG_ID);

        expect(apiFetchMock.mock.calls).toEqual([[`/production/recipe/${FG_ID}`, { method: "DELETE", throwOnUnknownOutcome: true }]]);
    });

    it("looks up components with search, page, take, and the excluded FG item", async () => {
        apiFetchMock.mockResolvedValueOnce(ResponseProductionRecipeLookupListSchema.parse({ items: [], total: 0, page: 1, take: 20 }));

        await recipeService.lookupComponents({ search: "KTB", page: 1, take: 20, recipe_item_id: FG_ID });

        expect(apiFetchMock.mock.calls).toEqual([["/production/recipe/lookup/components", { searchParams: {
            search: "KTB", page: 1, take: 20, recipe_item_id: FG_ID,
        } }]]);
    });

    it("reads the component detail with the period as query", async () => {
        const unavailableHistory = { history: salesHistory, monthly: amountUnavailable, safety_stock: amountUnavailable };
        apiFetchMock.mockResolvedValueOnce(ResponseProductionRecipeComponentSchema.parse({
            component: { item_id: RM_ID, sku: "KTB-GOR", name: "Ketubuh", unit: "GR", type: "RM", category: "Botol" },
            period,
            stock: amountUnavailable,
            total_requirement: amountUnavailable,
            stock_gap: amountUnavailable,
            affected_fg_count: 0,
            allocations: [],
            totals: unavailableHistory,
            commercial_access: false,
        }));

        await recipeService.componentDetail(RM_ID, period);

        expect(apiFetchMock.mock.calls).toEqual([[`/production/recipe/components/${RM_ID}`, { searchParams: period }]]);
    });

    it("posts the CSV report body with the default columns to /report/csv", async () => {
        apiFetchBlobMock.mockResolvedValueOnce(new Blob(["x"], { type: "text/csv" }));
        const body = { scope: "ALL" as const, query: { recipe_state: "with_recipe" as const }, columns: [...PRODUCTION_RECIPE_REPORT_COLUMN_KEYS] };

        await recipeService.exportCsv(body);

        expect(apiFetchBlobMock.mock.calls).toEqual([["/production/recipe/report/csv", { method: "POST", json: body }]]);
    });

    it("posts the same body to /report/print and reads the table report", async () => {
        apiFetchMock.mockResolvedValueOnce({ title: "Resep (BOM)", columns: [{ key: "fg_sku", label: "FG SKU" }], rows: [], total: 0 });
        const body = { scope: "SELECTED" as const, selected_ids: [FG_ID], columns: [...PRODUCTION_RECIPE_REPORT_COLUMN_KEYS] };

        await recipeService.report(body);

        expect(apiFetchMock.mock.calls).toEqual([["/production/recipe/report/print", { method: "POST", json: body }]]);
    });

    it("lets the 409 STALE_VERSION error reach the caller unchanged", async () => {
        const stale = new ApiClientError(409, "Resep sudah diubah", { code: "STALE_VERSION" });
        apiFetchMock.mockRejectedValueOnce(stale);
        const body = { version: 2, items: [{ component_item_id: RM_ID, quantity: 1, use_size_calc: false }] };

        await expect(recipeService.save(FG_ID, body)).rejects.toBe(stale);
    });
});

import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/api", () => ({ apiFetch: vi.fn() }));

import { apiFetch } from "@/lib/api";
import * as projectionService from "@/features/prodev/projection.service";
import * as optionService from "@/features/prodev/option.service";

const apiFetchMock = vi.mocked(apiFetch);
const ID = "0b9e4a52-1f0c-4a6e-8b7e-2f5d3c1a9e10";
const GROUP_ID = "5a1c7d3e-9b2f-4e8a-a6d4-3c0f1b2e7a99";
const ADOPT_ID = "5c2f7a10-3d4e-4b6f-9a1c-7e8d9f0a1b2c";
const ITEM_A = "11111111-1111-4111-8111-111111111111";
const ITEM_REF = "22222222-2222-4222-8222-222222222222";
const ITEM_KA = "33333333-3333-4333-8333-333333333333";

afterEach(() => vi.clearAllMocks());

describe("prodev projection service transport", () => {
    it("sends the exact path, method, and payload for each projection endpoint", async () => {
        apiFetchMock.mockResolvedValue(null);
        const create = {
            group: { mode: "NEW" as const, name: "Grup Baru", abbreviation: "GB", gender: "UNISEX" as const },
            reference_group_id: GROUP_ID,
            launch_month: 2,
            launch_year: 2027,
            horizon: 3,
            members: [
                { item_id: ITEM_A, reference_item_id: ITEM_REF, bom: [] },
                {
                    sku: "PW110E-GB",
                    reference_item_id: ITEM_REF,
                    bom: [{ component_item_id: ITEM_KA, quantity: 1, unit_id: 4, use_size_calc: false }],
                },
            ],
        };

        await projectionService.list({ page: 1, take: 20, sortBy: "created_at", sortOrder: "desc", status: "OPEN", search: "baru" });
        await projectionService.detail(ID);
        await projectionService.create(create);
        await projectionService.update(ID, { ...create, version: 4 });
        await projectionService.remove(ID);
        await projectionService.sales(ID);
        await projectionService.bom(ID);
        await projectionService.run(ID, { model_used: "AUTO" });
        await projectionService.forecast(ID);
        await projectionService.adjustForecast(ID, { item_id: ITEM_A, month: 2, year: 2027, final_forecast: 120, version: 1 });
        await projectionService.finish(ID);

        expect(apiFetchMock.mock.calls).toEqual([
            ["/prodev/projections", { searchParams: { page: 1, take: 20, sortBy: "created_at", sortOrder: "desc", status: "OPEN", search: "baru" } }],
            [`/prodev/projections/${ID}`],
            ["/prodev/projections", { method: "POST", json: create }],
            [`/prodev/projections/${ID}`, { method: "PUT", json: { ...create, version: 4 } }],
            [`/prodev/projections/${ID}`, { method: "DELETE" }],
            [`/prodev/projections/${ID}/sales`],
            [`/prodev/projections/${ID}/bom`],
            [`/prodev/projections/${ID}/run`, { method: "POST", json: { model_used: "AUTO" } }],
            [`/prodev/projections/${ID}/forecast`],
            [
                `/prodev/projections/${ID}/forecast`,
                { method: "PATCH", json: { item_id: ITEM_A, month: 2, year: 2027, final_forecast: 120, version: 1 } },
            ],
            [`/prodev/projections/${ID}/finish`, { method: "POST" }],
        ]);
    });

    it("sends the recommendation list, corrections, and Work Order calls with the contract bodies", async () => {
        apiFetchMock.mockResolvedValue(null);
        const corrections = { rows: [{ item_id: ITEM_KA, quantity: 10, reason: null, version: 0 }] };
        const upsert = {
            idempotency_key: "7d6f6a3e-4f9b-4c1d-9a2e-0d4b6c8e1f23",
            rows: [{ item_id: ITEM_KA, month: 3, year: 2027, quantity: 5, expected_work_order_id: null, expected_version: null }],
        };
        const discard = { rows: [{ work_order_id: 9, expected_version: 2 }] };

        await projectionService.recommendation(ID, { page: 2, take: 20, search: "rm" });
        await projectionService.saveCorrections(ID, corrections);
        await projectionService.upsertWorkOrders(ID, upsert);
        await projectionService.discardWorkOrders(ID, discard);

        expect(apiFetchMock.mock.calls).toEqual([
            [`/prodev/projections/${ID}/recommendation`, { searchParams: { page: 2, take: 20, search: "rm" } }],
            [`/prodev/projections/${ID}/recommendation/corrections`, { method: "PUT", json: corrections }],
            [`/prodev/projections/${ID}/work-orders`, { method: "POST", json: upsert }],
            [`/prodev/projections/${ID}/work-orders`, { method: "DELETE", json: discard }],
        ]);
    });
});

describe("prodev option service transport", () => {
    it("sends the exact path and searchParams for each option endpoint", async () => {
        apiFetchMock.mockResolvedValue(null);

        await optionService.fgOptions({ page: 1, take: 20, reference_group_id: GROUP_ID, abbreviation: "MAG", adopt_group_id: ADOPT_ID });
        await optionService.adoptableGroups({ page: 1, take: 20, search: "mag" });
        await optionService.referenceGroups({ page: 1, take: 20, search: "act" });
        await optionService.referenceMembers(GROUP_ID, { page: 1, take: 100 });
        await optionService.referenceRecipe(ITEM_REF);
        await optionService.componentOptions({ page: 1, take: 20, search: "musk" });

        expect(apiFetchMock.mock.calls).toEqual([
            [
                "/prodev/fg-options",
                { searchParams: { page: 1, take: 20, reference_group_id: GROUP_ID, abbreviation: "MAG", adopt_group_id: ADOPT_ID } },
            ],
            ["/prodev/adoptable-groups", { searchParams: { page: 1, take: 20, search: "mag" } }],
            ["/prodev/reference-groups", { searchParams: { page: 1, take: 20, search: "act" } }],
            [`/prodev/reference-groups/${GROUP_ID}/members`, { searchParams: { page: 1, take: 100 } }],
            [`/prodev/reference-items/${ITEM_REF}/recipe`],
            ["/prodev/component-options", { searchParams: { page: 1, take: 20, search: "musk" } }],
        ]);
    });

    it("encodes the item id path segment of the reference recipe", async () => {
        apiFetchMock.mockResolvedValue(null);

        await optionService.referenceRecipe("a b/c");

        expect(apiFetchMock.mock.calls).toEqual([["/prodev/reference-items/a%20b%2Fc/recipe"]]);
    });
});

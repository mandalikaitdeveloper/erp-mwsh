import { afterEach, expect, it, vi } from "vitest";
vi.mock("@/lib/api", () => ({ apiFetch: vi.fn() }));
import { apiFetch } from "@/lib/api";
import * as service from "@/features/master/unit-conversion/unit-conversion.service";

afterEach(() => vi.clearAllMocks());

it("sends each conversion request to its endpoint", async () => {
    const body = { name: "Absorb", base_unit_id: 1, levels: [] };
    const convert = { quantity: 1, from_unit_id: 1, to_unit_id: 2 };
    await service.list({ search: "absorb", page: 1, take: 20 });
    await service.detail(7);
    await service.convert(7, convert);
    await service.create(body);
    await service.update(7, { ...body, version: 1 });
    await service.deleteUnitConversion(7);
    expect(vi.mocked(apiFetch).mock.calls).toEqual([
        ["/master/unit-conversion", { searchParams: { search: "absorb", page: 1, take: 20 } }],
        ["/master/unit-conversion/7"],
        ["/master/unit-conversion/7/convert", { searchParams: convert }],
        ["/master/unit-conversion", { method: "POST", json: body }],
        ["/master/unit-conversion/7", { method: "PUT", json: { ...body, version: 1 } }],
        ["/master/unit-conversion/7", { method: "DELETE" }],
    ]);
});

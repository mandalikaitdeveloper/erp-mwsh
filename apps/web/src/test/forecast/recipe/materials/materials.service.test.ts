import { describe, expect, it, vi } from "vitest";
vi.mock("@/lib/api", () => ({ apiFetch: vi.fn() }));
import { apiFetch } from "@/lib/api";
import * as materialService from "@/features/forecast/recipe/materials/materials.service";

describe("material BOM transport", () => {
  it("accepts a restricted zero-demand response without adding commercial data", async () => {
    const response = { material: { slug: "rm-a", barcode: null, name: "RM A", unit: null }, period: { start_month: 10, start_year: 2026, horizon: 1 }, stock: 0, total_requirement: 0, stock_gap: 0, complete: true, affected_fg_count: 0, allocations: [], commercial_access: false, totals: { history: [], monthly: [], safety_stock: { value: 0, complete: true } } };
    vi.mocked(apiFetch).mockResolvedValueOnce(response);
    expect(await materialService.detail("rm-a", response.period)).toEqual(response);
    vi.mocked(apiFetch).mockResolvedValueOnce({ ...response, commercial: { price: 60 } });
    await expect(materialService.detail("rm-a", response.period)).rejects.toThrow();
  });
  it("encodes slug, forwards period, and rejects invalid responses", async () => {
    vi.mocked(apiFetch).mockResolvedValueOnce({});
    const period = { start_month: 12, start_year: 2026, horizon: 2 };
    await expect(materialService.detail("rm/a ?", period)).rejects.toThrow();
    expect(apiFetch).toHaveBeenCalledWith("/forecast/recipe/materials/rm%2Fa%20%3F", { searchParams: period });
  });
});

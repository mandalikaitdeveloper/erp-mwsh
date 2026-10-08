import { afterEach, expect, it, vi } from "vitest";
vi.mock("@/lib/api", async (original) => ({ ...await original<typeof import("@/lib/api")>(), apiFetch: vi.fn() }));
import { apiFetch, ApiClientError } from "@/lib/api";
import { detail, summary } from "@/features/outlet/safety-stock/safety-stock.service";
import { normalizeSafetyStockSearch } from "@/features/outlet/safety-stock/safety-stock-state";
import { DEFAULT_SAFETY_STOCK_PREFS } from "@/features/outlet/safety-stock/safety-stock-preferences";

const query = normalizeSafetyStockSearch({ month: "11", year: "2026", status: "ACTIVE,DISCONTINUE", category_slug: "food,drink" }, DEFAULT_SAFETY_STOCK_PREFS);
const echo = { month: 11, year: 2026, service_level: 80, status: ["ACTIVE", "DISCONTINUE"], category_slug: ["food", "drink"], include_others: true, page: 1, take: 50, order: "asc" };
const payload = {
    month: 11, year: 2026, service_level: 80, z_value: 0.8416212335729143,
    weeks: [0, 1, 2, 3].map((index) => ({ start: `2026-11-${String(2 + index * 7).padStart(2, "0")}`, end: `2026-11-${String(8 + index * 7).padStart(2, "0")}`, incomplete: false })),
    revisions: [{ period: "2026-11", revision: "a".repeat(64) }], has_data: true, data: [], total: 0, page: 1, take: 50,
    reconciliation: { calendar_month_sales: 0, counted_week_sales: 0, delta: 0 }, excluded_unknown_products: 0, excluded_unknown_outlets: 0, query: echo,
};
afterEach(() => vi.mocked(apiFetch).mockReset());

it("maps list filters to comma-separated wire parameters and validates the echoed query", async () => {
    vi.mocked(apiFetch).mockResolvedValue(payload);
    const result = await detail(query);
    expect(result.has_data).toBe(true);
    expect(apiFetch).toHaveBeenCalledWith("/outlet/sales/safety-stock", expect.objectContaining({
        searchParams: expect.objectContaining({ month: "11", year: "2026", status: "ACTIVE,DISCONTINUE", category_slug: "food,drink", include_others: "true" }),
        cache: "no-store",
    }));
});

it("rejects a payload whose echoed filters do not match the request", async () => {
    vi.mocked(apiFetch).mockResolvedValue({ ...payload, query: { ...echo, service_level: 95 } });
    await expect(detail(query)).rejects.toMatchObject({ status: 502 });
    vi.mocked(apiFetch).mockResolvedValue({ ...payload, query: { ...echo, status: ["ACTIVE"] } });
    await expect(detail(query)).rejects.toMatchObject({ status: 502 });
});

it("summary requests never send the outlet filter, and accepts an echo that drops it", async () => {
    const withOutlet = normalizeSafetyStockSearch({ month: "11", year: "2026", outlet_code: "A" }, DEFAULT_SAFETY_STOCK_PREFS);
    vi.mocked(apiFetch).mockResolvedValue({ ...payload, data: [], query: { ...echo, status: ["ACTIVE", "FAVOURITE"], category_slug: undefined, outlet_code: undefined } });
    await summary(withOutlet);
    const call = vi.mocked(apiFetch).mock.calls.at(-1)!;
    expect(call[0]).toBe("/outlet/sales/safety-stock/summary");
    expect(call[1]).toMatchObject({ searchParams: expect.not.objectContaining({ outlet_code: expect.anything() }) });
});

it("preserves HTTP errors", async () => {
    const error = new ApiClientError(403, "Tidak diizinkan");
    vi.mocked(apiFetch).mockRejectedValue(error);
    await expect(detail(query)).rejects.toBe(error);
});

it("a sort key that belongs to the summary endpoint is accepted on detail without a false 502", async () => {
    const sorted = normalizeSafetyStockSearch({ month: "11", year: "2026", sortBy: "sales_to_stock_ratio" }, DEFAULT_SAFETY_STOCK_PREFS);
    const requestEcho = { month: 11, year: 2026, service_level: 80, status: ["ACTIVE", "FAVOURITE"], include_others: true, page: 1, take: 50, order: "asc" };
    vi.mocked(apiFetch).mockResolvedValue({ ...payload, data: [], query: requestEcho });
    await expect(detail(sorted)).resolves.toMatchObject({ has_data: true });
});

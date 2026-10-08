import { afterEach, expect, it, vi } from "vitest";
vi.mock("@/lib/api", async (original) => ({ ...await original<typeof import("@/lib/api")>(), apiFetch: vi.fn() }));
import { apiFetch, ApiClientError } from "@/lib/api";
import { grid } from "@/features/outlet/view/view.service";
const query = { month: 4, year: 2026, page: 1, take: 25 };
const payload = { kind: "SALES", ...query, query, has_data: false, revision: null, columns: [], rows: [], total: 0, page_column_totals: {}, filtered_total_quantity: 0, outlet_options: [], product_options: [] };
afterEach(() => vi.mocked(apiFetch).mockReset());
it.each(["SALES", "BARDAT"] as const)("maps %s GET query and validates snapshot", async (kind) => {
    vi.mocked(apiFetch).mockResolvedValue({ ...payload, kind });
    expect(await grid(kind, query)).toEqual({ ...payload, kind });
    expect(apiFetch).toHaveBeenCalledWith(`/outlet/${kind.toLowerCase()}/grid`, { searchParams: query, cache: "no-store" });
});
it("rejects malformed, wrong-kind and wrong-query payloads", async () => {
    for (const value of [{}, { ...payload, kind: "BARDAT" }, { ...payload, month: 5, query: { ...query, month: 5 } }, { ...payload, page: 2, query: { ...query, page: 2 } }]) {
        vi.mocked(apiFetch).mockResolvedValue(value);
        await expect(grid("SALES", query)).rejects.toMatchObject({ status: 502 });
    }
});
it("preserves HTTP errors", async () => {
    const error = new ApiClientError(403, "Tidak diizinkan");
    vi.mocked(apiFetch).mockRejectedValue(error);
    await expect(grid("SALES", query)).rejects.toBe(error);
});

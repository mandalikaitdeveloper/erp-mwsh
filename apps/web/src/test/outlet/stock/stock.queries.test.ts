import { expect, it, vi } from "vitest";
vi.mock("@/features/outlet/stock/stock.service", () => ({ list: vi.fn(), detail: vi.fn() }));
import { outletStockQueries } from "@/features/outlet/stock/stock.queries";

it("query keys isolate account, slug and every filter", () => {
    const q = { include_zero: false, page: 1, take: 25, sortBy: "code" as const, sortOrder: "asc" as const };
    const a = outletStockQueries.detail("acc-a", "toko-a", q);
    expect(a.queryKey).not.toEqual(outletStockQueries.detail("acc-b", "toko-a", q).queryKey);
    expect(a.queryKey).not.toEqual(outletStockQueries.detail("acc-a", "toko-b", q).queryKey);
    expect(a.queryKey).not.toEqual(outletStockQueries.detail("acc-a", "toko-a", { ...q, period_month: "2026-09" }).queryKey);
    const s = { page: 1, take: 25, sortBy: "code" as const, sortOrder: "asc" as const };
    expect(outletStockQueries.list("acc-a", s).queryKey).not.toEqual(outletStockQueries.list("acc-a", { ...s, period_month: "2026-09" }).queryKey);
    expect(outletStockQueries.list("acc-a", s).queryKey[0]).toBe("outlet-stock");
});

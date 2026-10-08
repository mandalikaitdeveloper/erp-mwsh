import { expect, it, vi } from "vitest";
vi.mock("@/features/outlet/view/view.service", () => ({ grid: vi.fn() }));
import { viewQueries } from "@/features/outlet/view/view.queries";
it("query keys isolate account/kind/filter and refresh stale snapshots", () => {
    const query = { month: 4, year: 2026, page: 1, take: 25 };
    const a = viewQueries.grid("account-a", "SALES", query);
    expect(a.queryKey).not.toEqual(viewQueries.grid("account-b", "SALES", query).queryKey);
    expect(a.queryKey).not.toEqual(viewQueries.grid("account-a", "BARDAT", query).queryKey);
    expect(a.queryKey).not.toEqual(viewQueries.grid("account-a", "SALES", { ...query, month: 5 }).queryKey);
    expect(a.staleTime).toBe(0);
    expect(a.refetchOnMount).toBe("always");
    expect(a.refetchOnWindowFocus).toBe("always");
});

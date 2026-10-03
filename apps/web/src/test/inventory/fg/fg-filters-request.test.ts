import { afterEach, describe, expect, it, vi } from "vitest";
import { QueryClient } from "@tanstack/react-query";
import { apiFetch, apiFetchBlob } from "@/lib/api";
import { inventoryFgQueries } from "@/features/inventory/fg/fg.queries";
import { exportCsv, exportRows } from "@/features/inventory/fg/fg.service";

vi.mock("@/lib/api", () => ({ apiFetch: vi.fn(), apiFetchBlob: vi.fn() }));
const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
afterEach(() => { client.clear(); vi.resetAllMocks(); });

describe("FG filter query request", () => {
    it("forwards slug and numeric size with combined list filters to the request", async () => {
        vi.mocked(apiFetch).mockResolvedValueOnce({ items: [], total: 0, page: 1, take: 25 });
        const params = { category_slug: "parfum", size: 50, gender: "MEN" as const, status: "ACTIVE" as const, search: "rose", page: 1, take: 25 };
        const query = inventoryFgQueries.list(params);
        await client.fetchQuery(query);
        expect(apiFetch).toHaveBeenCalledExactlyOnceWith("/inventory/fg", {
            searchParams: expect.objectContaining(params),
        });
    });
    it("forwards slug and size to CSV export without pagination", async () => {
        vi.mocked(apiFetchBlob).mockResolvedValueOnce(new Blob());
        await exportCsv({ category_slug: "parfum", size: 50, gender: "MEN", status: "ACTIVE", search: "rose", page: 3, take: 25 });
        expect(apiFetchBlob).toHaveBeenCalledExactlyOnceWith("/inventory/fg/export", {
            searchParams: expect.objectContaining({ category_slug: "parfum", size: 50, gender: "MEN", status: "ACTIVE", search: "rose", page: undefined, take: undefined }),
            headers: { Accept: "text/csv" },
        });
    });
    it("forwards slug and size to print export rows without pagination", async () => {
        vi.mocked(apiFetch).mockResolvedValueOnce({ columns: [], rows: [] });
        await exportRows({ category_slug: "parfum", size: 50, gender: "MEN", status: "ACTIVE", search: "rose", page: 3, take: 25 });
        expect(apiFetch).toHaveBeenCalledExactlyOnceWith("/inventory/fg/export/print", {
            searchParams: expect.objectContaining({ category_slug: "parfum", size: 50, gender: "MEN", status: "ACTIVE", search: "rose", page: undefined, take: undefined }),
        });
    });
});

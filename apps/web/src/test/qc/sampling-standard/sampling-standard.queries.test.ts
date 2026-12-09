import { beforeEach, expect, it, vi } from "vitest";
import { QueryClient } from "@tanstack/react-query";
import { samplingStandardKeys as keys, samplingStandardQueries as queries } from "@/features/qc/sampling-standard/sampling-standard.queries";

const service = vi.hoisted(() => ({ list: vi.fn(), detail: vi.fn(), isoMatrix: vi.fn() }));
vi.mock("@/features/qc/sampling-standard/sampling-standard.service", () => service);

let client: QueryClient;
beforeEach(() => {
    client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    service.list.mockReset().mockResolvedValue({ items: [] });
    service.detail.mockReset().mockResolvedValue({ slug: "a" });
    service.isoMatrix.mockReset().mockResolvedValue({ aql: 1, ranges: [] });
});

it("T19.2 list caches each page separately for 30 seconds", async () => {
    const first = queries.list({ page: 1 });
    const second = queries.list({ page: 2 });
    expect(first.staleTime).toBe(30_000);
    expect(first.queryKey).not.toEqual(second.queryKey);
    await client.query(first);
    await client.query(second);
    expect(service.list.mock.calls).toEqual([[{ page: 1, take: 25 }], [{ page: 2, take: 25 }]]);
});

it("T19.2 list defaults to page 1 and take 25", async () => {
    await client.query(queries.list());
    expect(service.list.mock.calls).toEqual([[{ page: 1, take: 25 }]]);
});

it("T19.2 list uses the size and status from the URL", async () => {
    const query = { page: 2, take: 500, status: "PUBLISHED" as const };
    await client.query(queries.list(query));
    expect(service.list.mock.calls).toEqual([[query]]);
});

it("T16 list keys each name search apart", async () => {
    const kritis = queries.list({ status: "PUBLISHED", search: "kritis" });
    expect(kritis.queryKey).not.toEqual(queries.list({ status: "PUBLISHED", search: "umum" }).queryKey);
    await client.query(kritis);
    expect(service.list.mock.calls).toEqual([[{ status: "PUBLISHED", search: "kritis", page: 1, take: 25 }]]);
});

it("T19.2 draft probe asks for only the first draft", async () => {
    await client.query(queries.draftProbe());
    expect(service.list.mock.calls).toEqual([[{ status: "DRAFT", take: 1 }]]);
});

it("T19.2 detail reads the version by its own cache key", async () => {
    expect(queries.detail("a").queryKey).not.toEqual(queries.detail("b").queryKey);
    await client.query(queries.detail("a"));
    expect(service.detail.mock.calls).toEqual([["a"]]);
});

it("T16 iso-matrix keys each AQL value apart under the feature root", async () => {
    const matrix = queries.isoMatrix(1);
    expect(matrix.queryKey).toEqual([...keys.all, "iso-matrix", 1]);
    expect(matrix.queryKey).not.toEqual(queries.isoMatrix(4).queryKey);
    await client.query(matrix);
    expect(service.isoMatrix.mock.calls).toEqual([[1]]);
});

it("T16 published versions load page by page for one name search", async () => {
    service.list
        .mockResolvedValueOnce({ items: [], total: 30, page: 1, take: 25 })
        .mockResolvedValueOnce({ items: [], total: 30, page: 2, take: 25 });
    const options = queries.published("kritis");
    expect(options.queryKey).toEqual([...keys.all, "published", "kritis"]);
    expect(options.queryKey).not.toEqual(queries.published("").queryKey);
    await client.fetchInfiniteQuery({ ...options, pages: 2 });
    expect(service.list.mock.calls).toEqual([
        [{ status: "PUBLISHED", search: "kritis", page: 1, take: 25 }],
        [{ status: "PUBLISHED", search: "kritis", page: 2, take: 25 }],
    ]);
    expect(options.getNextPageParam({ items: [], total: 30, page: 2, take: 25, query: { page: 2, take: 25 } }, [], 2, [1, 2])).toBeUndefined();
});

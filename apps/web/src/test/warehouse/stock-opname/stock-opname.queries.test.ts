import { describe, expect, it, vi } from "vitest";

vi.mock("@/features/warehouse/stock-opname/stock-opname.service", () => ({ items: vi.fn(), corrections: vi.fn(), itemOptions: vi.fn() }));

import { STOCK_OPNAME_KEY, stockOpnameQueries } from "@/features/warehouse/stock-opname/stock-opname.queries";

const last =(page: number, take: number, total: number) => ({ items: [], total, page, take, query: {} }) as never;

describe("stockOpnameQueries.list view key (AC26)", () => {
    it("AC26 keys the my_tasks list under the root key apart from the Semua list", () => {
        const myTasks = stockOpnameQueries.list({ view: "my_tasks" }).queryKey;
        const all = stockOpnameQueries.list({}).queryKey;
        expect(myTasks).toEqual([STOCK_OPNAME_KEY, "list", { view: "my_tasks" }]);
        expect(all).not.toEqual(myTasks);
    });
});

describe("stockOpnameQueries.items getNextPageParam", () => {
    const getNext = stockOpnameQueries.items("so-1").getNextPageParam;

    it("stops at the list window: take 100, 10050 items (AC14)", () => {
        expect(getNext(last(99, 100, 10050), [] as never, 99, [])).toBe(100);
        expect(getNext(last(100, 100, 10050), [] as never, 100, [])).toBeUndefined();
    });

    it("stops at the end of the data below the window", () => {
        expect(getNext(last(2, 100, 250), [] as never, 2, [])).toBe(3);
        expect(getNext(last(3, 100, 250), [] as never, 3, [])).toBeUndefined();
    });
});

it("uses paged correction history and item options keys", () => {
    expect(stockOpnameQueries.corrections("so-1", { page: 2 }).queryKey).toEqual([STOCK_OPNAME_KEY, "corrections", "so-1", { page: 2, take: 25 }]);
    expect(stockOpnameQueries.itemOptions("so-1", { search: "abc" }).queryKey).toEqual([STOCK_OPNAME_KEY, "item-options", "so-1", { search: "abc" }]);
});

it("keeps item pages at 100 and uses the requested freshness", async () => {
    const service = await import("@/features/warehouse/stock-opname/stock-opname.service");
    const counting = stockOpnameQueries.items("so-1", { sortBy: "group" }, { staleTime: 0 });
    const settled = stockOpnameQueries.items("so-1", { sortBy: "group" });
    expect(counting.staleTime).toBe(0);
    expect(settled.staleTime).toBe(30_000);
    expect(counting.initialPageParam).toBe(1);
    if (!counting.queryFn) throw new Error("Missing query function");
    await counting.queryFn({ pageParam: 1, queryKey: counting.queryKey, direction: "forward", signal: new AbortController().signal, meta: undefined, client: undefined as never });
    expect(service.items).toHaveBeenCalledWith("so-1", { sortBy: "group", page: 1, take: 100 });
});

it("sets explicit freshness for corrections and item options", () => {
    expect(stockOpnameQueries.corrections("so-1").staleTime).toBe(30_000);
    expect(stockOpnameQueries.itemOptions("so-1").staleTime).toBe(10_000);
});

it("calls corrections and item options with their effective parameters", async () => {
    const service = await import("@/features/warehouse/stock-opname/stock-opname.service");
    const corrections = stockOpnameQueries.corrections("so-1", { page: 2, take: 10 });
    const options = stockOpnameQueries.itemOptions("so-1", { search: "abc" });
    await corrections.queryFn!({} as never);
    await options.queryFn!({} as never);
    expect(service.corrections).toHaveBeenCalledWith("so-1", { page: 2, take: 25 });
    expect(service.itemOptions).toHaveBeenCalledWith("so-1", { search: "abc" });
});

import { describe, expect, it, vi } from "vitest";

vi.mock("@/features/warehouse/stock-opname/stock-opname.service", () => ({ items: vi.fn() }));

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

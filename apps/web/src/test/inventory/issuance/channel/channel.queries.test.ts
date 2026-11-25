import { describe, expect, it, vi } from "vitest";

vi.mock("@/features/inventory/issuance/channel/channel.service", () => ({ list: vi.fn() }));

import { channelQueries } from "@/features/inventory/issuance/channel/channel.queries";

const last = (page: number, take: number, total: number) => ({ items: [], total, page, take, query: {} }) as never;

describe("channelQueries.all getNextPageParam", () => {
    const getNext = channelQueries.all().getNextPageParam;

    it("stops at the list window: take 100, total 10050 (AC14)", () => {
        expect(getNext(last(99, 100, 10050), [] as never, 99, [])).toBe(100);
        expect(getNext(last(100, 100, 10050), [] as never, 100, [])).toBeUndefined();
    });

    it("stops at the end of the data below the window", () => {
        expect(getNext(last(1, 100, 150), [] as never, 1, [])).toBe(2);
        expect(getNext(last(2, 100, 150), [] as never, 2, [])).toBeUndefined();
    });
});

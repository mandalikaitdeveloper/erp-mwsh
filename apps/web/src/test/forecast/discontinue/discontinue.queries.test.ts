import { skipToken } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/features/forecast/discontinue/discontinue.service", () => ({
    listFg: vi.fn(),
    loss: vi.fn(),
    listMaterials: vi.fn(),
}));

import * as discontinueService from "@/features/forecast/discontinue/discontinue.service";
import { DISCONTINUE_KEY, discontinueQueries } from "@/features/forecast/discontinue/discontinue.queries";

afterEach(() => vi.resetAllMocks());

const period = { month: 11, year: 2026 };

describe("forecast discontinue query factory", () => {
    it("nests every key under the feature root", () => {
        expect(discontinueQueries.fgList({ ...period, page: 1, take: 20, order: "asc" }).queryKey[0]).toBe(DISCONTINUE_KEY);
        expect(discontinueQueries.loss("fg-aurora", period).queryKey[0]).toBe(DISCONTINUE_KEY);
        expect(discontinueQueries.materialList({ ...period, page: 1, take: 20, order: "asc" }).queryKey[0]).toBe(DISCONTINUE_KEY);
    });

    it("splits the FG list keys by month and page", () => {
        const base = discontinueQueries.fgList({ ...period, page: 1, take: 20, order: "asc" }).queryKey;

        expect(discontinueQueries.fgList({ month: 12, year: 2026, page: 1, take: 20, order: "asc" }).queryKey).not.toEqual(base);
        expect(discontinueQueries.fgList({ ...period, page: 2, take: 20, order: "asc" }).queryKey).not.toEqual(base);
    });

    it("splits the material list keys by month and page", () => {
        const base = discontinueQueries.materialList({ ...period, page: 1, take: 20, order: "asc" }).queryKey;

        expect(discontinueQueries.materialList({ month: 12, year: 2026, page: 1, take: 20, order: "asc" }).queryKey).not.toEqual(base);
        expect(discontinueQueries.materialList({ ...period, page: 2, take: 20, order: "asc" }).queryKey).not.toEqual(base);
    });

    it("keeps the FG list and the material list apart for the same params", () => {
        const params = { ...period, page: 1, take: 20, order: "asc" as const };

        expect(discontinueQueries.fgList(params).queryKey).not.toEqual(discontinueQueries.materialList(params).queryKey);
    });

    it("splits the loss key by FG and period", () => {
        const base = discontinueQueries.loss("fg-aurora", period).queryKey;

        expect(discontinueQueries.loss("fg-lotus", period).queryKey).not.toEqual(base);
        expect(discontinueQueries.loss("fg-aurora", { month: 12, year: 2026 }).queryKey).not.toEqual(base);
    });

    it("blocks the request with skipToken when the FG, the period, or the params are missing (FD10)", () => {
        expect(discontinueQueries.fgList(null).queryFn).toBe(skipToken);
        expect(discontinueQueries.materialList(null).queryFn).toBe(skipToken);
        expect(discontinueQueries.loss(null, period).queryFn).toBe(skipToken);
        expect(discontinueQueries.fgList(null).queryKey[0]).toBe(DISCONTINUE_KEY);
        expect(discontinueQueries.loss(null, period).queryKey[0]).toBe(DISCONTINUE_KEY);
    });

    it("calls the matching service function from each queryFn", async () => {
        const params = { ...period, page: 1, take: 20, order: "asc" as const };
        const context = { client: undefined, queryKey: [], signal: new AbortController().signal, meta: undefined };

        // reason: the query function context is not read by these factories.
        const run = (options: { queryFn?: unknown }) => (options.queryFn as (c: typeof context) => Promise<unknown>)(context);
        await run(discontinueQueries.fgList(params));
        await run(discontinueQueries.loss("fg-aurora", period));
        await run(discontinueQueries.materialList(params));

        expect(vi.mocked(discontinueService.listFg).mock.calls).toEqual([[params]]);
        expect(vi.mocked(discontinueService.loss).mock.calls).toEqual([["fg-aurora", period]]);
        expect(vi.mocked(discontinueService.listMaterials).mock.calls).toEqual([[params]]);
    });
});

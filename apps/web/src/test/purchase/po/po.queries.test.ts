import { describe, expect, it, vi, beforeEach } from "vitest";
import { QueryClient } from "@tanstack/react-query";

vi.mock("@/features/purchase/po/po.service", () => ({
    list: vi.fn(),
    detail: vi.fn(),
    openByRm: vi.fn(),
    listOpenLines: vi.fn(),
}));

import * as poService from "@/features/purchase/po/po.service";
import { poQueries, purchasePoKeys } from "@/features/purchase/po/po.queries";

const listMock = vi.mocked(poService.list);
const detailMock = vi.mocked(poService.detail);
const openByRmMock = vi.mocked(poService.openByRm);
const listOpenLinesMock = vi.mocked(poService.listOpenLines);

beforeEach(() => {
    listMock.mockReset();
    detailMock.mockReset();
    openByRmMock.mockReset();
    listOpenLinesMock.mockReset();
});

describe("purchasePoKeys", () => {
    it("builds stable list/detail/open-by-rm keys under the purchase-po root", () => {
        const query = { page: 1, take: 25 };
        expect(purchasePoKeys.list(query)).toEqual(["purchase-po", "list", query]);
        expect(purchasePoKeys.detail("po-a")).toEqual(["purchase-po", "detail", "po-a"]);
        expect(purchasePoKeys.openByRm("rm-a")).toEqual(["purchase-po", "open-by-rm", "rm-a"]);
    });

    it("keeps canonical list and detail factories alongside Open compatibility keys", () => {
        const query = { category: "LOCAL" as const, status: "ORDERED" as const, page: 1, take: 25 };
        expect(poQueries.list(query).queryKey).toEqual(purchasePoKeys.list(query));
        expect(poQueries.detail("po-a").queryKey).toEqual(purchasePoKeys.detail("po-a"));
        expect(poQueries.openLines({ category: "LOCAL", page: 1, take: 25 }).queryKey[1]).toBe("open-lines");
        expect(poQueries.openByRm("rm-a").queryKey[1]).toBe("open-by-rm");
    });
});

describe("poQueries", () => {
    it("delegates list to the service through the query client", async () => {
        listMock.mockResolvedValueOnce({ items: [], total: 0, page: 1, take: 25, query: {} } as never);
        const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
        await qc.fetchQuery(poQueries.list({ page: 1, take: 25 }));
        expect(listMock).toHaveBeenCalledWith({ page: 1, take: 25 });
    });

    it("keeps prior list data visible while a changed query loads", () => {
        expect(poQueries.list({ page: 2, take: 25 }).placeholderData).toBeTypeOf("function");
    });

    it("delegates detail to the service once per slug", async () => {
        detailMock.mockResolvedValueOnce({ slug: "po-a" } as never);
        const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
        await qc.fetchQuery(poQueries.detail("po-a"));
        expect(detailMock).toHaveBeenCalledTimes(1);
        expect(detailMock).toHaveBeenCalledWith("po-a");
    });

    it("delegates open-by-rm to the service once per RM", async () => {
        openByRmMock.mockResolvedValueOnce({ open_qty: 5, lines: [] } as never);
        const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
        await qc.fetchQuery(poQueries.openByRm("rm-a"));
        expect(openByRmMock).toHaveBeenCalledTimes(1);
        expect(openByRmMock).toHaveBeenCalledWith("rm-a");
    });

    it("builds and delegates the stable open-line query option", async () => {
        const query = { category: "LOCAL" as const, page: 1, take: 25 };
        listOpenLinesMock.mockResolvedValueOnce({ items: [], total: 0, page: 1, take: 25, query } as never);
        expect(purchasePoKeys.openLines(query)).toEqual(["purchase-po", "open-lines", query]);
        expect(poQueries.openLines(query).placeholderData).toBeTypeOf("function");
        const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
        await qc.fetchQuery(poQueries.openLines(query));
        expect(poService.listOpenLines).toHaveBeenCalledWith(query);
    });
});

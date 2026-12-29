import { describe, expect, it, vi, beforeEach } from "vitest";
import { QueryClient } from "@tanstack/react-query";
vi.mock("@/features/purchase/po/po.service", () => ({
    list: vi.fn(),
    listLines: vi.fn(),
    detail: vi.fn(),
    getPurchaseOrderApprovalPreview: vi.fn(),
    history: vi.fn(),
    listApprovals: vi.fn(),
    getApprovalProgress: vi.fn(),
}));

import * as poService from "@/features/purchase/po/po.service";
import { PO_HISTORY_PAGE_SIZE, poQueries, purchasePoKeys } from "@/features/purchase/po/po.queries";

const historyMock = vi.mocked(poService.history);
const listMock = vi.mocked(poService.list);
const detailMock = vi.mocked(poService.detail);
const listLinesMock = vi.mocked(poService.listLines);

beforeEach(() => {
    listMock.mockReset();
    detailMock.mockReset();
    listLinesMock.mockReset();
    historyMock.mockReset();
});

describe("purchasePoKeys", () => {
    it("builds stable list/detail keys under the purchase-po root", () => {
        const query = { page: 1, take: 25 };
        expect(purchasePoKeys.list(query)).toEqual(["purchase-po", "list", query]);
        expect(purchasePoKeys.detail("po-a")).toEqual(["purchase-po", "detail", "po-a"]);
    });

    it("builds canonical list and detail factories", () => {
        const query = { category: "LOCAL" as const, status: "ORDERED" as const, page: 1, take: 25 };
        expect(poQueries.list(query).queryKey).toEqual(purchasePoKeys.list(query));
        expect(poQueries.detail("po-a").queryKey).toEqual(purchasePoKeys.detail("po-a"));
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

});

describe("approval preview query", () => {
    it("uses its own key under the purchase-po root and never serves stale data", () => {
        expect(purchasePoKeys.approvalPreview("po-a")).toEqual(["purchase-po", "approval-preview", "po-a"]);
        const options = poQueries.approvalPreview("po-a", 3);
        expect(options.queryKey).toEqual(["purchase-po", "approval-preview", "po-a", 3]);
        expect(options.staleTime).toBe(0);
    });
});

describe("purchase PO line queries", () => {
    it("keys lines under the purchase-po root so PO mutations invalidate them", () => {
        const query = { status: "ORDERED" as const, page: 1, take: 25 };
        expect(purchasePoKeys.lines(query)).toEqual(["purchase-po", "lines", query]);
        expect(poQueries.lines(query).queryKey).toEqual(purchasePoKeys.lines(query));
    });

    it("delegates lines to the service", async () => {
        listLinesMock.mockResolvedValueOnce({ items: [], total: 0, page: 1, take: 25, query: { status: "ORDERED" } } as never);
        const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
        await qc.fetchQuery(poQueries.lines({ status: "ORDERED", page: 1, take: 25 }));
        expect(listLinesMock).toHaveBeenCalledWith({ status: "ORDERED", page: 1, take: 25 });
    });
});

describe("infinite query options", () => {
    it("uses page/take 25, getNextPageParam stops at total, keeps every page (AC4)", async () => {
        const query = { category: "LOCAL" as const, status: "ORDERED" as const };
        const options = poQueries.feed(query);

        expect(options.initialPageParam).toBe(1);
        // A page cap evicts the first pages without getPreviousPageParam: the list must keep every loaded row.
        expect(options.maxPages).toBeUndefined();
        expect(options.staleTime).toBe(30_000);
        expect(options.queryKey).toEqual(purchasePoKeys.feed(query));

        listMock.mockResolvedValueOnce({ items: [], total: 50, page: 1, take: 25, query } as never);
        const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
        await qc.fetchInfiniteQuery(options);
        expect(listMock).toHaveBeenCalledWith({ ...query, page: 1, take: 25 });

        const getNext = options.getNextPageParam;
        expect(getNext({ page: 1, take: 25, total: 50, items: [], query: {} } as never, [] as never, 1, [1])).toBe(2);
        expect(getNext({ page: 2, take: 25, total: 50, items: [], query: {} } as never, [] as never, 2, [1, 2])).toBeUndefined();
        expect(getNext({ page: 1, take: 25, total: 20, items: [], query: {} } as never, [] as never, 1, [1])).toBeUndefined();
    });

    it("linesFeed uses page/take 25, getNextPageParam stops at total, keeps every page", async () => {
        const query = { category: "LOCAL" as const, status: "ORDERED" as const };
        const options = poQueries.linesFeed(query);

        expect(options.initialPageParam).toBe(1);
        // A page cap evicts the first pages without getPreviousPageParam: the list must keep every loaded row.
        expect(options.maxPages).toBeUndefined();
        expect(options.staleTime).toBe(30_000);
        expect(options.queryKey).toEqual(purchasePoKeys.linesFeed(query));

        listLinesMock.mockResolvedValueOnce({ items: [], total: 50, page: 1, take: 25, query } as never);
        const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
        await qc.fetchInfiniteQuery(options);
        expect(listLinesMock).toHaveBeenCalledWith({ ...query, page: 1, take: 25 });

        const getNext = options.getNextPageParam;
        expect(getNext({ page: 1, take: 25, total: 50, items: [], query: {} } as never, [] as never, 1, [1])).toBe(2);
        expect(getNext({ page: 2, take: 25, total: 50, items: [], query: {} } as never, [] as never, 2, [1, 2])).toBeUndefined();
    });
});

describe("infinite query window bound (AC13)", () => {
    const last = (page: number, take: number, total: number) => ({ items: [], total, page, take, query: {} }) as never;

    it("feed stops at the list window: take 25, total 12000 (AC13)", () => {
        const getNext = poQueries.feed({}).getNextPageParam;
        expect(getNext(last(399, 25, 12000), [] as never, 399, [])).toBe(400);
        expect(getNext(last(400, 25, 12000), [] as never, 400, [])).toBeUndefined();
    });

    it("linesFeed stops at the list window for its own page size (AC13)", () => {
        const getNext = poQueries.linesFeed({ status: "ORDERED" }).getNextPageParam;
        expect(getNext(last(399, 25, 12000), [] as never, 399, [])).toBe(400);
        expect(getNext(last(400, 25, 12000), [] as never, 400, [])).toBeUndefined();
    });

    it("feed keeps the normal end-of-data stop below the window", () => {
        const getNext = poQueries.feed({}).getNextPageParam;
        expect(getNext(last(3, 25, 60), [] as never, 3, [])).toBeUndefined();
        expect(getNext(last(2, 25, 60), [] as never, 2, [])).toBe(3);
    });
});

// PU3 T19 (BR7, FQ01, FQ03): the progress read has its own key under the PO root; the inbox key holds the kind.
describe("transaction control queries (PU3 T19)", () => {
    it("keys the approval progress by slug under the purchase-po root and reads it fresh", async () => {
        expect(purchasePoKeys.approvalProgress("po-a")).toEqual(["purchase-po", "approval-progress", "po-a"]);
        const options = poQueries.approvalProgress("po-a");
        expect(options.queryKey).toEqual(purchasePoKeys.approvalProgress("po-a"));
        expect(options.queryKey).not.toEqual(poQueries.approvalProgress("po-b").queryKey);
        expect(options.staleTime).toBe(0);
        vi.mocked(poService.getApprovalProgress).mockResolvedValueOnce({ steps: [] });
        await new QueryClient({ defaultOptions: { queries: { retry: false } } }).query(options);
        expect(vi.mocked(poService.getApprovalProgress).mock.calls).toEqual([["po-a"]]);
    });

    it("puts the kind of the inbox in the approvals key and passes the whole query to the service", async () => {
        const all = { page: 1, take: 25 } as const;
        const split = { ...all, kind: "SPLIT" } as const;
        expect(purchasePoKeys.approvals(split)).toEqual(["purchase-po", "approvals", split]);
        expect(poQueries.approvals(split).queryKey).not.toEqual(poQueries.approvals(all).queryKey);
        vi.mocked(poService.listApprovals).mockResolvedValueOnce({ items: [], total: 0, page: 1, take: 25 } as never);
        await new QueryClient({ defaultOptions: { queries: { retry: false } } }).query(poQueries.approvals(split));
        expect(vi.mocked(poService.listApprovals).mock.calls).toEqual([[split]]);
    });
});

describe("draft PO core queries (BR2, BR13, ui.md → List loading mode)", () => {
    const page = (n: number, total: number, take: number) => ({ items: [], total, page: n, take });

    it("keeps the PO list in infinite mode: 25 rows a page, 30 s stale, the tab in the key", async () => {
        const options = poQueries.feed({ tab: "revision" });
        expect(options.queryKey).toEqual(purchasePoKeys.feed({ tab: "revision" }));
        expect(options.queryKey).not.toEqual(purchasePoKeys.feed({ tab: "draft" }));
        expect(options.staleTime).toBe(30_000);
        listMock.mockResolvedValueOnce(page(1, 60, 25) as never);
        await new QueryClient({ defaultOptions: { queries: { retry: false } } }).infiniteQuery(options);
        expect(listMock.mock.calls).toEqual([[{ tab: "revision", page: 1, take: 25 }]]);
        expect(options.getNextPageParam(page(1, 60, 25) as never, [], 1, [])).toBe(2);
        expect(options.getNextPageParam(page(3, 60, 25) as never, [], 3, [])).toBeUndefined();
    });

    it("reads the history infinite, 20 rows a page, fresh for 30 s, under the purchase-po root", async () => {
        expect(PO_HISTORY_PAGE_SIZE).toBe(20);
        const options = poQueries.history("po-a");
        expect(purchasePoKeys.history("po-a")).toEqual(["purchase-po", "history", "po-a"]);
        expect(options.queryKey).toEqual(purchasePoKeys.history("po-a"));
        expect(options.queryKey).not.toEqual(poQueries.history("po-b").queryKey);
        expect(options.staleTime).toBe(30_000);
        historyMock.mockResolvedValueOnce(page(1, 45, 20) as never);
        await new QueryClient({ defaultOptions: { queries: { retry: false } } }).infiniteQuery(options);
        expect(historyMock.mock.calls).toEqual([["po-a", { page: 1, take: 20 }]]);
        expect(options.getNextPageParam(page(1, 45, 20) as never, [], 1, [])).toBe(2);
        expect(options.getNextPageParam(page(3, 45, 20) as never, [], 3, [])).toBeUndefined();
    });
});

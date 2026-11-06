/** @vitest-environment jsdom */
import { beforeEach, describe, expect, test, vi, type Mock } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";

vi.mock("@/lib/api", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/lib/api")>()), apiFetch: vi.fn() }));

import { ApiClientError, apiFetch } from "@/lib/api";
import * as poService from "@/features/purchase/po/po.service";
import { poQueries, purchasePoKeys } from "@/features/purchase/po/po.queries";
import { usePurchaseOrderProdevSources } from "@/features/purchase/po/use.po";

const apiFetchMock = apiFetch as Mock<typeof apiFetch>;

const PROJECTION_ID = "0b9e4a52-1f0c-4a6e-8b7e-2f5d3c1a9e10";
const projection = { projection_id: PROJECTION_ID, name: "Grup Aurora", finished: false };

// The server answers for the slugs of the request; a line without a Prodev allocation has an empty list.
function answer(slugs: string, prodevSlugs: readonly string[] = []) {
    return {
        items: slugs.split(",").map((po_item_slug) => ({
            po_item_slug,
            projections: prodevSlugs.includes(po_item_slug) ? [projection] : [],
        })),
    };
}

function wrapper() {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    return ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

const slugsOf = (count: number, prefix = "item") => Array.from({ length: count }, (_, index) => `${prefix}-${index + 1}`);

beforeEach(() => {
    vi.clearAllMocks();
    apiFetchMock.mockImplementation((_path, options) =>
        Promise.resolve(answer(String(options?.searchParams?.po_item_slugs), ["a2"])),
    );
});

describe("poService.prodevSources", () => {
    test("reads the batch endpoint with the comma-separated slugs", async () => {
        const result = await poService.prodevSources(["a1", "a2"]);

        expect(apiFetchMock.mock.calls).toEqual([["/purchase/po/prodev-sources", { searchParams: { po_item_slugs: "a1,a2" } }]]);
        expect(result.items.map((item) => item.po_item_slug)).toEqual(["a1", "a2"]);
        expect(result.items[1]?.projections).toEqual([projection]);
    });

    test("rejects a response that does not match the contract", async () => {
        apiFetchMock.mockResolvedValueOnce({ items: [{ po_item_slug: "a1", projections: [{ name: "x" }] }] });

        await expect(poService.prodevSources(["a1"])).rejects.toThrow();
    });
});

describe("poQueries.prodevSources", () => {
    test("keys the query by the slugs and keeps it under the purchase PO root", () => {
        const options = poQueries.prodevSources(["a1", "a2"]);

        expect(options.queryKey).toEqual(purchasePoKeys.prodevSources(["a1", "a2"]));
        expect(options.queryKey.slice(0, 1)).toEqual(purchasePoKeys.all);
        expect(poQueries.prodevSources(["a1"]).queryKey).not.toEqual(options.queryKey);
    });
});

describe("usePurchaseOrderProdevSources", () => {
    test("makes one call per page with that page's slugs and maps each slug to its Projections", async () => {
        const { result } = renderHook(() => usePurchaseOrderProdevSources([["a1", "a2"], ["b1"]]), { wrapper: wrapper() });

        await waitFor(() => expect(result.current.get("a2")).toEqual([projection]));
        expect(apiFetchMock.mock.calls).toEqual([
            ["/purchase/po/prodev-sources", { searchParams: { po_item_slugs: "a1,a2" } }],
            ["/purchase/po/prodev-sources", { searchParams: { po_item_slugs: "b1" } }],
        ]);
        expect(result.current.get("a1")).toEqual([]);
        expect(result.current.has("b1")).toBe(true);
    });

    test("makes no call for no pages or an empty page", async () => {
        const { result } = renderHook(() => usePurchaseOrderProdevSources([[], []]), { wrapper: wrapper() });

        await Promise.resolve();
        expect(apiFetchMock).not.toHaveBeenCalled();
        expect(result.current.size).toBe(0);
    });

    test("does not call again for the same pages after a re-render", async () => {
        const { result, rerender } = renderHook(({ pages }) => usePurchaseOrderProdevSources(pages), {
            wrapper: wrapper(),
            initialProps: { pages: [["a1", "a2"]] as string[][] },
        });
        await waitFor(() => expect(result.current.get("a2")).toEqual([projection]));

        rerender({ pages: [["a1", "a2"]] });

        expect(apiFetchMock).toHaveBeenCalledTimes(1);
    });

    test("asks only for a new page when a page is added", async () => {
        const { result, rerender } = renderHook(({ pages }) => usePurchaseOrderProdevSources(pages), {
            wrapper: wrapper(),
            initialProps: { pages: [["a1", "a2"]] as string[][] },
        });
        await waitFor(() => expect(result.current.get("a2")).toEqual([projection]));

        rerender({ pages: [["a1", "a2"], ["c1"]] });

        await waitFor(() => expect(result.current.has("c1")).toBe(true));
        expect(apiFetchMock.mock.calls.map((call) => call[1]?.searchParams?.po_item_slugs)).toEqual(["a1,a2", "c1"]);
    });

    test("keeps one call for a page of exactly 50 slugs", async () => {
        const slugs = slugsOf(50);
        const { result } = renderHook(() => usePurchaseOrderProdevSources([slugs]), { wrapper: wrapper() });

        await waitFor(() => expect(result.current.has("item-50")).toBe(true));
        expect(apiFetchMock.mock.calls).toEqual([["/purchase/po/prodev-sources", { searchParams: { po_item_slugs: slugs.join(",") } }]]);
    });

    test("splits a page of more than 50 slugs into calls of at most 50, so the URL stays short", async () => {
        const slugs = slugsOf(101);
        const { result } = renderHook(() => usePurchaseOrderProdevSources([slugs]), { wrapper: wrapper() });

        await waitFor(() => expect(result.current.has("item-101")).toBe(true));
        expect(apiFetchMock.mock.calls).toEqual([
            ["/purchase/po/prodev-sources", { searchParams: { po_item_slugs: slugs.slice(0, 50).join(",") } }],
            ["/purchase/po/prodev-sources", { searchParams: { po_item_slugs: slugs.slice(50, 100).join(",") } }],
            ["/purchase/po/prodev-sources", { searchParams: { po_item_slugs: slugs.slice(100).join(",") } }],
        ]);
        expect(result.current.get("item-1")).toEqual([]);
    });

    test("gives an empty map and no throw when the call fails", async () => {
        apiFetchMock.mockRejectedValue(new ApiClientError(403, "Forbidden"));
        const { result } = renderHook(() => usePurchaseOrderProdevSources([["a1"]]), { wrapper: wrapper() });

        await waitFor(() => expect(apiFetchMock).toHaveBeenCalledTimes(1));
        expect(result.current.size).toBe(0);
    });
});

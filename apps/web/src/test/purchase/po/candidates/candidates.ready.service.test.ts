import { beforeEach, describe, expect, test, vi } from "vitest";

vi.mock("@/lib/api", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/lib/api")>()), apiFetch: vi.fn() }));

import { apiFetch } from "@/lib/api";
import * as candidatesService from "@/features/purchase/po/candidates/candidates.service";
import { candidatesKeys, candidatesQueries } from "@/features/purchase/po/candidates/candidates.queries";
import { purchasePoKeys, poQueries } from "@/features/purchase/po/po.queries";

const apiFetchMock = vi.mocked(apiFetch);
beforeEach(() => apiFetchMock.mockReset());

const row = {
    rm_slug: "kertas", rm_code: "RM1", rm_name: "Kertas", uom: "KG", month: 11, year: 2026, approved_qty: 100,
    category: "LOCAL", work_order_id: 7, work_order_version: 1, work_order_source: { kind: "GENERAL" },
    allocated_qty: 0, remaining_qty: 100,
};

describe("ready work order client", () => {
    test("reads GET /purchase/po/candidates/ready with the shared category, search, period and page", async () => {
        apiFetchMock.mockResolvedValueOnce({ items: [], total: 0, page: 2, take: 25, query: { page: 2, take: 25 } });
        await candidatesService.listReadyWorkOrders({ category: "LOCAL", search: "kertas", month: 11, year: 2026, page: 2, take: 25 });
        expect(apiFetchMock.mock.calls).toEqual([[
            "/purchase/po/candidates/ready",
            { searchParams: { category: "LOCAL", search: "kertas", month: 11, year: 2026, page: 2, take: 25 } },
        ]]);
    });

    test("omits the category for Semua kategori", async () => {
        apiFetchMock.mockResolvedValueOnce({ items: [], total: 0, page: 1, take: 25, query: { page: 1, take: 25 } });
        await candidatesService.listReadyWorkOrders({ page: 1, take: 25 });
        const params = apiFetchMock.mock.calls[0]?.[1]?.searchParams ?? {};
        expect("category" in params && params.category !== undefined).toBe(false);
    });

    test("rejects a take above the bounded page size before the request", () => {
        expect(() => candidatesService.listReadyWorkOrders({ page: 1, take: 101 })).toThrow();
        expect(apiFetchMock).not.toHaveBeenCalled();
    });

    test("validates the page envelope and its rows", async () => {
        apiFetchMock.mockResolvedValueOnce({ items: [row], total: 1, page: 1, take: 25, query: { page: 1, take: 25 } });
        await expect(candidatesService.listReadyWorkOrders({ page: 1, take: 25 })).resolves.toMatchObject({ total: 1 });
        apiFetchMock.mockResolvedValueOnce({ items: [{ ...row, remaining_qty: 0 }], total: 1, page: 1, take: 25, query: { page: 1, take: 25 } });
        await expect(candidatesService.listReadyWorkOrders({ page: 1, take: 25 })).rejects.toThrow();
    });

    test("each WO page and filter set has its own key under the candidates root, apart from the PO feed", () => {
        const first = candidatesQueries.ready({ category: "LOCAL", page: 1, take: 25 }).queryKey;
        const second = candidatesQueries.ready({ category: "LOCAL", page: 2, take: 25 }).queryKey;
        expect(first).not.toEqual(second);
        expect(first.slice(0, 1)).toEqual(candidatesKeys.all);
        // The draft feed key carries no WO page: paging WOs never refetches drafts (AC29).
        const feed = poQueries.feed({ status: "DRAFT", category: "LOCAL" }).queryKey;
        expect(feed).toEqual(purchasePoKeys.feed({ status: "DRAFT", category: "LOCAL" }));
    });
});

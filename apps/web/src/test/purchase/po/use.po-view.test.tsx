/** @vitest-environment jsdom */
import { beforeEach, describe, expect, test, vi } from "vitest";
import { act, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createStore, Provider } from "jotai";
import type { ReactNode } from "react";

const listLinesMock = vi.fn();
vi.mock("@/features/purchase/po/po.service", () => ({
    listLines: (...args: unknown[]) => listLinesMock(...args),
}));

import { currentUserAtom } from "@/features/auth/auth.store";
import type { AuthUser } from "@/features/auth/auth.schema";
import { PO_VIEW_MODE_KEY } from "@/features/purchase/po/po-view-mode";
import {
    toPurchaseOrderLineQuery,
    usePurchaseOrderLinesQuery,
    usePurchaseOrderViewMode,
} from "@/features/purchase/po/use.po";

const user = (id: string): AuthUser => ({
    id, email: `${id}@test.local`, status: "ACTIVE", role: "STAFF", permissions: [],
    profile: { first_name: id, last_name: null, photo: null },
});

const makeWrapper = (store = createStore()) => {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    return function Wrapper({ children }: { children: ReactNode }) {
        return <Provider store={store}><QueryClientProvider client={qc}>{children}</QueryClientProvider></Provider>;
    };
};

beforeEach(() => {
    window.localStorage.clear();
    listLinesMock.mockReset();
});

describe("toPurchaseOrderLineQuery", () => {
    test("drops draft scope and pins the lifecycle status", () => {
        expect(toPurchaseOrderLineQuery(
            { scope: "draft", status: "RECEIVED", category: "LOCAL", search: "abc", page: 2, take: 50, sort_by: "po_date", sort_order: "desc" },
            "ORDERED",
        )).toEqual({ status: "ORDERED", category: "LOCAL", search: "abc", page: 2, take: 50, sort_by: "po_date", sort_order: "desc" });
    });
});

describe("usePurchaseOrderLinesQuery", () => {
    test("returns rows and pagination meta from the lines service", async () => {
        listLinesMock.mockResolvedValue({ items: [], total: 7, page: 1, take: 25, query: { status: "ORDERED" } });
        const { result } = renderHook(() => usePurchaseOrderLinesQuery({ status: "ORDERED", page: 1, take: 25 }), { wrapper: makeWrapper() });

        await waitFor(() => expect(result.current.meta?.total).toBe(7));
        expect(result.current.data).toEqual([]);
        expect(listLinesMock).toHaveBeenCalledWith({ status: "ORDERED", page: 1, take: 25 });
    });
});

describe("usePurchaseOrderViewMode", () => {
    test("persists per user and follows a user switch", () => {
        const store = createStore();
        store.set(currentUserAtom, user("u-a"));
        const { result } = renderHook(() => usePurchaseOrderViewMode(), { wrapper: makeWrapper(store) });

        expect(result.current[0]).toBe("po");
        act(() => result.current[1]("item"));
        expect(result.current[0]).toBe("item");
        expect(window.localStorage.getItem(`${PO_VIEW_MODE_KEY}:u-a`)).toBe(JSON.stringify("item"));

        act(() => store.set(currentUserAtom, user("u-b")));
        expect(result.current[0]).toBe("po");

        act(() => store.set(currentUserAtom, user("u-a")));
        expect(result.current[0]).toBe("item");
    });

    test("keeps the choice in memory without a user", () => {
        const { result } = renderHook(() => usePurchaseOrderViewMode(), { wrapper: makeWrapper() });
        act(() => result.current[1]("item"));
        expect(result.current[0]).toBe("item");
        expect(window.localStorage.length).toBe(0);
    });
});

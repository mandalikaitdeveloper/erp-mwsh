// @vitest-environment jsdom
import { QueryClient } from "@tanstack/react-query";
import { createStore } from "jotai";
import { describe, expect, it, vi } from "vitest";
import { currentUserAtom } from "@/features/auth/auth.store";
import type { AuthUser } from "@/features/auth/auth.schema";
import { PERMISSIONS } from "@/shared/permissions";
import { parseTrackingListSearch } from "@/features/purchase/tracking/tracking-search";
import { loaderOutcome } from "@/test/lib/loader-probe";

const productionItemsMock = vi.fn(() => new Promise<never>(() => {}));
const listMock = vi.fn(() => new Promise<never>(() => {}));
vi.mock("@/features/purchase/tracking/tracking.service", () => ({
    productionItems: (...args: unknown[]) => productionItemsMock(...(args as [])),
    list: (...args: unknown[]) => listMock(...(args as [])),
    deliveries: vi.fn(),
    detail: vi.fn(),
    shipment: vi.fn(),
    shipments: vi.fn(),
    changes: vi.fn(),
}));

import { Route as TrackingRoute } from "@/app/(application)/purchase/tracking/index";

const account: AuthUser = {
    id: "u1",
    email: "a@b.com",
    status: "ACTIVE",
    role: "STAFF",
    permissions: [PERMISSIONS.purchase.trackingRead, PERMISSIONS.purchase.localRead],
    profile: { first_name: "Mika", last_name: null, photo: null },
};

async function runLoader(search: unknown) {
    const store = createStore();
    store.set(currentUserAtom, account);
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const loader = TrackingRoute.options.loader;
    if (typeof loader !== "function") throw new Error("Expected the tracking loader function");
    const outcome = await loaderOutcome(() =>
        loader({ context: { store, queryClient }, deps: { search: parseTrackingListSearch(search) }, location: { searchStr: "" }, cause: "enter" } as never),
    );
    return { outcome, queryClient };
}

// L502, FD05: a list that follows the URL search starts its first page and never waits for it, so a search, a filter
// or a tab change keeps the page and only the table area shows its own skeleton and error.
describe("PO Tracking loader never awaits its list (L502, FD05)", () => {
    it("starts the open feed without a tab and returns at once, while the request never resolves (AC30)", async () => {
        const { outcome } = await runLoader({});
        expect(listMock).toHaveBeenCalledTimes(1);
        expect(listMock.mock.calls[0]).toEqual([{ tab: "active", page: 1, take: 50 }, expect.any(Function)]);
        expect(productionItemsMock).not.toHaveBeenCalled();
        expect(outcome).toBe("resolved");
    });

    it("starts the open feed with the card filter of the URL, and for the old tab active", async () => {
        listMock.mockClear();
        await runLoader({ tab: "open", category: "LOCAL", indicator: "OVERDUE", search: "BL" });
        expect(listMock.mock.calls[0]).toEqual([{ tab: "active", category: "LOCAL", indicator: "OVERDUE", search: "BL", page: 1, take: 50 }, expect.any(Function)]);
        listMock.mockClear();
        await runLoader({ tab: "active" });
        expect(listMock.mock.calls[0]).toEqual([{ tab: "active", page: 1, take: 50 }, expect.any(Function)]);
    });

    it("starts the production feed on the tab Produksi", async () => {
        listMock.mockClear();
        productionItemsMock.mockClear();
        const { outcome } = await runLoader({ tab: "production" });
        expect(productionItemsMock.mock.calls[0]).toEqual([{ page: 1, take: 50 }, expect.any(Function)]);
        expect(listMock).not.toHaveBeenCalled();
        expect(outcome).toBe("resolved");
    });

    it("starts the history feed on the tab Riwayat with its filters", async () => {
        productionItemsMock.mockClear();
        listMock.mockClear();
        const { outcome } = await runLoader({ tab: "history", status: "CANCELLED", category: "LOCAL" });
        expect(listMock.mock.calls[0]).toEqual([{ tab: "history", category: "LOCAL", status: "CANCELLED", page: 1, take: 50 }, expect.any(Function)]);
        expect(productionItemsMock).not.toHaveBeenCalled();
        expect(outcome).toBe("resolved");
    });

    it("keeps a pending view for the route", () => {
        expect(TrackingRoute.options.pendingComponent).toBeTypeOf("function");
    });
});

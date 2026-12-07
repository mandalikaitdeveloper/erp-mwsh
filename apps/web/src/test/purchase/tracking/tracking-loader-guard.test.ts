// @vitest-environment jsdom
import { QueryClient } from "@tanstack/react-query";
import { createStore } from "jotai";
import { describe, expect, it, vi } from "vitest";
import { currentUserAtom } from "@/features/auth/auth.store";
import type { AuthUser } from "@/features/auth/auth.schema";
import { PERMISSIONS } from "@/shared/permissions";
import { parseTrackingSearch } from "@/features/purchase/tracking/tracking-search";
import { loaderOutcome } from "@/test/lib/loader-probe";

const listMock = vi.fn(() => new Promise<never>(() => {}));
vi.mock("@/features/purchase/tracking/tracking.service", () => ({
    list: (...args: unknown[]) => listMock(...(args as [])),
    detail: vi.fn(),
    shipment: vi.fn(),
    shipments: vi.fn(),
    changes: vi.fn(),
}));

import { Route as TrackingRoute } from "@/app/(application)/purchase/tracking/index";

// BR7 and AC9: Purchase Tracking keeps its current loader. It still waits for its list, so the router
// shows the route pending view after 300 ms. This guard fails when the loader stops waiting.
describe("Purchase Tracking loader still waits for its list (BR7, AC9)", () => {
    it("is still pending while the list request never resolves", async () => {
        const account: AuthUser = {
            id: "u1",
            email: "a@b.com",
            status: "ACTIVE",
            role: "STAFF",
            permissions: [PERMISSIONS.purchase.trackingRead, PERMISSIONS.purchase.localRead],
            profile: { first_name: "Mika", last_name: null, photo: null },
        };
        const store = createStore();
        store.set(currentUserAtom, account);
        const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
        const loader = TrackingRoute.options.loader;
        if (typeof loader !== "function") throw new Error("Expected the tracking loader function");
        const search = parseTrackingSearch({});

        const outcome = await loaderOutcome(() =>
            loader({ context: { store, queryClient }, deps: { search }, location: { searchStr: "" }, cause: "enter" } as never),
        );

        expect(listMock).toHaveBeenCalledTimes(1);
        expect(outcome).toBe("blocked");
        expect(TrackingRoute.options.pendingComponent).toBeTypeOf("function");
    });
});

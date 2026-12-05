/** @vitest-environment jsdom */
import { QueryClient } from "@tanstack/react-query";
import { isRedirect } from "@tanstack/react-router";
import { createStore } from "jotai";
import { describe, expect, it } from "vitest";
import { Route as ListRoute } from "@/app/(application)/outlet/item-stock/index";
import { Route as CardRoute } from "@/app/(application)/outlet/item-stock/$itemId";
import { Route as ConditionRoute } from "@/app/(application)/outlet/item-stock/condition/$slug";
import { Route as NewReturnRoute } from "@/app/(application)/outlet/item-stock/transfer/new";
import { Route as TransferRoute } from "@/app/(application)/outlet/item-stock/transfer/$slug/index";
import { Route as EditReturnRoute } from "@/app/(application)/outlet/item-stock/transfer/$slug/edit";
import { currentUserAtom } from "@/features/auth/auth.store";
import { PERMISSIONS, type PermissionKey } from "@/shared/permissions";

// CODE review fe r1, a-F1 (FQ04): each route under /outlet/item-stock has a guard test. The key follows the screen:
// the read key opens a page; the transfer key opens the form that changes a Retur draft (FS01, the API is the authority).
const { itemStockRead: read, itemStockTransfer: transfer } = PERMISSIONS.outlet;

type Guarded = { options: { beforeLoad?: unknown } };

function guard(route: Guarded, permissions: PermissionKey[] | null, role = "STAFF") {
    const store = createStore();
    if (permissions) store.set(currentUserAtom, { id: "u1", email: "a@b.com", status: "ACTIVE", role, permissions, profile: { first_name: "Mika", last_name: null, photo: null } });
    const beforeLoad = route.options.beforeLoad;
    if (typeof beforeLoad !== "function") throw new Error("The route has no beforeLoad guard");
    // reason: the guard reads only the store from the router context.
    return () => beforeLoad({ context: { store, queryClient: new QueryClient() } } as never);
}

function redirectTarget(run: () => unknown): string | undefined {
    try {
        run();
    } catch (thrown) {
        return isRedirect(thrown) ? String(thrown.options.to) : undefined;
    }
    return undefined;
}

const routes = [
    ["list (index)", ListRoute, read, [transfer]],
    ["card ($itemId)", CardRoute, read, [transfer]],
    ["condition document (condition/$slug)", ConditionRoute, read, [transfer]],
    ["new Retur (transfer/new)", NewReturnRoute, transfer, [read]],
    ["transfer detail (transfer/$slug)", TransferRoute, read, [transfer]],
    ["edit Retur (transfer/$slug/edit)", EditReturnRoute, transfer, [read]],
] as const;

describe.each(routes)("outlet item stock route %s (FS01, FQ04)", (_name, route, required, notEnough) => {
    it("waits for the user to load: no redirect while the user is missing", () => {
        expect(guard(route, null)).not.toThrow();
    });

    it("redirects a user without the key to the dashboard", () => {
        expect(redirectTarget(guard(route, []))).toBe("/");
    });

    it("redirects a user who holds only the key of another screen of the module", () => {
        expect(redirectTarget(guard(route, [...notEnough]))).toBe("/");
    });

    it("allows a user with the key", () => {
        expect(guard(route, [required])).not.toThrow();
    });

    it("allows a super admin without the key", () => {
        expect(guard(route, [], "developer")).not.toThrow();
    });
});

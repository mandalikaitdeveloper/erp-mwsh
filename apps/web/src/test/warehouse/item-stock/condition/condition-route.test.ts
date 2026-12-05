/** @vitest-environment jsdom */
import { describe, expect, it } from "vitest";
import { QueryClient } from "@tanstack/react-query";
import { createStore } from "jotai";
import { currentUserAtom } from "@/features/auth/auth.store";
import { PERMISSIONS, type PermissionKey } from "@/shared/permissions";
import { Route as ListRoute } from "@/app/(application)/warehouse/item-stock/fg/condition/index";
import { Route as DetailRoute } from "@/app/(application)/warehouse/item-stock/fg/condition/$slug";
import { Route as OldListRoute } from "@/app/(application)/warehouse/item-stock/fg/reject/index";
import { Route as OldDetailRoute } from "@/app/(application)/warehouse/item-stock/fg/reject/$slug";

const { itemStockFgRead: read, itemStockFgReject: reject, itemStockFgReturn: returned, itemStockFgReverseReject: reverse } = PERMISSIONS.warehouse;
function guard(route: typeof ListRoute | typeof DetailRoute, permissions: PermissionKey[] | null, role = "STAFF") {
    const store = createStore();
    if (permissions) store.set(currentUserAtom, { id: "u1", email: "a@b.com", status: "ACTIVE", role, permissions, profile: { first_name: "Mika", last_name: null, photo: null } });
    const beforeLoad = route.options.beforeLoad;
    if (typeof beforeLoad !== "function") throw new Error("Missing guard");
    // reason: the guard reads only the store from the router context.
    return () => beforeLoad({ context: { store, queryClient: new QueryClient() } } as never);
}
describe.each([["list", ListRoute], ["detail", DetailRoute]] as const)("%s condition guard", (_name, route) => {
    it("allows bootstrap without a user", () => expect(guard(route, null)).not.toThrow());
    it.each([[[read]], [[reject]], [[returned]], [[read, reverse]]])("rejects insufficient permissions %j", (keys) => expect(guard(route, keys)).toThrow());
    it("allows read with the reject key", () => expect(guard(route, [read, reject])).not.toThrow());
    it("allows read with the return key", () => expect(guard(route, [read, returned])).not.toThrow());
    it("allows super admin", () => expect(guard(route, [], "developer")).not.toThrow());
});

describe("list search", () => {
    it("validates the move and defaults the window with the shared schema (FD04)", () => {
        const validate = ListRoute.options.validateSearch;
        if (typeof validate !== "function") throw new Error("Missing validateSearch");
        expect(validate({ move: "GOOD_RETURN", page: "2" })).toMatchObject({ move: "GOOD_RETURN", page: 2, take: 25 });
        expect(validate({ move: "RETURN_GOOD" })).toHaveProperty("move", undefined);
    });
});

// A redirect route throws in `beforeLoad`; the router reads the target from the thrown object.
function redirectOf(route: typeof OldListRoute | typeof OldDetailRoute, params: Record<string, string>, search: Record<string, unknown> = {}) {
    const beforeLoad = route.options.beforeLoad;
    if (typeof beforeLoad !== "function") throw new Error("Missing redirect");
    try {
        // reason: the redirect reads only the params and the search of the route match.
        beforeLoad({ params, search } as never);
    } catch (thrown) {
        return thrown as { options: { to: string; params?: Record<string, string>; search?: unknown }; isRedirect?: boolean };
    }
    throw new Error("No redirect");
}
describe("old reject routes", () => {
    it("redirects the list to the condition list and keeps the search", () => {
        const redirect = redirectOf(OldListRoute, {}, { search: "GOR", page: 2 });
        expect(redirect.options.to).toBe("/warehouse/item-stock/fg/condition");
        expect(redirect.options.search).toMatchObject({ search: "GOR", page: 2 });
    });
    it("redirects a document to the condition document with the same slug", () => {
        const redirect = redirectOf(OldDetailRoute, { slug: "irj-1" });
        expect(redirect.options.to).toBe("/warehouse/item-stock/fg/condition/$slug");
        expect(redirect.options.params).toEqual({ slug: "irj-1" });
    });
});

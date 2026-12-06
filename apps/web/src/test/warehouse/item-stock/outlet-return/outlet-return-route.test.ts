/** @vitest-environment jsdom */
import { describe, expect, it } from "vitest";
import { QueryClient } from "@tanstack/react-query";
import { isRedirect } from "@tanstack/react-router";
import { createStore } from "jotai";
import { currentUserAtom } from "@/features/auth/auth.store";
import { PERMISSIONS, type PermissionKey } from "@/shared/permissions";
import { Route as ListRoute } from "@/app/(application)/warehouse/item-stock/fg/outlet-return/index";
import { Route as NewRoute } from "@/app/(application)/warehouse/item-stock/fg/outlet-return/new";
import { Route as DetailRoute } from "@/app/(application)/warehouse/item-stock/fg/outlet-return/$slug";

const { itemStockFgRead: read, itemStockFgOutletReturn: outletReturn, itemStockFgReverseReject: reverse } = PERMISSIONS.warehouse;
function guard(route: typeof ListRoute | typeof DetailRoute, permissions: PermissionKey[] | null, role = "STAFF") {
    const store = createStore();
    if (permissions) store.set(currentUserAtom, { id: "u1", email: "a@b.com", status: "ACTIVE", role, permissions, profile: { first_name: "Mika", last_name: null, photo: null } });
    const beforeLoad = route.options.beforeLoad;
    if (typeof beforeLoad !== "function") throw new Error("Missing guard");
    // reason: the guard reads only the store from the router context.
    return () => beforeLoad({ context: { store, queryClient: new QueryClient() } } as never);
}
describe("new route (BR83, AC158)", () => {
    it("redirects to the list: a new receipt is refused from S7f", () => {
        const beforeLoad = NewRoute.options.beforeLoad;
        if (typeof beforeLoad !== "function") throw new Error("Missing guard");
        let thrown: unknown;
        try {
            // reason: the redirect reads no router context.
            beforeLoad({ context: { store: createStore(), queryClient: new QueryClient() } } as never);
        } catch (error) { thrown = error; }
        expect(isRedirect(thrown)).toBe(true);
        expect(isRedirect(thrown) && thrown.options.to).toBe("/warehouse/item-stock/fg/outlet-return");
    });
});

describe.each([["list", ListRoute], ["detail", DetailRoute]] as const)("%s outlet return guard", (_name, route) => {
    it("allows bootstrap without a user", () => expect(guard(route, null)).not.toThrow());
    it.each([[[read]], [[outletReturn]], [[read, reverse]]])("rejects insufficient permissions %j", (keys) => expect(guard(route, keys)).toThrow());
    it("allows read with the outlet return key", () => expect(guard(route, [read, outletReturn])).not.toThrow());
    it("allows super admin", () => expect(guard(route, [], "developer")).not.toThrow());
});

describe("list search", () => {
    it("validates the search with the shared schema and defaults the window (FD04)", () => {
        const validate = ListRoute.options.validateSearch;
        if (typeof validate !== "function") throw new Error("Missing validateSearch");
        expect(validate({ search: "OUT", page: "2" })).toMatchObject({ search: "OUT", page: 2, take: 25 });
        expect(validate({ page: "bad" })).toMatchObject({ page: 1 });
    });
});

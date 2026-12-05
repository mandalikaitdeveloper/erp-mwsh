/** @vitest-environment jsdom */
import { describe, expect, it } from "vitest";
import { QueryClient } from "@tanstack/react-query";
import { createStore } from "jotai";
import { currentUserAtom } from "@/features/auth/auth.store";
import { PERMISSIONS, type PermissionKey } from "@/shared/permissions";
import { Route as ListRoute } from "@/app/(application)/warehouse/item-stock/fg/disposal/index";
import { Route as NewRoute } from "@/app/(application)/warehouse/item-stock/fg/disposal/new";
import { Route as DetailRoute } from "@/app/(application)/warehouse/item-stock/fg/disposal/$slug";
import { Route as EditRoute } from "@/app/(application)/warehouse/item-stock/fg/disposal/$slug_.edit";

const { itemStockFgRead: read, itemStockFgDispose: dispose, itemStockFgApproveDispose: approve, itemStockFgOutletReturn: outletReturn } = PERMISSIONS.warehouse;
function guard(route: typeof ListRoute | typeof NewRoute | typeof DetailRoute | typeof EditRoute, permissions: PermissionKey[] | null, role = "STAFF") {
    const store = createStore();
    if (permissions) store.set(currentUserAtom, { id: "u1", email: "a@b.com", status: "ACTIVE", role, permissions, profile: { first_name: "Mika", last_name: null, photo: null } });
    const beforeLoad = route.options.beforeLoad;
    if (typeof beforeLoad !== "function") throw new Error("Missing guard");
    // reason: the guard reads only the store from the router context.
    return () => beforeLoad({ context: { store, queryClient: new QueryClient() } } as never);
}

describe.each([["list", ListRoute], ["detail", DetailRoute]] as const)("%s disposal guard (read with the dispose key or the approve key)", (_name, route) => {
    it("allows bootstrap without a user", () => expect(guard(route, null)).not.toThrow());
    it.each([[[read]], [[dispose]], [[approve]], [[read, outletReturn]]])("rejects insufficient permissions %j", (keys) => expect(guard(route, keys)).toThrow());
    it.each([[[read, dispose]], [[read, approve]]])("allows %j", (keys) => expect(guard(route, keys)).not.toThrow());
    it("allows super admin", () => expect(guard(route, [], "developer")).not.toThrow());
});

describe.each([["new", NewRoute], ["edit", EditRoute]] as const)("%s disposal guard (read and the dispose key)", (_name, route) => {
    it("allows bootstrap without a user", () => expect(guard(route, null)).not.toThrow());
    it.each([[[read]], [[dispose]], [[read, approve]]])("rejects %j", (keys) => expect(guard(route, keys)).toThrow());
    it("allows read with the dispose key", () => expect(guard(route, [read, dispose])).not.toThrow());
    it("allows super admin", () => expect(guard(route, [], "developer")).not.toThrow());
});

describe("list search", () => {
    it("validates the search with the shared schema and defaults the window (FD04)", () => {
        const validate = ListRoute.options.validateSearch;
        if (typeof validate !== "function") throw new Error("Missing validateSearch");
        expect(validate({ status: "APPROVED", page: "2" })).toMatchObject({ status: "APPROVED", page: 2, take: 25 });
        expect(validate({ page: "bad" })).toMatchObject({ page: 1 });
    });
});

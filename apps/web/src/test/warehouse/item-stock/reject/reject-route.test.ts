/** @vitest-environment jsdom */
import { describe, expect, it } from "vitest";
import { QueryClient } from "@tanstack/react-query";
import { createStore } from "jotai";
import { currentUserAtom } from "@/features/auth/auth.store";
import { PERMISSIONS, type PermissionKey } from "@/shared/permissions";
import { Route as ListRoute } from "@/app/(application)/warehouse/item-stock/fg/reject/index";
import { Route as DetailRoute } from "@/app/(application)/warehouse/item-stock/fg/reject/$slug";

const { itemStockFgRead: read, itemStockFgReject: reject, itemStockFgReverseReject: reverse } = PERMISSIONS.warehouse;
function guard(route: typeof ListRoute | typeof DetailRoute, permissions: PermissionKey[] | null, role = "STAFF") {
    const store = createStore();
    if (permissions) store.set(currentUserAtom, { id: "u1", email: "a@b.com", status: "ACTIVE", role, permissions, profile: { first_name: "Mika", last_name: null, photo: null } });
    const beforeLoad = route.options.beforeLoad;
    if (typeof beforeLoad !== "function") throw new Error("Missing guard");
    // reason: the guard reads only the store from the router context.
    return () => beforeLoad({ context: { store, queryClient: new QueryClient() } } as never);
}
describe.each([["list", ListRoute], ["detail", DetailRoute]] as const)("%s reject guard", (_name, route) => {
    it("allows bootstrap without a user", () => expect(guard(route, null)).not.toThrow());
    it.each([[[read]], [[reject]], [[read, reverse]]])("rejects insufficient permissions %j", (keys) => expect(guard(route, keys)).toThrow());
    it("allows read and reject", () => expect(guard(route, [read, reject])).not.toThrow());
    it("allows super admin", () => expect(guard(route, [], "developer")).not.toThrow());
});

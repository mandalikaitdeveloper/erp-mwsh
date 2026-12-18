// @vitest-environment jsdom
import { createMemoryHistory, createRouter } from "@tanstack/react-router";
import { QueryClient } from "@tanstack/react-query";
import { createStore } from "jotai";
import { describe, expect, it } from "vitest";
import type { AuthUser } from "@/features/auth/auth.schema";
import { currentUserAtom } from "@/features/auth/auth.store";
import { PERMISSIONS, type PermissionKey } from "@/shared/permissions";
import { loaderOutcome, recordingQueryClient } from "@/test/lib/loader-probe";

import { routeTree } from "@/routeTree.gen";
import { Route as ChannelsRoute } from "@/app/(application)/item/issuance/channels/index";
import { channelQueries } from "@/features/item/issuance/channel/channel.queries";
import { guardIssuanceChannelsRoute } from "@/features/item/issuance/channel/channel-route-guards";

// T20 (BR16): the channel screen now lives at /item/issuance/channels. It keeps the key
// inventory:issuance-channel:manage; the route guard is UX only, the API answers 403.
function storeWith(permissions: PermissionKey[]) {
    const store = createStore();
    const user: AuthUser = {
        id: "channel-user",
        email: "channel@example.com",
        status: "ACTIVE",
        role: "STAFF",
        permissions,
        profile: { first_name: "Channel", last_name: null, photo: null },
    };
    store.set(currentUserAtom, user);
    return store;
}

describe("item issuance channels route (T20)", () => {
    it("sits at the item issuance path and no longer at the inventory path", () => {
        const router = createRouter({
            routeTree,
            history: createMemoryHistory({ initialEntries: ["/"] }),
            context: { queryClient: new QueryClient(), store: createStore() },
        });
        const ids = Object.keys(router.routesById);
        expect(ids).toContain("/(application)/item/issuance/channels/");
        expect(ids).not.toContain("/(application)/inventory/issuance/channels/");
        expect(router.routesById["/(application)/item/issuance/channels/"].fullPath).toBe("/item/issuance/channels/");
    });

    it("the guard needs the channel manage key", () => {
        expect(PERMISSIONS.inventory.issuanceChannelManage).toBe("inventory:issuance-channel:manage");
        expect(() => guardIssuanceChannelsRoute(storeWith([]))).toThrow();
        expect(() => guardIssuanceChannelsRoute(storeWith([PERMISSIONS.item.fgIssuanceRead]))).toThrow();
        expect(() => guardIssuanceChannelsRoute(storeWith([PERMISSIONS.inventory.issuanceChannelManage]))).not.toThrow();
    });

    it("the route redirects a user without the key and passes a user with it", () => {
        const beforeLoad = ChannelsRoute.options.beforeLoad;
        if (typeof beforeLoad !== "function") throw new Error("Expected beforeLoad");
        expect(() => beforeLoad({ context: { store: storeWith([]) } } as never)).toThrow();
        expect(() =>
            beforeLoad({ context: { store: storeWith([PERMISSIONS.inventory.issuanceChannelManage]) } } as never),
        ).not.toThrow();
    });

    it("the loader starts the channel list at once and returns nothing", async () => {
        const loader = ChannelsRoute.options.loader;
        const validate = ChannelsRoute.options.validateSearch;
        if (typeof loader !== "function" || typeof validate !== "function") throw new Error("Expected loader");
        const search = validate({});
        const queryClient = recordingQueryClient();
        const run = () => loader({ context: { queryClient }, deps: { search } } as never);

        expect(await loaderOutcome(run)).toBe("resolved");
        expect(queryClient.queries[0]?.queryKey).toEqual(channelQueries.list(search as never).queryKey);
        expect(run()).toBeUndefined();
    });
});

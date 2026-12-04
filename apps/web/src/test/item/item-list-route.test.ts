// @vitest-environment jsdom
import { createMemoryHistory, createRouter } from "@tanstack/react-router";
import { QueryClient } from "@tanstack/react-query";
import { createStore } from "jotai";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiClientError, apiFetch } from "@/lib/api";
import { accessTokenAtom, currentUserAtom } from "@/features/auth/auth.store";
import type { AuthUser } from "@/features/auth/auth.schema";
import { PERMISSIONS } from "@/shared/permissions";
import { toItemQuery } from "@/features/item/components/item-list-state";
import * as fgService from "@/features/item/fg/fg.service";
import * as rmService from "@/features/item/rm/rm.service";

// T21 (A16, AC29, BR27): an invalid list filter in the URL must not reach the list. The parent layout route has no
// validateSearch, so the router merges the raw parent search with the child result. The child must override every key.
let meUser: AuthUser;
vi.mock("@/features/auth/auth.queries", () => ({
    authQueries: { me: (token: string) => ({ queryKey: ["auth", "me", token], queryFn: () => Promise.resolve({ account: meUser }) }) },
}));
vi.mock("@/features/auth/auth.service", () => ({
    refresh: vi.fn(() => Promise.reject(new ApiClientError(401, "No session"))),
    logout: vi.fn(() => Promise.resolve()),
}));
vi.mock("@/lib/api", async (importOriginal) => {
    const actual = await importOriginal<typeof import("@/lib/api")>();
    return { ...actual, apiFetch: vi.fn(async () => ({ items: [], total: 0, page: 1, take: 25, query: {} })) };
});

import { routeTree } from "@/routeTree.gen";

const user = (): AuthUser => ({
    id: "u1",
    email: "a@b.com",
    status: "ACTIVE",
    role: "STAFF",
    permissions: [PERMISSIONS.item.fgRead, PERMISSIONS.item.fgWrite, PERMISSIONS.item.rmRead],
    profile: { first_name: "Mika", last_name: null, photo: null },
});

async function loadRoute(url: string) {
    const account = user();
    meUser = account;
    const store = createStore();
    store.set(accessTokenAtom, "session-token");
    store.set(currentUserAtom, account);
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const router = createRouter({
        routeTree,
        history: createMemoryHistory({ initialEntries: [url] }),
        context: { queryClient, store },
    });
    await router.load();
    const leaf = router.state.matches.at(-1);
    return { router, leaf };
}

/** The search of the matched leaf route as a plain record. The route tree type is not narrowed per leaf here. */
function searchOf(leaf: { search: unknown } | undefined): Record<string, unknown> {
    return (leaf?.search ?? {}) as Record<string, unknown>;
}

/** The searchParams the list service sent to apiFetch in the last call. */
function lastRequestParams() {
    const calls = vi.mocked(apiFetch).mock.calls;
    const [, options] = calls.at(-1) ?? [];
    return (options as { searchParams?: Record<string, unknown> } | undefined)?.searchParams ?? {};
}

beforeEach(() => {
    vi.mocked(apiFetch).mockClear();
});

describe("FG list route search (A16, AC29, BR27)", () => {
    it("drops an invalid size and page from the search the list reads", async () => {
        const { leaf } = await loadRoute("/item/fg?page=abc&size=abc");

        expect(leaf?.routeId).toBe("/(application)/item/fg/");
        expect(leaf?.search).toMatchObject({ page: 1 });
        expect(searchOf(leaf).size).toBeUndefined();
    });

    it("sends no size to the FG list service for ?page=abc&size=abc", async () => {
        const { leaf } = await loadRoute("/item/fg?page=abc&size=abc");

        await fgService.list(toItemQuery(leaf!.search as never, "fg"));

        // apiFetch skips an undefined value, so the request carries no size.
        expect(lastRequestParams().size).toBeUndefined();
        expect(lastRequestParams()).toMatchObject({ page: 1 });
    });

    it("drops an invalid panel and id from the search, so no panel opens", async () => {
        const { leaf } = await loadRoute("/item/fg?panel=bogus&id=abc");

        expect(searchOf(leaf).panel).toBeUndefined();
        expect(searchOf(leaf).id).toBeUndefined();
    });
});

describe("RM list route search (A16, AC29, BR27)", () => {
    it("drops an invalid is_others and unit_id from the search the list reads", async () => {
        const { leaf } = await loadRoute("/item/rm?is_others=abc&unit_id=abc");

        expect(leaf?.routeId).toBe("/(application)/item/rm/");
        expect(searchOf(leaf).is_others).toBeUndefined();
        expect(searchOf(leaf).unit_id).toBeUndefined();
    });

    it("sends no is_others or unit_id to the RM list service for ?is_others=abc&unit_id=abc", async () => {
        const { leaf } = await loadRoute("/item/rm?is_others=abc&unit_id=abc");

        await rmService.list(toItemQuery(leaf!.search as never, "rm"));

        expect(lastRequestParams().is_others).toBeUndefined();
        expect(lastRequestParams().unit_id).toBeUndefined();
    });
});

describe("FG list request supplier and plan purchase (BR11, BR12)", () => {
    it("sends supplier_slug and plan_purchase from the URL to the FG list service", async () => {
        const { leaf } = await loadRoute("/item/fg?supplier_slug=kaca-jaya&plan_purchase=true");

        await fgService.list(toItemQuery(leaf!.search as never, "fg"));

        expect(lastRequestParams()).toMatchObject({ supplier_slug: "kaca-jaya", plan_purchase: true });
    });

    it("drops an invalid plan_purchase so the FG list sends no plan_purchase filter", async () => {
        const { leaf } = await loadRoute("/item/fg?plan_purchase=abc");

        await fgService.list(toItemQuery(leaf!.search as never, "fg"));

        expect(lastRequestParams().plan_purchase).toBeUndefined();
    });
});

describe("RM list request supplier filter (BR12)", () => {
    it("sends supplier_slug but never plan_purchase to the RM list service", async () => {
        const { leaf } = await loadRoute("/item/rm?supplier_slug=kaca-jaya&plan_purchase=true");

        await rmService.list(toItemQuery(leaf!.search as never, "rm"));

        expect(lastRequestParams()).toMatchObject({ supplier_slug: "kaca-jaya" });
        expect(lastRequestParams().plan_purchase).toBeUndefined();
    });
});

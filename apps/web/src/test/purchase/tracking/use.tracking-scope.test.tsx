// @vitest-environment jsdom
import { createStore, Provider } from "jotai";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook } from "@testing-library/react";
import type { ReactNode } from "react";
import { describe, expect, it } from "vitest";
import {
    accessTokenAtom,
    actAsGenerationAtom,
    actAsTokenAtom,
    currentUserAtom,
} from "@/features/auth/auth.store";
import type { AuthUser } from "@/features/auth/auth.schema";
import { purchaseTrackingKeys, trackingDeniedKey, trackingPoSubject } from "@/features/purchase/tracking/tracking.queries";
import {
    trackingAuthScope,
    trackingAuthScopeFromStore,
    useTrackingAuthScope,
    useTrackingScopeCleanup,
    watchTrackingScope,
} from "@/features/purchase/tracking/tracking-scope";

const user = (overrides: Partial<AuthUser> = {}): AuthUser => ({
    id: "u1",
    email: "a@b.com",
    status: "ACTIVE",
    role: "STAFF",
    permissions: ["purchase:tracking:read", "purchase:po:import:read"],
    profile: { first_name: "Mika", last_name: null, photo: null },
    ...overrides,
});

const input = (overrides: Partial<Parameters<typeof trackingAuthScope>[0]> = {}) => ({
    user: user(),
    actAsActive: false,
    generation: 0,
    ...overrides,
});

describe("trackingAuthScope", () => {
    it("is empty without a user, so no tracking query may run", () => {
        expect(trackingAuthScope(input({ user: null }))).toBe("");
    });

    it("separates accounts (AC7, AC20)", () => {
        expect(trackingAuthScope(input({ user: user({ id: "u1" }) }))).not.toBe(trackingAuthScope(input({ user: user({ id: "u2" }) })));
    });

    it("separates an act-as session from the own session of the same account", () => {
        expect(trackingAuthScope(input({ actAsActive: true }))).not.toBe(trackingAuthScope(input()));
    });

    it("separates authorization sessions of one account through the generation", () => {
        expect(trackingAuthScope(input({ generation: 1 }))).not.toBe(trackingAuthScope(input({ generation: 0 })));
    });

    it("separates different effective grants of one account", () => {
        const narrower = user({ permissions: ["purchase:tracking:read", "purchase:po:local:read"] });
        expect(trackingAuthScope(input({ user: narrower }))).not.toBe(trackingAuthScope(input()));
        expect(trackingAuthScope(input({ user: user({ is_system: true }) }))).not.toBe(trackingAuthScope(input()));
    });

    it("holds the exact identity and grants, not a digest, and decodes without ambiguity", () => {
        const scope = trackingAuthScope(input({ user: user({ id: "u1", role: "STAFF", permissions: ["b:read", "a:read"] }), actAsActive: true, generation: 3 }));
        expect(JSON.parse(scope)).toEqual(["u1", true, 3, "STAFF", false, ["a:read", "b:read"]]);
    });

    it("cannot collide for identifiers and grant names that look alike", () => {
        const a = trackingAuthScope(input({ user: user({ id: "u1", permissions: ["x,y"] }) }));
        const b = trackingAuthScope(input({ user: user({ id: "u1", permissions: ["x", "y"] }) }));
        const c = trackingAuthScope(input({ user: user({ id: 'u1","own', permissions: [] }) }));
        const d = trackingAuthScope(input({ user: user({ id: "u1", permissions: [] }) }));
        expect(new Set([a, b, c, d]).size).toBe(4);
    });

    it("ignores the order of the grants", () => {
        const reordered = user({ permissions: ["purchase:po:import:read", "purchase:tracking:read"] });
        expect(trackingAuthScope(input({ user: reordered }))).toBe(trackingAuthScope(input()));
    });
});

describe("trackingAuthScopeFromStore", () => {
    it("follows account, act-as and logout transitions and never contains a token", () => {
        const store = createStore();
        expect(trackingAuthScopeFromStore(store)).toBe("");

        store.set(accessTokenAtom, "secret-access-token");
        store.set(currentUserAtom, user({ id: "own" }));
        const own = trackingAuthScopeFromStore(store);
        expect(own).not.toBe("");
        expect(own).not.toContain("secret-access-token");

        store.set(actAsTokenAtom, "secret-act-as-token");
        store.set(currentUserAtom, user({ id: "target", permissions: ["purchase:tracking:read", "purchase:po:local:read"] }));
        const actAs = trackingAuthScopeFromStore(store);
        expect(actAs).not.toBe(own);
        expect(actAs).not.toContain("secret-act-as-token");

        store.set(actAsTokenAtom, null);
        store.set(currentUserAtom, user({ id: "own" }));
        store.set(actAsGenerationAtom, 1);
        expect(trackingAuthScopeFromStore(store)).not.toBe(own);

        store.set(currentUserAtom, null);
        expect(trackingAuthScopeFromStore(store)).toBe("");
    });
});

describe("tracking scope watch (the session changes outside any tracking screen)", () => {
    const query = { tab: "active" as const, page: 1, take: 25 };

    function setup() {
        const store = createStore();
        store.set(currentUserAtom, user({ id: "a" }));
        const queryClient = new QueryClient();
        const stop = watchTrackingScope(queryClient, store as never);
        return { store, queryClient, stop };
    }

    it("removes the rows and markers of the outgoing scope on a new login and keeps those of the incoming scope, with no tracking layout mounted", () => {
        const { store, queryClient, stop } = setup();
        const scopeA = trackingAuthScopeFromStore(store as never);
        // The incoming scope is known before the transition; its cache is seeded before the transition too.
        const scopeB = trackingAuthScope({ user: user({ id: "b" }), actAsActive: false, generation: 0 });
        expect(scopeB).not.toBe(scopeA);
        const po = trackingPoSubject("po-a");
        queryClient.setQueryData(purchaseTrackingKeys.historyFeed(scopeA, query), { items: [{ slug: "po-a" }] });
        queryClient.setQueryData(trackingDeniedKey(scopeA, po), { denied: true, suspect: false, epoch: 1 });
        queryClient.setQueryData(purchaseTrackingKeys.historyFeed(scopeB, query), { items: [{ slug: "po-of-b" }] });
        queryClient.setQueryData(trackingDeniedKey(scopeB, po), { denied: false, suspect: true, epoch: 2 });

        store.set(currentUserAtom, user({ id: "b" }));
        expect(trackingAuthScopeFromStore(store as never)).toBe(scopeB);
        // The outgoing scope is gone, rows and marker.
        expect(queryClient.getQueryData(purchaseTrackingKeys.historyFeed(scopeA, query))).toBeUndefined();
        expect(queryClient.getQueryData(trackingDeniedKey(scopeA, po))).toBeUndefined();
        // The incoming scope remains, rows and marker.
        expect(queryClient.getQueryData(purchaseTrackingKeys.historyFeed(scopeB, query))).toEqual({ items: [{ slug: "po-of-b" }] });
        expect(queryClient.getQueryData(trackingDeniedKey(scopeB, po))).toEqual({ denied: false, suspect: true, epoch: 2 });
        stop();
    });

    it("clears everything on sign-out, and every act-as transition clears the outgoing scope but keeps the incoming one", () => {
        const { store, queryClient, stop } = setup();
        const scopeA = trackingAuthScopeFromStore(store as never);
        queryClient.setQueryData(purchaseTrackingKeys.detail(scopeA, "po-a"), { slug: "po-a" });

        // Act-as starts: the scope changes (act-as flag); the incoming scope's own rows are kept.
        store.set(actAsTokenAtom, "ACT-AS");
        const scopeActAs = trackingAuthScopeFromStore(store as never);
        expect(scopeActAs).not.toBe(scopeA);
        expect(queryClient.getQueryData(purchaseTrackingKeys.detail(scopeA, "po-a"))).toBeUndefined();
        queryClient.setQueryData(purchaseTrackingKeys.detail(scopeActAs, "po-b"), { slug: "po-b" });

        // The generation moves (act-as ends or a logout): the acted-as rows leave.
        store.set(actAsGenerationAtom, 1);
        store.set(actAsTokenAtom, null);
        expect(queryClient.getQueryData(purchaseTrackingKeys.detail(scopeActAs, "po-b"))).toBeUndefined();

        // Sign-out: scope "" removes every tracking query.
        const scopeNow = trackingAuthScopeFromStore(store as never);
        queryClient.setQueryData(purchaseTrackingKeys.detail(scopeNow, "po-c"), { slug: "po-c" });
        store.set(currentUserAtom, null);
        expect(queryClient.getQueryData(purchaseTrackingKeys.detail(scopeNow, "po-c"))).toBeUndefined();
        stop();
    });

    it("does nothing when the scope does not change, and stops after unsubscribing", () => {
        const { store, queryClient, stop } = setup();
        const scopeA = trackingAuthScopeFromStore(store as never);
        queryClient.setQueryData(purchaseTrackingKeys.detail(scopeA, "po-a"), { slug: "po-a" });
        // A new object for the same account and grants: same scope.
        store.set(currentUserAtom, user({ id: "a" }));
        expect(queryClient.getQueryData(purchaseTrackingKeys.detail(scopeA, "po-a"))).toEqual({ slug: "po-a" });
        stop();
        store.set(currentUserAtom, user({ id: "b" }));
        expect(queryClient.getQueryData(purchaseTrackingKeys.detail(scopeA, "po-a"))).toEqual({ slug: "po-a" });
    });
});

describe("tracking cache cleanup", () => {
    function setup() {
        const store = createStore();
        store.set(currentUserAtom, user({ id: "a" }));
        const queryClient = new QueryClient();
        const wrapper = ({ children }: { children: ReactNode }) => (
            <Provider store={store}><QueryClientProvider client={queryClient}>{children}</QueryClientProvider></Provider>
        );
        return { store, queryClient, wrapper };
    }

    it("exposes the current scope to hooks", () => {
        const { store, wrapper } = setup();
        const { result } = renderHook(() => useTrackingAuthScope(), { wrapper });
        const first = result.current;
        expect(first).toBe(trackingAuthScopeFromStore(store));
        act(() => { store.set(currentUserAtom, user({ id: "b" })); });
        expect(result.current).not.toBe(first);
    });

    it("removes tracking rows of an earlier scope when the effective identity changes, and keeps other modules", () => {
        const { store, queryClient, wrapper } = setup();
        const scopeA = trackingAuthScopeFromStore(store);
        const query = { tab: "active" as const, page: 1, take: 25 };
        queryClient.setQueryData(purchaseTrackingKeys.historyFeed(scopeA, query), { items: [{ slug: "po-of-a" }] });
        queryClient.setQueryData(purchaseTrackingKeys.detail(scopeA, "po-a"), { slug: "po-a" });
        queryClient.setQueryData(["purchase-po", "list"], { keep: true });

        renderHook(() => useTrackingScopeCleanup(), { wrapper });
        expect(queryClient.getQueryData(purchaseTrackingKeys.historyFeed(scopeA, query))).toBeDefined();

        act(() => { store.set(currentUserAtom, user({ id: "b" })); });
        expect(queryClient.getQueryData(purchaseTrackingKeys.historyFeed(scopeA, query))).toBeUndefined();
        expect(queryClient.getQueryData(purchaseTrackingKeys.detail(scopeA, "po-a"))).toBeUndefined();
        expect(queryClient.getQueryData(["purchase-po", "list"])).toEqual({ keep: true });
    });

    it("removes the access marker of an earlier scope with its rows, and keeps the marker of the live scope", () => {
        const { store, queryClient, wrapper } = setup();
        const scopeA = trackingAuthScopeFromStore(store);
        const po = trackingPoSubject("po-a");
        queryClient.setQueryData(trackingDeniedKey(scopeA, po), { denied: true, suspect: false, epoch: 1 });
        renderHook(() => useTrackingScopeCleanup(), { wrapper });
        // The marker of the live scope stays as long as the scope is live.
        expect(queryClient.getQueryData(trackingDeniedKey(scopeA, po))).toEqual({ denied: true, suspect: false, epoch: 1 });

        let scopeB = "";
        act(() => {
            store.set(currentUserAtom, user({ id: "b" }));
            scopeB = trackingAuthScopeFromStore(store);
        });
        expect(queryClient.getQueryData(trackingDeniedKey(scopeA, po))).toBeUndefined();
        expect(queryClient.getQueryData(trackingDeniedKey(scopeB, po))).toBeUndefined();
    });

    it("keeps the markers the incoming scope already holds when the outgoing scope is cleared", () => {
        const { store, queryClient, wrapper } = setup();
        const scopeA = trackingAuthScopeFromStore(store);
        const po = trackingPoSubject("po-a");
        queryClient.setQueryData(trackingDeniedKey(scopeA, po), { denied: true, suspect: false, epoch: 1 });
        renderHook(() => useTrackingScopeCleanup(), { wrapper });

        act(() => {
            store.set(currentUserAtom, user({ id: "b" }));
            // The loader of the incoming identity records its own marker before the cleanup effect runs.
            queryClient.setQueryData(trackingDeniedKey(trackingAuthScopeFromStore(store), po), { denied: false, suspect: true, epoch: 1 });
        });
        expect(queryClient.getQueryData(trackingDeniedKey(scopeA, po))).toBeUndefined();
        expect(queryClient.getQueryData(trackingDeniedKey(trackingAuthScopeFromStore(store), po))).toEqual({ denied: false, suspect: true, epoch: 1 });
    });

    it("never deletes a query that the new identity adds before the cleanup effect has run", () => {
        const { store, queryClient, wrapper } = setup();
        const scopeA = trackingAuthScopeFromStore(store);
        renderHook(() => useTrackingScopeCleanup(), { wrapper });
        queryClient.setQueryData(purchaseTrackingKeys.detail(scopeA, "po-a"), { slug: "po-of-a" });

        let scopeB = "";
        act(() => {
            store.set(currentUserAtom, user({ id: "b" }));
            scopeB = trackingAuthScopeFromStore(store);
            // The loader of the new identity stores its row while the layout still holds the previous scope.
            queryClient.setQueryData(purchaseTrackingKeys.detail(scopeB, "po-b"), { slug: "po-of-b" });
        });
        expect(queryClient.getQueryData(purchaseTrackingKeys.detail(scopeB, "po-b"))).toEqual({ slug: "po-of-b" });
        expect(queryClient.getQueryData(purchaseTrackingKeys.detail(scopeA, "po-a"))).toBeUndefined();
    });

    it("keeps rows of the current scope that exist when the layout mounts", () => {
        const { store, queryClient, wrapper } = setup();
        const scope = trackingAuthScopeFromStore(store);
        queryClient.setQueryData(purchaseTrackingKeys.detail(scope, "po-a"), { slug: "po-a" });
        renderHook(() => useTrackingScopeCleanup(), { wrapper });
        expect(queryClient.getQueryData(purchaseTrackingKeys.detail(scope, "po-a"))).toEqual({ slug: "po-a" });
    });

    it("removes rows of an earlier scope that were stored before the layout mounted", () => {
        const { store, queryClient, wrapper } = setup();
        queryClient.setQueryData(purchaseTrackingKeys.detail("old-scope", "po-a"), { slug: "po-a" });
        renderHook(() => useTrackingScopeCleanup(), { wrapper });
        expect(queryClient.getQueryData(purchaseTrackingKeys.detail("old-scope", "po-a"))).toBeUndefined();
        expect(store.get(currentUserAtom)?.id).toBe("a");
    });
});

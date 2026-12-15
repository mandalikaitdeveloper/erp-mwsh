// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createStore } from "jotai";
import { isRedirect } from "@tanstack/react-router";
import { describe, expect, it } from "vitest";
import { Route as ListRoute } from "@/app/(application)/qc/penyerahan/index";
import { Route as DetailRoute } from "@/app/(application)/qc/penyerahan/$slug";
import { currentUserAtom } from "@/features/auth/auth.store";
import type { AuthUser } from "@/features/auth/auth.schema";
import { penyerahanQueries } from "@/features/qc/penyerahan/penyerahan.queries";
import { SIDEBAR_GROUPS, filterSidebarGroups, type SidebarItemConfig } from "@/components/layout/sidebar.config";
import { PERMISSIONS } from "@/shared/permissions";
import { loaderOutcome, recordingQueryClient } from "@/test/lib/loader-probe";

type BeforeLoadContext = Parameters<NonNullable<typeof ListRoute.options.beforeLoad>>[0];

const makeUser = (permissions: AuthUser["permissions"]): AuthUser => ({
    id: "u1",
    email: "a@b.com",
    status: "ACTIVE",
    role: "STAFF",
    permissions,
    profile: { first_name: "Mika", last_name: null, photo: null },
});

function routeContext(user: AuthUser | null): BeforeLoadContext {
    const store = createStore();
    if (user) store.set(currentUserAtom, user);
    // reason: the guard reads only `context.store`; the rest of the router context is not built here.
    return { context: { store } } as unknown as BeforeLoadContext;
}

// Each guard runs the real route `beforeLoad` with a context that holds only the store.
const guards: ReadonlyArray<readonly [string, (context: BeforeLoadContext) => unknown]> = [
    ["list", (context) => ListRoute.options.beforeLoad?.(context)],
    // reason: the detail route has its own context type; the guard reads only `context.store`.
    ["detail", (context) => DetailRoute.options.beforeLoad?.(context as never)],
];

describe.each(guards)("Penyerahan %s route guard", (_name, runGuard) => {
    it("allows a holder of qc:penyerahan:read", () => {
        expect(() => runGuard(routeContext(makeUser([PERMISSIONS.qc.penyerahanRead])))).not.toThrow();
    });

    it("redirects a user with only the submit key", () => {
        try {
            runGuard(routeContext(makeUser([PERMISSIONS.qc.penyerahanSubmit])));
            expect.fail("Expected the guard to throw a redirect");
        } catch (error) {
            expect(isRedirect(error)).toBe(true);
        }
    });
});

describe("Penyerahan list route search and loader (AC67)", () => {
    const validate = (raw: Record<string, unknown>) => {
        const validateSearch = ListRoute.options.validateSearch;
        if (typeof validateSearch !== "function") throw new Error("Expected the route validateSearch function");
        return validateSearch(raw) as Parameters<typeof penyerahanQueries.list>[0];
    };

    it("reads search, status, destination_kind and page from the URL with the shared schema", () => {
        expect(validate({ search: "QCP", status: "DRAFT", destination_kind: "FG", page: "2" })).toMatchObject({
            search: "QCP",
            status: "DRAFT",
            destination_kind: "FG",
            page: 2,
        });
    });

    it("drops an invalid status and keeps the page default", () => {
        const search = validate({ status: "NOPE" });
        expect(search.status).toBeUndefined();
        expect(search.page).toBe(1);
    });

    it("starts the page 1 query with take 50 and returns at once", async () => {
        const queryClient = recordingQueryClient();
        const search = validate({});
        const loader = ListRoute.options.loader;
        if (typeof loader !== "function") throw new Error("Expected the route loader function");

        // reason: the loader reads only `context.queryClient` and `deps.search`.
        const outcome = await loaderOutcome(() => loader({ context: { queryClient }, deps: { search } } as never));

        expect(outcome).toBe("resolved");
        expect(queryClient.queries).toHaveLength(1);
        expect(queryClient.queries[0]?.queryKey).toEqual(penyerahanQueries.list(search).queryKey);
        expect(JSON.stringify(queryClient.queries[0]?.queryKey)).toContain('"take":50');
    });
});

describe("Penyerahan menu item", () => {
    const leaves = (items: SidebarItemConfig[]): SidebarItemConfig[] =>
        items.flatMap((item) => [...(item.url ? [item] : []), ...leaves(item.items ?? [])]);
    const entries = (groups: typeof SIDEBAR_GROUPS) => groups.flatMap((group) => leaves(group.items)).filter((item) => item.url === "/qc/penyerahan");

    it("has one entry titled Penyerahan gated by qc:penyerahan:read", () => {
        const found = entries(SIDEBAR_GROUPS);
        expect(found).toHaveLength(1);
        expect(found[0]?.title).toBe("Penyerahan");
        expect(found[0]?.perm).toBe(PERMISSIONS.qc.penyerahanRead);
    });

    it("shows only with the key", () => {
        const allowed = filterSidebarGroups(SIDEBAR_GROUPS, (perm) => [perm].flat().includes(PERMISSIONS.qc.penyerahanRead));
        const denied = filterSidebarGroups(SIDEBAR_GROUPS, () => false);
        expect(entries(allowed)).toHaveLength(1);
        expect(entries(denied)).toHaveLength(0);
    });
});

describe("Incoming Penyerahan section link", () => {
    it("uses the typed router Link, not a plain anchor", () => {
        const source = readFileSync(join(process.cwd(), "src/features/qc/incoming/components/incoming-penyerahan-section.tsx"), "utf8");
        expect(source).toContain("/qc/penyerahan/$slug");
        expect(source).not.toMatch(/<a\s/);
    });
});

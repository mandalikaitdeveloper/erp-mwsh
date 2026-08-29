// @vitest-environment jsdom
import { createStore } from "jotai";
import { isRedirect } from "@tanstack/react-router";
import { describe, expect, it, vi } from "vitest";
import { Route as FragranceRoute } from "@/app/(application)/purchase/candidates/fragrance/index";
import { Route as LocalRoute } from "@/app/(application)/purchase/candidates/general-local/index";
import { Route as ImportRoute } from "@/app/(application)/purchase/candidates/general-import/index";
import { currentUserAtom } from "@/features/auth/auth.store";
import { PERMISSIONS } from "@/shared/permissions";
import type { AuthUser } from "@/features/auth/auth.schema";

const queries = { fragrance: vi.fn(), generalLocal: vi.fn(), generalImport: vi.fn() };
vi.mock("@/features/purchase/po/candidates/candidates.queries", async (importOriginal) => { const actual = await importOriginal<typeof import("@/features/purchase/po/candidates/candidates.queries")>(); return { ...actual, candidatesQueries: { ...actual.candidatesQueries, fragrance: (query: unknown) => { queries.fragrance(query); return { queryKey: ["fragrance"], queryFn: vi.fn() }; }, generalLocal: (query: unknown) => { queries.generalLocal(query); return { queryKey: ["local"], queryFn: vi.fn() }; }, generalImport: (query: unknown) => { queries.generalImport(query); return { queryKey: ["import"], queryFn: vi.fn() }; } } }; });
function user(permissions: string[] = []): AuthUser { return { id: "u1", email: "a@b.com", status: "ACTIVE", role: "STAFF", permissions, profile: { first_name: "Mika", last_name: null, photo: null } }; }
function ctx(value: AuthUser) { const store = createStore(); store.set(currentUserAtom, value); return { context: { store } }; }
function redirects(call: () => unknown) { try { call(); expect.fail("expected redirect"); } catch (error) { expect(isRedirect(error)).toBe(true); } }
describe("purchase RM candidate route guards", () => {
    it("guards fragrance separately and general buckets with general permission", () => {
        redirects(() => FragranceRoute.options.beforeLoad?.(ctx(user()) as never));
        expect(() => FragranceRoute.options.beforeLoad?.(ctx(user([PERMISSIONS.purchase.candidatesFragranceRead])) as never)).not.toThrow();
        redirects(() => LocalRoute.options.beforeLoad?.(ctx(user([PERMISSIONS.purchase.candidatesFragranceRead])) as never));
        expect(() => ImportRoute.options.beforeLoad?.(ctx(user([PERMISSIONS.purchase.candidatesGeneralRead])) as never)).not.toThrow();
    });
    it("loaders use their bucket query options", async () => {
        for (const route of [FragranceRoute, LocalRoute, ImportRoute]) { if (typeof route.options.loader !== "function") throw new Error("loader missing"); await route.options.loader({ context: { queryClient: { ensureQueryData: (option: unknown) => option } } } as never); }
        expect(queries.fragrance).toHaveBeenCalled(); expect(queries.generalLocal).toHaveBeenCalled(); expect(queries.generalImport).toHaveBeenCalled();
    });
});

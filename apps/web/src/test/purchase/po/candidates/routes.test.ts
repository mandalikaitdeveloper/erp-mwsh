// @vitest-environment jsdom
import { createStore } from "jotai";
import { isRedirect } from "@tanstack/react-router";
import { describe, expect, it, vi, beforeEach } from "vitest";
import { Route as FragranceRoute } from "@/app/(application)/purchase/candidates/fragrance/index";
import { Route as LocalRoute } from "@/app/(application)/purchase/candidates/general-local/index";
import { Route as ImportRoute } from "@/app/(application)/purchase/candidates/general-import/index";
import { currentUserAtom } from "@/features/auth/auth.store";
import { PERMISSIONS } from "@/shared/permissions";
import type { AuthUser } from "@/features/auth/auth.schema";

const queries = { fragrance: vi.fn(), generalLocal: vi.fn(), generalImport: vi.fn() };
vi.mock("@/features/purchase/po/candidates/candidates.queries", async (importOriginal) => {
    const actual = await importOriginal<typeof import("@/features/purchase/po/candidates/candidates.queries")>();
    const option = (key: string) => ({ queryKey: [key], queryFn: vi.fn() });
    return {
        ...actual,
        candidatesQueries: {
            ...actual.candidatesQueries,
            fragrance: (query: { month: number; year: number }) => { queries.fragrance(query); return option("fragrance"); },
            generalLocal: (query: { month: number; year: number }) => { queries.generalLocal(query); return option("local"); },
            generalImport: (query: { month: number; year: number }) => { queries.generalImport(query); return option("import"); },
        },
    };
});

function user(permissions: string[] = []): AuthUser { return { id: "u1", email: "a@b.com", status: "ACTIVE", role: "STAFF", permissions, profile: { first_name: "Mika", last_name: null, photo: null } }; }
function ctx(value: AuthUser) { const store = createStore(); store.set(currentUserAtom, value); return { context: { store } }; }
function expectRedirect(callback: () => unknown) { try { callback(); expect.fail("expected redirect"); } catch (error) { expect(isRedirect(error)).toBe(true); } }
const period = { month: new Date().getMonth() + 1, year: new Date().getFullYear() };

describe("purchase RM candidate route guards", () => {
    beforeEach(() => { queries.fragrance.mockClear(); queries.generalLocal.mockClear(); queries.generalImport.mockClear(); });
    it("denies fragrance without permission", () => expectRedirect(() => FragranceRoute.options.beforeLoad?.(ctx(user()) as never)));
    it("denies general permission on fragrance", () => expectRedirect(() => FragranceRoute.options.beforeLoad?.(ctx(user([PERMISSIONS.purchase.candidatesGeneralRead])) as never)));
    it("denies purchase PO read on fragrance", () => expectRedirect(() => FragranceRoute.options.beforeLoad?.(ctx(user([PERMISSIONS.purchase.poRead])) as never)));
    it("denies fragrance permission on general routes", () => {
        expectRedirect(() => LocalRoute.options.beforeLoad?.(ctx(user([PERMISSIONS.purchase.candidatesFragranceRead])) as never));
        expectRedirect(() => ImportRoute.options.beforeLoad?.(ctx(user([PERMISSIONS.purchase.candidatesFragranceRead])) as never));
    });
    it("accepts each route's correct permission", () => {
        expect(() => FragranceRoute.options.beforeLoad?.(ctx(user([PERMISSIONS.purchase.candidatesFragranceRead])) as never)).not.toThrow();
        expect(() => LocalRoute.options.beforeLoad?.(ctx(user([PERMISSIONS.purchase.candidatesGeneralRead])) as never)).not.toThrow();
        expect(() => ImportRoute.options.beforeLoad?.(ctx(user([PERMISSIONS.purchase.candidatesGeneralRead])) as never)).not.toThrow();
    });
    it("each loader calls only its corresponding query factory with the current period", async () => {
        const queryClient = { ensureQueryData: vi.fn((option: unknown) => option) };
        for (const route of [FragranceRoute, LocalRoute, ImportRoute]) {
            if (typeof route.options.loader !== "function") throw new Error("loader missing");
            await route.options.loader({ context: { queryClient } } as never);
        }
        expect(queries.fragrance).toHaveBeenCalledWith(period);
        expect(queries.generalLocal).toHaveBeenCalledWith(period);
        expect(queries.generalImport).toHaveBeenCalledWith(period);
        expect(queries.fragrance).toHaveBeenCalledTimes(1);
        expect(queries.generalLocal).toHaveBeenCalledTimes(1);
        expect(queries.generalImport).toHaveBeenCalledTimes(1);
    });
});

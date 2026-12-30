// @vitest-environment jsdom
import { createStore } from "jotai";
import { describe, expect, it, vi } from "vitest";
import { QueryClient } from "@tanstack/react-query";
import type { AuthUser } from "@/features/auth/auth.schema";
import { currentUserAtom } from "@/features/auth/auth.store";
import { PERMISSIONS } from "@/shared/permissions";

const serviceMock = vi.hoisted(() => ({ read: vi.fn() }));
vi.mock("@/features/forecast/recommendation/purchase-estimate/purchase-estimate.service", () => serviceMock);

import { Route } from "@/app/(application)/forecast/purchase-estimate";
import { purchaseEstimateKeys } from "@/features/forecast/recommendation/purchase-estimate/purchase-estimate.queries";

function makeUser(permissions: string[]): AuthUser {
    return {
        id: "u1",
        email: "a@b.com",
        status: "ACTIVE",
        role: "STAFF",
        permissions,
        profile: { first_name: "Mika", last_name: null, photo: null },
    };
}

function guard(permissions: string[]) {
    const store = createStore();
    store.set(currentUserAtom, makeUser(permissions));
    const beforeLoad = Route.options.beforeLoad;
    if (typeof beforeLoad !== "function") throw new Error("Expected the purchase-estimate beforeLoad function");
    return () => beforeLoad({ context: { store } } as never);
}

function validate(raw: Record<string, unknown>) {
    const validateSearch = Route.options.validateSearch;
    if (typeof validateSearch !== "function") throw new Error("Expected the purchase-estimate validateSearch function");
    return validateSearch(raw) as { kind: string; key: string; month: number; year: number };
}

describe("purchase-estimate route", () => {
    it("AC1: a holder of the purchase-estimate key passes the guard (BR1)", () => {
        expect(guard([PERMISSIONS.forecastRm.purchaseEstimateRead])).not.toThrow();
    });

    it("AC2: a token with forecast:rm:read only is redirected (FS01)", () => {
        expect(guard([PERMISSIONS.forecastRm.read])).toThrow();
    });

    it("AC3: without params the route loads the current month and FFO (BR2)", () => {
        vi.useFakeTimers({ now: new Date("2027-01-15T03:00:00Z") });
        try {
            expect(validate({})).toEqual({ kind: "RM_GROUP", key: "FFO", month: 1, year: 2027 });
        } finally {
            vi.useRealTimers();
        }
    });

    it("AC3: a bad param falls back to its default and keeps the valid ones", () => {
        vi.useFakeTimers({ now: new Date("2027-01-15T03:00:00Z") });
        try {
            expect(validate({ month: "13", year: "abc", kind: "RM_GROUP", key: "FP_LOCAL" })).toEqual({
                kind: "RM_GROUP",
                key: "FP_LOCAL",
                month: 1,
                year: 2027,
            });
        } finally {
            vi.useRealTimers();
        }
    });

    it("FD07: the loader prefetches through the query factory and never waits", () => {
        const loader = Route.options.loader;
        if (typeof loader !== "function") throw new Error("Expected the purchase-estimate loader function");
        serviceMock.read.mockReturnValue(new Promise(() => undefined));
        const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
        const search = { kind: "RM_GROUP", key: "FFO", month: 1, year: 2027 } as const;
        const result = loader({ context: { queryClient }, deps: { search } } as never);
        expect(result).toBeUndefined();
        expect(serviceMock.read).toHaveBeenCalledWith(search);
        expect(queryClient.getQueryCache().find({ queryKey: purchaseEstimateKeys.detail(search) })).toBeDefined();
    });
});

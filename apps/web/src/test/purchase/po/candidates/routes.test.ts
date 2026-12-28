// @vitest-environment jsdom
import { isRedirect } from "@tanstack/react-router";
import { createStore } from "jotai";
import { describe, expect, it } from "vitest";
import { currentUserAtom } from "@/features/auth/auth.store";
import { LEGACY_CANDIDATE_KEYS, legacyCandidateCategories } from "@/features/purchase/po/candidates/candidates.access";
import { requireLegacyCandidatesCategory } from "@/features/purchase/po/candidates/candidates.legacy-guard";
import { PERMISSIONS } from "@/shared/permissions";
import { Route as FragranceRoute } from "@/app/(application)/purchase/candidates/fragrance/index";
import { Route as LocalRoute } from "@/app/(application)/purchase/candidates/general-local/index";
import { Route as ImportRoute } from "@/app/(application)/purchase/candidates/general-import/index";

function expectRedirect(callback: () => unknown): void {
    try {
        callback();
        expect.fail("expected redirect");
    } catch (error) {
        expect(isRedirect(error)).toBe(true);
    }
}

describe("removed standalone RM candidate pages", () => {
    it("redirects every legacy candidate URL to its Purchase Draft category page", () => {
        expectRedirect(() => FragranceRoute.options.beforeLoad?.({} as never));
        expectRedirect(() => LocalRoute.options.beforeLoad?.({} as never));
        expectRedirect(() => ImportRoute.options.beforeLoad?.({} as never));
    });

    it("does not retain standalone candidate loaders", () => {
        expect(FragranceRoute.options.loader).toBeUndefined();
        expect(LocalRoute.options.loader).toBeUndefined();
        expect(ImportRoute.options.loader).toBeUndefined();
    });
});

/** The redirect that a callback throws; fails the test when it throws anything else or nothing. */
function redirectOf(callback: () => unknown): { to?: string; search?: Record<string, unknown> } {
    try {
        callback();
    } catch (error) {
        if (isRedirect(error)) return error.options as { to?: string; search?: Record<string, unknown> };
        throw error;
    }
    return expect.fail("expected redirect");
}

describe("old candidate URLs open Kandidat WO Lama (T47, BR17)", () => {
    it.each([
        ["FRAGRANCE", FragranceRoute],
        ["LOCAL", LocalRoute],
        ["IMPORT", ImportRoute],
    ] as const)("sends the %s URL to /purchase/candidates with its category", (category, route) => {
        const target = redirectOf(() => route.options.beforeLoad?.({} as never));
        expect(target.to).toBe("/purchase/candidates");
        expect(target.search).toEqual({ category });
    });
});

function storeWith(permissions: string[]) {
    const store = createStore();
    store.set(currentUserAtom, { id: "a", email: "a@test.local", status: "ACTIVE", role: "STAFF", permissions, profile: { first_name: "A", last_name: null, photo: null } });
    return store;
}

describe("categories of Kandidat WO Lama (BR17, AC32)", () => {
    const holds = (...keys: string[]) => (key: string) => keys.includes(key);

    it("lists a category only with a candidate key and its read key", () => {
        expect(legacyCandidateCategories(holds(PERMISSIONS.purchase.localCandidateApprove))).toEqual([]);
        expect(legacyCandidateCategories(holds(PERMISSIONS.purchase.localRead))).toEqual([]);
        expect(legacyCandidateCategories(holds(PERMISSIONS.purchase.localRead, PERMISSIONS.purchase.localCandidateCorrection))).toEqual(["LOCAL"]);
        expect(legacyCandidateCategories(holds(
            PERMISSIONS.purchase.importRead, PERMISSIONS.purchase.importCandidateApprove,
            PERMISSIONS.purchase.fragranceRead, PERMISSIONS.purchase.fragranceCandidateApprove,
            PERMISSIONS.purchase.localCandidateApprove,
        ))).toEqual(["FRAGRANCE", "IMPORT"]);
    });

    it("gives a Forecast key no category: the page is for the old purchase keys only", () => {
        expect(legacyCandidateCategories(holds(PERMISSIONS.forecastRm.submit, PERMISSIONS.forecastRm.approve))).toEqual([]);
    });

    it("names the six candidate keys that open the sidebar item", () => {
        expect([...LEGACY_CANDIDATE_KEYS].sort()).toEqual([
            PERMISSIONS.purchase.fragranceCandidateApprove, PERMISSIONS.purchase.fragranceCandidateCorrection,
            PERMISSIONS.purchase.importCandidateApprove, PERMISSIONS.purchase.importCandidateCorrection,
            PERMISSIONS.purchase.localCandidateApprove, PERMISSIONS.purchase.localCandidateCorrection,
        ].sort());
    });
});

describe("guard of /purchase/candidates (FS01: UX only, the API decides)", () => {
    const pair = [PERMISSIONS.purchase.localRead, PERMISSIONS.purchase.localCandidateApprove];

    it("lets a holder of the pair open its category", () => {
        expect(() => requireLegacyCandidatesCategory(storeWith(pair), { category: "LOCAL" })).not.toThrow();
    });

    it("sends a URL without a category to the first category of the picker", () => {
        const target = redirectOf(() => requireLegacyCandidatesCategory(storeWith(pair), {}));
        expect(target.to).toBe("/purchase/candidates");
        expect(target.search).toEqual({ category: "LOCAL" });
    });

    it("answers 403 for a category outside the picker", () => {
        expect(() => requireLegacyCandidatesCategory(storeWith(pair), { category: "FRAGRANCE" })).toThrow(/Permission required/);
    });

    it("answers 403 for a token with no pair, and a read key alone is not a pair", () => {
        expect(() => requireLegacyCandidatesCategory(storeWith([PERMISSIONS.purchase.localRead]), {})).toThrow(/Permission required/);
    });

    it("does nothing before the session loads", () => {
        expect(() => requireLegacyCandidatesCategory(createStore(), { category: "LOCAL" })).not.toThrow();
    });
});

// @vitest-environment jsdom
// T65 sweep (L230, FA01, FU01): the permission matrix of ui.md for the Purchase screens, one case per role and cell.
// Roles: README → Actors and permissions. Cells: `allow` or `deny`, including the `deny` cells.
//   - "see the Kandidat WO totals" (tab Kebutuhan WO): `forecast:rm:submit` or `forecast:rm:approve`; Purchase is `deny`
//     for new-flow units, and `allow` only through an old candidate key plus the read key for legacy units (BR27).
//   - "work on a Draft PO, see Sumber": the PO detail route needs the read key of the category.
import { createStore } from "jotai";
import { isRedirect } from "@tanstack/react-router";
import { describe, expect, it } from "vitest";
import { Route as PurchaseOrderListRoute } from "@/app/(application)/purchase/po/index";
import { Route as PurchaseOrderDetailRoute } from "@/app/(application)/purchase/po/$slug/index";
import { currentUserAtom } from "@/features/auth/auth.store";
import { holdsWoTabForecastKey, woTabCategories } from "@/features/purchase/po/candidates/candidates.access";
import { PERMISSIONS, type PermissionKey } from "@/shared/permissions";
import type { AuthUser } from "@/features/auth/auth.schema";
import { ApiClientError } from "@/lib/api";

type Role = { name: string; keys: PermissionKey[]; totals: boolean; detail: boolean };

const P = PERMISSIONS;
const FORECAST_READ = [P.forecastRm.read, P.prodev.read];
const PURCHASE_WORK = [P.purchase.localRead, P.purchase.localWrite, P.purchase.localDelete, P.purchase.localOrder];

/** `totals`: the cell "see the Kandidat WO totals" for a new-flow unit. `detail`: the cell "work on a Draft PO, see Sumber". */
const ROLES: Role[] = [
    { name: "PPIC", keys: [...FORECAST_READ, P.forecastRm.submit, P.forecastRm.workOrderWrite, P.prodev.manage], totals: true, detail: false },
    { name: "Manager SC", keys: [...FORECAST_READ, P.forecastRm.approve], totals: true, detail: false },
    { name: "Both", keys: [...FORECAST_READ, P.forecastRm.submit, P.forecastRm.approve], totals: true, detail: false },
    { name: "Purchase", keys: PURCHASE_WORK, totals: false, detail: true },
    { name: "Reader", keys: FORECAST_READ, totals: false, detail: false },
    { name: "Admin Forecast", keys: [P.forecastRm.unfinalize], totals: false, detail: false },
    { name: "Admin Kurs", keys: [P.master.exchangeRateRefresh], totals: false, detail: false },
];

const makeUser = (permissions: string[]): AuthUser => ({
    id: "u1",
    email: "a@b.com",
    status: "ACTIVE",
    role: "STAFF",
    permissions,
    profile: { first_name: "Mika", last_name: null, photo: null },
});
const routeContext = (permissions: string[]) => {
    const store = createStore();
    store.set(currentUserAtom, makeUser(permissions));
    return { context: { store } };
};
const holds = (keys: readonly string[]) => (key: PermissionKey) => keys.includes(key);

function isForbidden(invoke: () => unknown): boolean {
    try {
        invoke();
    } catch (error) {
        return error instanceof ApiClientError && error.status === 403;
    }
    return false;
}
function redirectOf(invoke: () => unknown): { to: string; search: Record<string, unknown> } | null {
    try {
        invoke();
    } catch (error) {
        if (isRedirect(error)) return (error as unknown as { options: { to: string; search: Record<string, unknown> } }).options;
        throw error;
    }
    return null;
}

describe("Kandidat WO totals: the matrix cell per role (FA01, AC28b, BR21)", () => {
    it.each(ROLES)("$name: the picker of the tab follows the Forecast key rule (allow: $totals)", ({ keys, totals }) => {
        expect(holdsWoTabForecastKey(holds(keys))).toBe(totals);
        expect(woTabCategories(holds(keys))).toEqual(totals ? ["FRAGRANCE", "IMPORT", "LOCAL"] : []);
    });

    it.each(ROLES)("$name: the route guard of the tab for the URL category LOCAL (allow: $totals)", ({ keys, totals }) => {
        const enter = () => PurchaseOrderListRoute.options.beforeLoad?.({ ...routeContext(keys), search: { category: "LOCAL", wo_month: 1, wo_year: 2027 } } as never);
        if (totals) {
            expect(isForbidden(enter)).toBe(false);
            expect(redirectOf(enter)).toBeNull();
            return;
        }
        // No category on the tab. A read-only Purchase role lands on the Draf tab (AC28b UI); a token with no PO read key gets 403.
        if (keys.includes(P.purchase.localRead)) expect(redirectOf(enter)).toMatchObject({ to: "/purchase/po", search: { category: "LOCAL", status: "DRAFT" } });
        else expect(isForbidden(enter)).toBe(true);
    });

    it("the Purchase role with an old candidate key and the read key reaches the tab for legacy units only (BR27, AC27)", () => {
        const keys = [...PURCHASE_WORK, P.purchase.localCandidateApprove];
        expect(holdsWoTabForecastKey(holds(keys))).toBe(false);
        expect(woTabCategories(holds(keys))).toEqual(["LOCAL"]);
    });

    it("the Purchase role with the correction key and the read key also reaches the tab for legacy units (AC27c)", () => {
        const keys = [P.purchase.fragranceRead, P.purchase.fragranceCandidateCorrection];
        expect(woTabCategories(holds(keys))).toEqual(["FRAGRANCE"]);
    });

    it("an old candidate key of a category without the read key of it never opens the category (R25)", () => {
        expect(woTabCategories(holds([P.purchase.localCandidateApprove, P.purchase.importRead]))).toEqual([]);
    });
});

describe("PO detail and Sumber: the matrix cell per role (FU01, AC29)", () => {
    it.each(ROLES)("$name: the detail route is open only with the read key of the category (allow: $detail)", ({ keys, detail }) => {
        const enter = () => PurchaseOrderDetailRoute.options.beforeLoad?.(routeContext(keys) as never);
        if (detail) expect(enter()).toBe(true);
        else expect(isForbidden(enter)).toBe(true);
    });
});

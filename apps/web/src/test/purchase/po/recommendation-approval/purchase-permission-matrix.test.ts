// @vitest-environment jsdom
// T65 sweep (L230, FA01, FU01): the permission matrix of ui.md for the Purchase screens, one case per role and cell.
// Roles: README → Actors and permissions. Cells: `allow` or `deny`, including the `deny` cells.
//   - "work on a Draft PO, see Sumber": the PO detail route needs the read key of the category.
import { createStore } from "jotai";
import { isRedirect } from "@tanstack/react-router";
import { describe, expect, it } from "vitest";
import { Route as PurchaseOrderListRoute } from "@/app/(application)/purchase/po/index";
import { Route as PurchaseOrderDetailRoute } from "@/app/(application)/purchase/po/$slug/index";
import { currentUserAtom } from "@/features/auth/auth.store";
import { PERMISSIONS, type PermissionKey } from "@/shared/permissions";
import type { AuthUser } from "@/features/auth/auth.schema";
import { ApiClientError } from "@/lib/api";

type Role = { name: string; keys: PermissionKey[]; detail: boolean };

const P = PERMISSIONS;
const FORECAST_READ = [P.forecastRm.read, P.prodev.read];
const PURCHASE_WORK = [P.purchase.localRead, P.purchase.localWrite, P.purchase.localDelete, P.purchase.localOrder];

/** `detail`: the cell "work on a Draft PO, see Sumber". */
const ROLES: Role[] = [
    { name: "PPIC", keys: [...FORECAST_READ, P.forecastRm.submit, P.forecastRm.workOrderWrite, P.prodev.manage], detail: false },
    { name: "Manager SC", keys: [...FORECAST_READ, P.forecastRm.approve], detail: false },
    { name: "Both", keys: [...FORECAST_READ, P.forecastRm.submit, P.forecastRm.approve], detail: false },
    { name: "Purchase", keys: PURCHASE_WORK, detail: true },
    { name: "Reader", keys: FORECAST_READ, detail: false },
    { name: "Admin Forecast", keys: [P.forecastRm.unfinalize], detail: false },
    { name: "Admin Kurs", keys: [P.master.exchangeRateRefresh], detail: false },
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

describe("Pesanan Pembelian list guard: the matrix cell per role (FA01, AC28b)", () => {
    // BR1, AC28b: the list guard has no Forecast-key bypass. Only the read key of the URL category opens `/purchase/po`.
    it.each(ROLES)("$name: the list guard for the URL category LOCAL needs the read key (no Forecast-key bypass)", ({ keys }) => {
        const enter = () => PurchaseOrderListRoute.options.beforeLoad?.({ ...routeContext(keys), search: { category: "LOCAL" } } as never);
        if (keys.includes(P.purchase.localRead)) {
            expect(isForbidden(enter)).toBe(false);
            expect(redirectOf(enter)).toBeNull();
            return;
        }
        expect(isForbidden(enter)).toBe(true);
    });
});

describe("PO detail and Sumber: the matrix cell per role (FU01, AC29)", () => {
    it.each(ROLES)("$name: the detail route is open only with the read key of the category (allow: $detail)", ({ keys, detail }) => {
        const enter = () => PurchaseOrderDetailRoute.options.beforeLoad?.(routeContext(keys) as never);
        if (detail) expect(enter()).toBe(true);
        else expect(isForbidden(enter)).toBe(true);
    });
});

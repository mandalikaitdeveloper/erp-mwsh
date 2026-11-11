import type { ReactNode } from "react";
import { Provider as JotaiProvider } from "jotai";
import { createStore } from "jotai/vanilla";
import type { ResponseDiscontinueFgDTO, ResponseDiscontinueMaterialDTO } from "@erp/shared/forecast/discontinue/discontinue.schema";
import { currentUserAtom } from "@/features/auth/auth.store";
import type { AuthUser } from "@/features/auth/auth.schema";
import type { useDiscontinueTableState } from "@/features/forecast/discontinue/use.discontinue";

export type DiscontinueTable = ReturnType<typeof useDiscontinueTableState>;

export const PERIOD = { month: 11, year: 2026 };

export const makeUser = (permissions: AuthUser["permissions"]): AuthUser => ({
    id: "u1",
    email: "a@b.com",
    status: "ACTIVE",
    role: "STAFF",
    permissions,
    profile: { first_name: "Mika", last_name: null, photo: null },
});

/** Renders children with a user that holds exactly these permissions. */
export function withUser(permissions: AuthUser["permissions"], children: ReactNode): ReactNode {
    const store = createStore();
    store.set(currentUserAtom, makeUser(permissions));
    return <JotaiProvider store={store}>{children}</JotaiProvider>;
}

export const makeTable = (overrides: Partial<DiscontinueTable> = {}): DiscontinueTable => ({
    tab: "fg",
    period: PERIOD,
    search: "",
    setSearch: () => undefined,
    fgQuery: { ...PERIOD, page: 1, take: 20, order: "asc" },
    materialQuery: null,
    sortBy: undefined,
    order: "asc",
    onSort: () => undefined,
    setTab: () => undefined,
    setPeriod: () => undefined,
    setPage: () => undefined,
    setPageSize: () => undefined,
    ...overrides,
});

export const fgRow = (overrides: Partial<ResponseDiscontinueFgDTO> = {}): ResponseDiscontinueFgDTO => ({
    fg_slug: "fg-aurora",
    fg_code: "FG-1",
    fg_name: "Aurora",
    anchor: { rm_slug: "rm-alkohol", rm_name: "Alkohol", quantity: 10, equivalent_fg: 5, valid: true },
    recipe_rms: [{ rm_slug: "rm-alkohol", rm_code: "RM-1", rm_name: "Alkohol", uom: "KG", effective_quantity: 2 }],
    ...overrides,
});

export const materialRow = (overrides: Partial<ResponseDiscontinueMaterialDTO> = {}): ResponseDiscontinueMaterialDTO => ({
    rm_slug: "rm-alkohol",
    rm_code: "RM-1",
    rm_name: "Alkohol",
    uom: "KG",
    stock: 4,
    open_po: 1,
    total_need: 10,
    recommendation: 5,
    breakdown: [{ fg_slug: "fg-aurora", fg_code: "FG-1", fg_name: "Aurora", need: 10 }],
    work_order: null,
    ...overrides,
});

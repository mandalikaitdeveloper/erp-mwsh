import type { ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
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

/**
 * Renders children with a user that holds exactly these permissions. The Material tab mounts the Sheet "Persetujuan Bulan"
 * (T59), whose hooks need a query client, so the wrapper gives one.
 */
export function withUser(permissions: AuthUser["permissions"], children: ReactNode): ReactNode {
    const store = createStore();
    store.set(currentUserAtom, makeUser(permissions));
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    return <JotaiProvider store={store}><QueryClientProvider client={client}>{children}</QueryClientProvider></JotaiProvider>;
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
    priority: undefined,
    setPriority: () => undefined,
    resetFilters: () => undefined,
    ...overrides,
});

// Real UUID shapes: the wire carries item ids, never slugs (S9b ID6).
export const FG_ITEM_ID = "0b5f6a7e-1c2d-4e3f-8a9b-0c1d2e3f4a5b";
export const ALKOHOL_ITEM_ID = "1c6a7b8f-2d3e-4f40-9b0c-1d2e3f4a5b6c";
export const BOTOL_ITEM_ID = "2d7b8c90-3e4f-4051-8c1d-2e3f4a5b6c7d";

export const fgRow = (overrides: Partial<ResponseDiscontinueFgDTO> = {}): ResponseDiscontinueFgDTO => ({
    item_id: FG_ITEM_ID,
    sku: "FG-1",
    name: "Aurora",
    anchor: { item_id: ALKOHOL_ITEM_ID, sku: "RM-1", name: "Alkohol", uom: "KG", quantity: 10, equivalent_fg: 5, valid: true },
    recipe_materials: [
        { item_id: ALKOHOL_ITEM_ID, sku: "RM-1", name: "Alkohol", item_type: "RM", uom: "KG", effective_quantity: 2 },
        { item_id: BOTOL_ITEM_ID, sku: "RM-2", name: "Botol", item_type: "RM", uom: "PCS", effective_quantity: 1 },
    ],
    ...overrides,
});

export const materialRow = (overrides: Partial<ResponseDiscontinueMaterialDTO> = {}): ResponseDiscontinueMaterialDTO => ({
    item_id: ALKOHOL_ITEM_ID,
    sku: "RM-1",
    name: "Alkohol",
    item_type: "RM",
    uom: "KG",
    stock: 4,
    open_po: 1,
    total_need: 10,
    recommendation: 5,
    breakdown: [{ item_id: FG_ITEM_ID, sku: "FG-1", name: "Aurora", need: 10 }],
    work_order: null,
    ...overrides,
});

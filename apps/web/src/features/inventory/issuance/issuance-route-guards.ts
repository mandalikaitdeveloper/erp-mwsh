import { redirect } from "@tanstack/react-router";
import type { QueryClient } from "@tanstack/react-query";
import type { jotaiStore } from "@/lib/store";
import { currentUserAtom, isSuperAdminAtom, rmIssuanceEnabledAtom } from "@/features/auth/auth.store";
import { requirePermission } from "@/features/auth/require-permission";
import { ApiClientError } from "@/lib/api";
import { startQuery } from "@/lib/loader-prefetch";
import { PERMISSIONS } from "@/shared/permissions";
import type { QueryRMIssuanceDTO, QueryRMIssuanceRekapDTO } from "@erp/shared/inventory/issuance/rm/issuance.schema";
import { rmIssuanceQueries } from "./rm/issuance.queries";

type Store = typeof jotaiStore;

export function resolveIssuanceLanding(store: Store): never {
    const user = store.get(currentUserAtom);
    const permissions = user?.permissions ?? [];
    const isSuperAdmin = store.get(isSuperAdminAtom);

    if (isSuperAdmin || permissions.includes(PERMISSIONS.inventory.fgIssuanceRead)) {
        throw redirect({ to: "/inventory/issuance/fg" });
    }
    if (permissions.includes(PERMISSIONS.inventory.rmIssuanceRead)) {
        throw redirect({ to: "/inventory/issuance/rm" });
    }

    throw new ApiClientError(403, "Permission required: inventory issuance read");
}

export function guardFGIssuanceRoute(store: Store): void {
    requirePermission(store, PERMISSIONS.inventory.fgIssuanceRead);
}

export function guardRMIssuanceRoute(store: Store): void {
    requirePermission(store, PERMISSIONS.inventory.rmIssuanceRead);
}

export function guardRMIssuanceRekapRoute(store: Store): void {
    requirePermission(store, PERMISSIONS.inventory.rmIssuanceRead);
}

export function guardRMIssuanceImportRoute(store: Store): void {
    requirePermission(store, PERMISSIONS.inventory.rmIssuanceImport);
}

export function guardIssuanceChannelsRoute(store: Store): void {
    requirePermission(store, PERMISSIONS.inventory.issuanceChannelManage);
}

/** Starts the list only while RM Issuance is enabled and never waits for it; the info page needs no query (BR4, AC12). */
export function loadRMIssuanceList(context: { store: Store; queryClient: QueryClient }, search: QueryRMIssuanceDTO): void {
    if (!context.store.get(rmIssuanceEnabledAtom)) return;
    startQuery(context.queryClient, rmIssuanceQueries.list(search));
}

/** Starts the rekap only while RM Issuance is enabled and never waits for it; the info page needs no query (BR4, AC12). */
export function loadRMIssuanceRekap(context: { store: Store; queryClient: QueryClient }, search: QueryRMIssuanceRekapDTO): void {
    if (!context.store.get(rmIssuanceEnabledAtom)) return;
    startQuery(context.queryClient, rmIssuanceQueries.rekap(search));
}

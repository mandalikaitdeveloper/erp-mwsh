import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { permissionQueries } from "./permission.queries";
import type { ResponsePermissionItemDTO } from "@erp/shared/rbac/permission/permission.schema";

export type PermissionGroup = {
    module: string;
    items: ResponsePermissionItemDTO[];
};

const INVENTORY_SUB = [
    ["inventory:fg-stock:", "Inventory — FG Stock"],
    ["inventory:rm-stock:", "Inventory — RM Stock"],
    ["inventory:fg-forecast:", "Inventory — FG Forecast"],
    ["inventory:fg-issuance:", "Inventory — FG Issuance"],
    ["inventory:rm-issuance:", "Inventory — RM Issuance"],
    ["inventory:issuance-channel:", "Inventory — Issuance Channel"],
    ["inventory:fg:", "Inventory — FG"],
    ["inventory:rm:", "Inventory — RM"],
] as const;

function moduleLabel(perm: ResponsePermissionItemDTO): string {
    if (perm.module !== "inventory") return perm.module;
    for (const [prefix, label] of INVENTORY_SUB) {
        if (perm.key.startsWith(prefix)) return label;
    }
    return perm.module;
}

/** Read-only permission catalog, split into display groups for checkbox sections. */
export function usePermissionCatalog() {
    const q = useQuery(permissionQueries.catalog());

    const grouped = useMemo<PermissionGroup[]>(() => {
        const map = new Map<string, ResponsePermissionItemDTO[]>();
        for (const p of q.data ?? []) {
            const label = moduleLabel(p);
            const arr = map.get(label) ?? [];
            arr.push(p);
            map.set(label, arr);
        }
        return Array.from(map, ([module, items]) => ({ module, items }));
    }, [q.data]);

    return {
        all: q.data ?? [],
        grouped,
        isLoading: q.isLoading,
        isError: q.isError,
    };
}

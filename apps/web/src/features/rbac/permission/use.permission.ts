import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { permissionQueries } from "./permission.queries";
import type { ResponsePermissionItemDTO } from "@erp/shared/rbac/permission/permission.schema";

export type PermissionGroup = {
    module: string;
    items: ResponsePermissionItemDTO[];
};

/** Read-only permission catalog, grouped by `module` for checkbox sections. */
export function usePermissionCatalog() {
    const q = useQuery(permissionQueries.catalog());

    const grouped = useMemo<PermissionGroup[]>(() => {
        const map = new Map<string, ResponsePermissionItemDTO[]>();
        for (const p of q.data ?? []) {
            const arr = map.get(p.module) ?? [];
            arr.push(p);
            map.set(p.module, arr);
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

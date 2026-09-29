import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { skipToken, useQuery } from "@tanstack/react-query";
import { permissionQueries } from "../permission/permission.queries";
import { positionQueries } from "./position.queries";
import { useFormPosition } from "./use.position";
import { permissionDiff, togglePermissionScope } from "./permission-selection";
import type { ResponsePositionDTO } from "@erp/shared/rbac/position/position.schema";

export function usePermissionEditor({
    open,
    position,
    onSaved,
}: {
    open: boolean;
    position: ResponsePositionDTO | null;
    onSaved?: () => void;
}) {
    const catalog = useQuery({
        ...permissionQueries.catalog(),
        queryFn: open ? permissionQueries.catalog().queryFn : skipToken,
    });
    const detail = useQuery({
        ...positionQueries.detail(position?.id ?? ""),
        queryFn: open && position ? positionQueries.detail(position.id).queryFn : skipToken,
    });
    const { updatePermissions } = useFormPosition();
    const [selected, setSelected] = useState<Set<string>>(new Set());
    const [initial, setInitial] = useState<Set<string>>(new Set());
    const [activeScope, setActiveScope] = useState("all");
    const [search, setSearch] = useState("");
    const initializedKey = useRef<string | null>(null);
    const sessionKey = open && position ? position.id : null;

    useEffect(() => {
        if (!open) {
            initializedKey.current = null;
            setSelected(new Set());
            setInitial(new Set());
            setSearch("");
            setActiveScope("all");
            return;
        }
        if (sessionKey && initializedKey.current !== sessionKey && detail.data && catalog.data) {
            const next = new Set(detail.data.permissions);
            setSelected(next);
            setInitial(new Set(next));
            initializedKey.current = sessionKey;
        }
    }, [catalog.data, detail.data, open, sessionKey]);

    const diff = useMemo(() => permissionDiff(initial, selected), [initial, selected]);
    const toggleScope = useCallback((keys: readonly string[]) => {
        setSelected((current) => togglePermissionScope(current, keys));
    }, []);
    const save = useCallback(() => {
        if (!position || !detail.data || initializedKey.current !== position.id || catalog.isError || detail.isError || updatePermissions.isPending || (diff.added.length === 0 && diff.removed.length === 0)) return;
        updatePermissions.mutate({ id: position.id, body: { permissions: [...selected] } }, {
            onSuccess: () => {
                setInitial(new Set(selected));
                onSaved?.();
            },
        });
    }, [catalog.isError, detail.data, detail.isError, diff.added.length, diff.removed.length, onSaved, position, selected, updatePermissions]);
    const retry = useCallback(() => {
        if (catalog.isError) void catalog.refetch();
        if (detail.isError) void detail.refetch();
    }, [catalog, detail]);

    return {
        catalog: catalog.data ?? [],
        detail: detail.data,
        selected,
        initial,
        activeScope,
        setActiveScope,
        search,
        setSearch,
        toggleScope,
        diff,
        isInitialized: initializedKey.current === sessionKey && sessionKey !== null,
        isLoading: catalog.isLoading || detail.isLoading,
        isFetching: catalog.isFetching || detail.isFetching,
        isError: catalog.isError || detail.isError,
        error: catalog.error ?? detail.error,
        retry,
        canSave: initializedKey.current === sessionKey && !catalog.isError && !detail.isError && !updatePermissions.isPending && (diff.added.length > 0 || diff.removed.length > 0),
        save,
        updatePermissions,
    };
}

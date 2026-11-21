import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { skipToken, useQuery, useQueryClient } from "@tanstack/react-query";
import { useSetAtom } from "jotai";
import { errorAtom } from "@/shared/store";
import type { ResponseRoleDTO } from "@erp/shared/rbac/role/role.schema";
import { permissionQueries } from "../permission/permission.queries";
import { roleQueries } from "./role.queries";
import { useFormRole } from "./use.role";
import {
    applyScopeLevel,
    buildPermissionMeta,
    clearWithDependents,
    permissionDiff,
    replacePermissionSelection,
    selectWithPrerequisites,
    togglePermissionScope,
    withPrerequisites,
    withoutNewRetired,
    type ScopeLevel,
} from "./permission-selection";

export function usePermissionEditor({
    open,
    role,
    onSaved,
}: {
    open: boolean;
    role: ResponseRoleDTO | null;
    onSaved?: () => void;
}) {
    const catalog = useQuery({
        ...permissionQueries.catalog(),
        queryFn: open ? permissionQueries.catalog().queryFn : skipToken,
    });
    const detail = useQuery({
        ...roleQueries.detail(role?.id ?? ""),
        queryFn: open && role ? roleQueries.detail(role.id).queryFn : skipToken,
    });
    const { updatePermissions } = useFormRole();
    const qc = useQueryClient();
    const setError = useSetAtom(errorAtom);
    const [copiedFrom, setCopiedFrom] = useState<ResponseRoleDTO | null>(null);
    const [isCopying, setIsCopying] = useState(false);
    const [selected, setSelected] = useState<Set<string>>(new Set());
    const [initial, setInitial] = useState<Set<string>>(new Set());
    const [activeScope, setActiveScope] = useState("all");
    const [search, setSearch] = useState("");
    // #111 BR3/BR4: keys the last selection added automatically, and a clear that waits for a confirm.
    const [autoAdded, setAutoAdded] = useState<string[]>([]);
    const [pendingClear, setPendingClear] = useState<{ key: string; dependents: string[] } | null>(null);
    const initializedKey = useRef<string | null>(null);
    const sessionKey = open && role ? role.id : null;

    useEffect(() => {
        if (!open) {
            initializedKey.current = null;
            setSelected(new Set());
            setInitial(new Set());
            setSearch("");
            setActiveScope("all");
            setCopiedFrom(null);
            setAutoAdded([]);
            setPendingClear(null);
            return;
        }
        if (sessionKey && initializedKey.current !== sessionKey && detail.data && catalog.data) {
            const next = new Set(detail.data.permissions);
            setSelected(next);
            setInitial(new Set(next));
            initializedKey.current = sessionKey;
        }
    }, [catalog.data, detail.data, open, sessionKey]);

    // Level, prerequisites, and retired state come from the API items, static and catalog keys alike (BR29).
    const meta = useMemo(() => buildPermissionMeta(catalog.data ?? []), [catalog.data]);
    const diff = useMemo(() => permissionDiff(initial, selected), [initial, selected]);
    // Bulk changes add prerequisites too (BR3, code review §B r1 F1).
    const toggleScope = useCallback((keys: readonly string[]) => {
        const result = withPrerequisites(selected, togglePermissionScope(selected, keys), meta);
        setSelected(withoutNewRetired(selected, result.selected, meta));
        setAutoAdded(result.added);
    }, [meta, selected]);
    const setScopeLevel = useCallback((scopeKeys: readonly string[], level: ScopeLevel) => {
        const result = withPrerequisites(selected, applyScopeLevel(selected, scopeKeys, level, meta), meta);
        setSelected(withoutNewRetired(selected, result.selected, meta));
        setAutoAdded(result.added);
    }, [meta, selected]);
    const toggleKey = useCallback((key: string) => {
        if (!selected.has(key)) {
            const result = selectWithPrerequisites(selected, key, meta);
            setSelected(withoutNewRetired(selected, result.selected, meta));
            setAutoAdded(result.added);
            return;
        }
        const result = clearWithDependents(selected, key, meta);
        if (result.dependents.length > 0) {
            setPendingClear({ key, dependents: result.dependents });
            return;
        }
        setSelected(result.selected);
        setAutoAdded([]);
    }, [meta, selected]);
    const confirmClear = useCallback(() => {
        if (!pendingClear) return;
        setSelected((current) => clearWithDependents(current, pendingClear.key, meta).selected);
        setPendingClear(null);
        setAutoAdded([]);
    }, [meta, pendingClear]);
    const cancelClear = useCallback(() => setPendingClear(null), []);
    const save = useCallback(() => {
        if (!role || !detail.data || initializedKey.current !== role.id || catalog.isError || detail.isError || updatePermissions.isPending || (diff.added.length === 0 && diff.removed.length === 0)) return;
        updatePermissions.mutate({ id: role.id, body: { permissions: [...selected] } }, {
            onSuccess: () => {
                setInitial(new Set(selected));
                onSaved?.();
            },
        });
    }, [catalog.isError, detail.data, detail.isError, diff.added.length, diff.removed.length, onSaved, role, selected, updatePermissions]);
    const retry = useCallback(() => {
        if (catalog.isError) void catalog.refetch();
        if (detail.isError) void detail.refetch();
    }, [catalog, detail]);

    // Load the source Role fresh (GET /rbac/roles/:id), then replace the selection. Nothing is saved here.
    const copyFrom = useCallback(async (sourceId: string) => {
        if (!role || sourceId === role.id || initializedKey.current !== role.id) return;
        setIsCopying(true);
        try {
            const source = await qc.fetchQuery(roleQueries.detail(sourceId));
            if (source.position.is_system) {
                setError({ message: "Jabatan sistem memakai akses penuh otomatis dan tidak bisa disalin." });
                return;
            }
            // BR29: a retired key the source holds and the target lacks must not be added.
            const copied = replacePermissionSelection(initial, source.permissions);
            setSelected(withoutNewRetired(initial, copied.selected, meta));
            setCopiedFrom(source);
        } catch (error) {
            setError({ message: error instanceof Error && error.message ? error.message : "Gagal memuat hak akses jabatan sumber" });
        } finally {
            setIsCopying(false);
        }
    }, [initial, meta, qc, role, setError]);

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
        setScopeLevel,
        toggleKey,
        autoAdded,
        pendingClear,
        confirmClear,
        cancelClear,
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
        copyFrom,
        copiedFrom,
        isCopying,
    };
}

import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from "react";
import { skipToken, useQuery, useQueryClient } from "@tanstack/react-query";
import { useSetAtom } from "jotai";
import { errorAtom } from "@/shared/store";
import { useRmIssuanceEnabled } from "@/features/auth/use.auth";
import type { ResponseRoleDTO } from "@erp/shared/rbac/role/role.schema";
import { warehouseAccessChoiceOf, type WarehouseAccessChoice, type WarehouseLevel, type WarehouseScope } from "@erp/shared/rbac/warehouse-access";
import { warehouseRoleOf, type WarehouseRole } from "@erp/shared/rbac/warehouse-roles";
import { permissionQueries } from "../permission/permission.queries";
import { roleQueries } from "./role.queries";
import { useFormRole } from "./use.role";
import {
    applyScopeLevel,
    applyWarehouseAccessWithDependents,
    applyWarehouseRole,
    buildPermissionMeta,
    clearWithDependents,
    isRmIssuanceKey,
    normalizeWarehouseAccess,
    permissionDiff,
    pinRmIssuanceKeys,
    replacePermissionSelection,
    selectWithPrerequisites,
    togglePermissionScope,
    withPrerequisites,
    withoutNewRetired,
    type ScopeLevel,
} from "./permission-selection";

type WarehouseDraft = { scope: WarehouseScope; level: WarehouseLevel };
const NO_WAREHOUSE_DRAFT: WarehouseDraft = { scope: "none", level: "view" };

const ALWAYS_DELEGABLE = () => true;

/**
 * The selected keys, the last RM Issuance mode they saw, and how many times the mode changed (BR4). One reducer holds them
 * together, so a copy that answers late sees the change counter as it is at that moment, and a mode change resets the
 * pending RM Issuance keys in the render that sees it.
 */
type SelectionState = { selected: Set<string>; seenRmScopeHidden: boolean; modeChanges: number };
type SelectionAction =
    | { type: "set"; next: Set<string> | ((current: Set<string>) => Set<string>) }
    | { type: "mode"; hidden: boolean; loaded: ReadonlySet<string> }
    | { type: "copied"; withoutRetired: Set<string>; loaded: ReadonlySet<string>; startedHidden: boolean; startModeChanges: number };

const initialSelection = (hidden: boolean): SelectionState => ({ selected: new Set(), seenRmScopeHidden: hidden, modeChanges: 0 });

function selectionReducer(state: SelectionState, action: SelectionAction): SelectionState {
    switch (action.type) {
        case "set":
            return { ...state, selected: typeof action.next === "function" ? action.next(state.selected) : action.next };
        case "mode":
            return { selected: pinRmIssuanceKeys(state.selected, action.loaded), seenRmScopeHidden: action.hidden, modeChanges: state.modeChanges + 1 };
        case "copied": {
            // BR4: a copy that started hidden, or whose mode changed before the answer, keeps the loaded RM Issuance keys.
            const keepLoadedRmKeys = action.startedHidden || state.modeChanges !== action.startModeChanges;
            const next = keepLoadedRmKeys ? pinRmIssuanceKeys(action.withoutRetired, action.loaded) : action.withoutRetired;
            return { ...state, selected: normalizeWarehouseAccess(next).selected };
        }
    }
}

export function usePermissionEditor({
    open,
    role,
    onSaved,
    delegable = ALWAYS_DELEGABLE,
}: {
    open: boolean;
    role: ResponseRoleDTO | null;
    onSaved?: () => void;
    /** BR15, #111 BR5: false for a key the actor cannot grant (UX only; the backend refuses it on save). */
    delegable?: (key: string) => boolean;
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
    // BR4 (issuance mode): while FG Forecast is active the RM Issuance scope is hidden. The editor then keeps the
    // RM Issuance keys at the keys the Role loaded with; the server keeps them too (flow.md -> Role editor).
    const rmScopeHidden = !useRmIssuanceEnabled();
    const [selection, dispatchSelection] = useReducer(selectionReducer, rmScopeHidden, initialSelection);
    const selected = selection.selected;
    const setSelected = useCallback((next: Set<string> | ((current: Set<string>) => Set<string>)) => dispatchSelection({ type: "set", next }), []);
    const [initial, setInitial] = useState<Set<string>>(new Set());
    // BR4: on each mode change the pending RM Issuance changes go back to the loaded keys. The reset runs during render, in the
    // same pass that sees the new mode (no effect): the selection keeps the last mode it saw and a change counter.
    if (selection.seenRmScopeHidden !== rmScopeHidden) dispatchSelection({ type: "mode", hidden: rmScopeHidden, loaded: initial });
    const [activeScope, setActiveScope] = useState("all");
    const [search, setSearch] = useState("");
    // #111 BR3/BR4: keys the last selection added automatically, and a clear that waits for a confirm.
    const [autoAdded, setAutoAdded] = useState<string[]>([]);
    const [pendingClear, setPendingClear] = useState<{ key: string; dependents: string[] } | null>(null);
    // BR16-BR18: the panel "Gudang". The draft holds a choice that writes no key (Tidak ada akses, or
    // Gudang tertentu without a Warehouse) and the last level. `warehouseAdjusted` is the BR18 mark.
    const [warehouseDraft, setWarehouseDraft] = useState<WarehouseDraft>(NO_WAREHOUSE_DRAFT);
    // A Gudang change that waits for the BR4 confirm; `pendingClear` lists its dependents.
    const [pendingWarehouse, setPendingWarehouse] = useState<WarehouseAccessChoice | null>(null);
    const [warehouseAdjusted, setWarehouseAdjusted] = useState<string[]>([]);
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
            setPendingWarehouse(null);
            setWarehouseDraft(NO_WAREHOUSE_DRAFT);
            setWarehouseAdjusted([]);
            return;
        }
        if (sessionKey && initializedKey.current !== sessionKey && detail.data && catalog.data) {
            const saved = new Set(detail.data.permissions);
            // BR18: the editor shows the nearest choice; the keys outside it go when the administrator saves.
            const normalized = normalizeWarehouseAccess(saved);
            setSelected(normalized.selected);
            setWarehouseAdjusted(normalized.removed);
            setInitial(saved);
            initializedKey.current = sessionKey;
        }
    }, [catalog.data, detail.data, open, sessionKey]);

    // Level, prerequisites, and retired state come from the API items, static and catalog keys alike (BR29).
    const meta = useMemo(() => buildPermissionMeta(catalog.data ?? []), [catalog.data]);
    // While the scope is hidden, the diff and the payload see the loaded RM Issuance keys, whatever a bulk action did.
    const effectiveSelected = useMemo(() => (rmScopeHidden ? pinRmIssuanceKeys(selected, initial) : selected), [initial, rmScopeHidden, selected]);
    const diff = useMemo(() => permissionDiff(initial, effectiveSelected), [initial, effectiveSelected]);
    // QA Q8: the delegation rule checks only added keys, so a saved key the actor cannot grant does not block.
    const undelegableAdded = useMemo(() => diff.added.filter((key) => !delegable(key)), [diff.added, delegable]);
    const warehouseChoice = useMemo<WarehouseAccessChoice>(() => {
        const held = warehouseAccessChoiceOf(selected);
        if (held.scope !== "none") return { scope: held.scope, level: held.level, slugs: held.slugs };
        return { scope: warehouseDraft.scope, level: warehouseDraft.level, slugs: [] };
    }, [selected, warehouseDraft]);
    const warehouseIncomplete = warehouseChoice.scope === "specific" && warehouseChoice.slugs.length === 0;
    // BR14: the Peran Gudang of the held keys, "custom" for a set that matches no preset, null for none.
    const warehouseRole = useMemo(() => warehouseRoleOf(selected), [selected]);
    // BR16 rule 2: Kelola master needs Semua gudang, so a change to Gudang tertentu lowers the level.
    const setWarehouseAccess = useCallback((change: Partial<WarehouseAccessChoice>) => {
        const merged = { ...warehouseChoice, ...change };
        const slugs = merged.scope === "specific" ? merged.slugs : [];
        const level = merged.scope === "specific" && merged.level === "master" ? "stock" : merged.level;
        const next: WarehouseAccessChoice = { scope: merged.scope, level, slugs };
        const result = applyWarehouseAccessWithDependents(selected, next, meta);
        // BR4: the same confirm as `toggleKey` when the change removes a key that another selected key needs.
        if (result.key !== undefined) {
            setPendingClear({ key: result.key, dependents: result.dependents });
            setPendingWarehouse(next);
            return;
        }
        setSelected(result.selected);
        setWarehouseDraft({ scope: next.scope, level: next.level });
        setAutoAdded([]);
    }, [selected, warehouseChoice]);
    // BR13, BR14: a preset replaces the twelve governed keys; the Cakupan and Level keys stay as they are.
    const setWarehouseRole = useCallback((role: WarehouseRole) => {
        setSelected((current) => applyWarehouseRole(current, role));
        setAutoAdded([]);
    }, []);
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
        if (pendingWarehouse) {
            setSelected((current) => applyWarehouseAccessWithDependents(current, pendingWarehouse, meta).selected);
            setWarehouseDraft({ scope: pendingWarehouse.scope, level: pendingWarehouse.level });
            setPendingWarehouse(null);
        } else {
            setSelected((current) => clearWithDependents(current, pendingClear.key, meta).selected);
        }
        setPendingClear(null);
        setAutoAdded([]);
    }, [meta, pendingClear, pendingWarehouse]);
    const cancelClear = useCallback(() => {
        setPendingClear(null);
        setPendingWarehouse(null);
    }, []);
    const save = useCallback(() => {
        if (!role || !detail.data || initializedKey.current !== role.id || catalog.isError || detail.isError || updatePermissions.isPending || warehouseIncomplete || undelegableAdded.length > 0 || (diff.added.length === 0 && diff.removed.length === 0)) return;
        // Each save writes the keys of the shown Gudang choice (BR18), so a bulk change cannot send a set that matches no level.
        const keys = normalizeWarehouseAccess(effectiveSelected).selected;
        updatePermissions.mutate({ id: role.id, body: { permissions: [...keys] } }, {
            onSuccess: () => {
                setInitial(new Set(keys));
                setWarehouseAdjusted([]);
                onSaved?.();
            },
        });
    }, [catalog.isError, detail.data, detail.isError, diff.added.length, diff.removed.length, effectiveSelected, onSaved, role, undelegableAdded.length, updatePermissions, warehouseIncomplete]);
    const retry = useCallback(() => {
        if (catalog.isError) void catalog.refetch();
        if (detail.isError) void detail.refetch();
    }, [catalog, detail]);

    // Load the source Role fresh (GET /rbac/roles/:id), then replace the selection. Nothing is saved here.
    const copyFrom = useCallback(async (sourceId: string) => {
        if (!role || sourceId === role.id || initializedKey.current !== role.id) return;
        // BR4: a copy that starts while the scope is hidden, or whose mode changes before the answer, never takes a source RM Issuance key.
        // The reducer compares the change counter at the answer with the one at the start.
        const startedHidden = rmScopeHidden;
        const startModeChanges = selection.modeChanges;
        setIsCopying(true);
        try {
            const source = await qc.fetchQuery(roleQueries.detail(sourceId));
            if (source.position.is_system) {
                setError({ message: "Jabatan sistem memakai akses penuh otomatis dan tidak bisa disalin." });
                return;
            }
            // BR29: a retired key the source holds and the target lacks must not be added.
            const copied = replacePermissionSelection(initial, source.permissions);
            const withoutRetired = withoutNewRetired(initial, copied.selected, meta);
            // The removed warehouse keys do not depend on the RM Issuance keys, so the mark is the same for both outcomes.
            dispatchSelection({ type: "copied", withoutRetired, loaded: initial, startedHidden, startModeChanges });
            setWarehouseAdjusted(normalizeWarehouseAccess(withoutRetired).removed);
            setWarehouseDraft(NO_WAREHOUSE_DRAFT);
            setCopiedFrom(source);
        } catch (error) {
            setError({ message: error instanceof Error && error.message ? error.message : "Gagal memuat hak akses jabatan sumber" });
        } finally {
            setIsCopying(false);
        }
    }, [initial, meta, qc, rmScopeHidden, role, selection.modeChanges, setError]);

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
        // A hidden RM Issuance key is never named in the notice.
        autoAdded: rmScopeHidden ? autoAdded.filter((key) => !isRmIssuanceKey(key)) : autoAdded,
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
        warehouseChoice,
        setWarehouseAccess,
        warehouseRole,
        setWarehouseRole,
        warehouseIncomplete,
        // The BR18 mark: keys the save removes, minus the ones the administrator selected again.
        warehouseAdjusted: warehouseAdjusted.filter((key) => !selected.has(key)),
        undelegableAdded,
        canSave: initializedKey.current === sessionKey && !warehouseIncomplete && undelegableAdded.length === 0 && !catalog.isError && !detail.isError && !updatePermissions.isPending && (diff.added.length > 0 || diff.removed.length > 0),
        save,
        updatePermissions,
        copyFrom,
        copiedFrom,
        isCopying,
    };
}

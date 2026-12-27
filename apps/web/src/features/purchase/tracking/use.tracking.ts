import { useCallback, useMemo } from "react";
import { skipToken, useInfiniteQuery, useMutation, useQuery, useQueryClient, type InfiniteData, type UseInfiniteQueryResult, type UseQueryResult } from "@tanstack/react-query";
import { getRouteApi, useRouter, useRouterState } from "@tanstack/react-router";
import { useStore } from "jotai";
import { ApiClientError } from "@/lib/api";
import { useCommandOutcome } from "@/hooks/use-command-outcome";
import type { CommandAttemptSlot, CommandSlotAttempt } from "@/hooks/use-command-attempt-slot";
import { useCommandKey } from "@/hooks/use-command-key";
import {
    type QueryPurchaseTrackingChangeDTO,
    type QueryPurchaseTrackingShipmentDTO,
    type RequestPurchaseTrackingPoEtaDTO,
    type RequestPurchaseTrackingRemarkDTO,
    type RequestPurchaseTrackingBatchCreateDTO,
    type RequestPurchaseTrackingBatchDeleteDTO,
    type RequestPurchaseTrackingBatchUpdateDTO,
    type RequestPurchaseTrackingShipmentCreateDTO,
    type RequestPurchaseTrackingShipmentUpdateDTO,
    type ResponsePurchaseTrackingPoEtaResultDTO,
    type ResponsePurchaseTrackingRemarkResultDTO,
    type ResponsePurchaseTrackingBatchDTO,
    type ResponsePurchaseTrackingBatchDeleteDTO,
    type ResponsePurchaseTrackingShipmentDTO,
} from "@erp/shared/purchase/tracking/tracking.schema";
import { useDebouncedUrlInput } from "@/shared/hooks";
import { PurchaseOrderCategory } from "@erp/shared/enums";
import type { PurchaseOrderCategoryDTO } from "@erp/shared";
import { usePermissions } from "@/features/auth/use.permissions";
import { PURCHASE_ORDER_CATEGORY_LABELS } from "@/features/purchase/po/po.labels";
import { poPermission } from "@/features/purchase/po/po-permissions";
import { purchasePoKeys } from "@/features/purchase/po/po.queries";
import { useAttachmentDelete } from "@/features/qc/attachment/use.attachment";
import { qcIncomingKeys } from "@/features/qc/incoming/incoming.queries";
import type { QCFileSelection } from "@/features/qc/qc-file-selection";
import {
    heldPosOf,
    purchaseTrackingKeys,
    rowPoSlug,
    trackingDeniedKey,
    trackingListSubject,
    trackingPoReadKeys,
    trackingPoSubject,
    trackingQueries,
    type ListRowOfPo,
    type TrackingDeliveryFeedQuery,
    type TrackingHistoryFeedQuery,
    type TrackingOpenFeedQuery,
    type TrackingProductionFeedQuery,
} from "./tracking.queries";
import { TRACKING_DENIED_MESSAGE } from "./tracking-errors";
import { trackingAuthScopeFromStore, useTrackingAuthScope } from "./tracking-scope";
import { trackingListSearchForTab, trackingListSearchOfDetail, withRawSearch, type TrackingDeliveryDetailSearch, type TrackingDeliverySearch, type TrackingDetailSearch, type TrackingListSearch, type TrackingListTab } from "./tracking-search";
import * as trackingService from "./tracking.service";

/* ─── READ ──────────────────────────────────────────────────────────────── */
// Every read is keyed by the authorization scope of the current identity (tracking-scope.ts) and stays idle without a session.

/** The scope of the current identity and a reader of it. A request validates the reader when it is dispatched. */
function useScope() {
    const scope = useTrackingAuthScope();
    const store = useStore();
    const current = useCallback(() => trackingAuthScopeFromStore(store), [store]);
    return { scope, current };
}

/**
 * Applies the access denial of a subject (`trackingDeniedKey`) to a read. While access is denied, whatever the cache still
 * holds for the read is hidden: the result is the same terminal error a 404 gives, so every screen shows the denial.
 * It ends when a fresh authorized read of the subject succeeds. A denial found by one read of a PO (shipments, journal)
 * therefore reaches the detail read of that PO too, and a later temporary error cannot bring the data back.
 * A suspicion (a shipment 404 is ambiguous) withholds the cached PO detail only (`withholdOnSuspect`): the detail shows its
 * loading state, or its own temporary error with a retry, until a fresh PO detail read confirms access.
 */
function useAccess<T extends UseQueryResult<unknown, Error> | UseInfiniteQueryResult<unknown, Error>>(
    query: T,
    scope: string,
    subject: Parameters<typeof trackingDeniedKey>[1],
    withholdOnSuspect = false,
): T {
    const marker = useQuery<{ denied: boolean; suspect: boolean; epoch: number }>({ queryKey: trackingDeniedKey(scope, subject), queryFn: skipToken, staleTime: Infinity, gcTime: Infinity });
    if (marker.data?.denied !== true) {
        if (!(withholdOnSuspect && marker.data?.suspect === true)) return query;
        return {
            ...query,
            data: undefined,
            isSuccess: false,
            isPending: !query.isError,
            status: query.isError ? "error" : "pending",
        // reason: T is the caller's UseQueryResult variant; a pending state that keeps the spread members matches no member of that union.
        } as unknown as T;
    }
    // The spread keeps `refetch` and the other members; the data and status become the terminal error.
    return {
        ...query,
        data: undefined,
        error: new ApiClientError(404, TRACKING_DENIED_MESSAGE),
        isError: true,
        isPending: false,
        isLoading: false,
        isSuccess: false,
        status: "error",
    // reason: T is the caller's UseQueryResult variant; the terminal error state (isError true, data cleared) is not provably a T.
    } as unknown as T;
}

/**
 * The shared rule of the three feeds (production, delivery, history): they hide the rows of POs whose access is uncertain or
 * denied (`held` of the list marker) until a fresh authorized read confirms access: a fresh PO detail read of that PO, or
 * fresh feed reads once no other cached page can still show the row. The server total stays as it is: it counts the whole
 * list, and the next page must still load; a hidden row only means that a page shows one row less. A terminal error
 * (401, 403, 404) of the list hides every cached page.
 */
function useHeldRowFilter<TPage extends { items: readonly ListRowOfPo[] }>(result: UseInfiniteQueryResult<InfiniteData<TPage>, Error>, scope: string) {
    const accessed = useAccess(result, scope, trackingListSubject);
    // The marker re-renders this hook when a hold is added or ended; the hold itself is read from the cache (`heldPosOf`),
    // where a page stops counting only after Query committed a successful answer to it.
    useQuery<{ held?: readonly string[] }>({ queryKey: trackingDeniedKey(scope, trackingListSubject), queryFn: skipToken, staleTime: Infinity, gcTime: Infinity });
    const queryClient = useQueryClient();
    const held = heldPosOf(queryClient, scope);
    // `uncertain`: while any hold is active the screen must not show a result count (the cached answer is not confirmed),
    // but the list keeps the server total, so the next page stays reachable.
    const uncertain = held.length > 0;
    const data = accessed.data;
    if (data === undefined || !uncertain) return { ...accessed, uncertain };
    const pages = data.pages.map((page) => ({ ...page, items: page.items.filter((row) => !held.includes(rowPoSlug(row) ?? "")) }));
    return { ...accessed, data: { ...data, pages }, uncertain };
}

/** Tab `Produksi` of PO Tracking: outstanding PO items, read page by page (the sentinel calls `fetchNextPage`, BR28). */
export const useTrackingProductionFeed = (query: TrackingProductionFeedQuery) => {
    const { scope, current } = useScope();
    return useHeldRowFilter(useInfiniteQuery(trackingQueries.productionFeed(scope, query, current)), scope);
};

/** PO Delivery: one row per shipment, read page by page. */
export const useTrackingDeliveryFeed = (query: TrackingDeliveryFeedQuery) => {
    const { scope, current } = useScope();
    return useHeldRowFilter(useInfiniteQuery(trackingQueries.deliveryFeed(scope, query, current)), scope);
};

/** Tab `Riwayat` of PO Tracking: the history tab of the PO list, read page by page. */
export const useTrackingHistoryFeed = (query: TrackingHistoryFeedQuery) => {
    const { scope, current } = useScope();
    return useHeldRowFilter(useInfiniteQuery(trackingQueries.historyFeed(scope, query, current)), scope);
};

/** Tab `PO Terbuka` of PO Tracking: the tab `active` of the PO list with the card filter, read page by page. */
export const useTrackingOpenFeed = (query: TrackingOpenFeedQuery) => {
    const { scope, current } = useScope();
    return useHeldRowFilter(useInfiniteQuery(trackingQueries.openFeed(scope, query, current)), scope);
};

/** `Riwayat ETA` of one PO (PU4 BR7, BR8): the next page loads with `fetchNextPage` (`Muat lebih banyak`). */
export const useTrackingEtaHistory = (poSlug: string) => {
    const { scope, current } = useScope();
    return useAccess(useInfiniteQuery(trackingQueries.etaHistory(scope, poSlug, current)), scope, trackingPoSubject(poSlug));
};

export const useTrackingDetail = (poSlug: string) => {
    const { scope, current } = useScope();
    return useAccess(useQuery(trackingQueries.detail(scope, poSlug, current)), scope, trackingPoSubject(poSlug), true);
};

export const useTrackingShipments = (poSlug: string, query: QueryPurchaseTrackingShipmentDTO) => {
    const { scope, current } = useScope();
    return useAccess(useQuery(trackingQueries.shipments(scope, poSlug, query, current)), scope, trackingPoSubject(poSlug));
};

/** Reads one shipment. Without a slug (new shipment mode) the query stays idle. */
export const useTrackingShipment = (poSlug: string, shipmentSlug: string | undefined) => {
    const { scope, current } = useScope();
    return useAccess(useQuery(trackingQueries.shipment(scope, poSlug, shipmentSlug, current)), scope, trackingPoSubject(poSlug));
};

export const useTrackingChanges = (poSlug: string, query: QueryPurchaseTrackingChangeDTO) => {
    const { scope, current } = useScope();
    return useAccess(useQuery(trackingQueries.changes(scope, poSlug, query, current)), scope, trackingPoSubject(poSlug));
};

/**
 * The list search that a detail or shipment route hands to its links back to the list. The router reads a bare
 * `?search=1e3` as the number 1000, so the search text is taken from the raw URL (the same rule as the list).
 */
export function useTrackingListSearch(parsed: TrackingDetailSearch): TrackingListSearch {
    const searchStr = useRouterState({ select: (state) => state.location.searchStr });
    // A detail link may carry no tab: it stays absent, and the back link decides it by the PO status.
    return useMemo(() => withRawSearch(trackingListSearchOfDetail(parsed), searchStr), [parsed, searchStr]);
}

/** The PO Delivery list search of the visit (the back link) and the item of the `PO Delivery` button, with the raw search text as above. */
export function useTrackingDeliveryDetailSearch(parsed: TrackingDeliveryDetailSearch): { list: TrackingDeliverySearch; item: string | undefined } {
    const searchStr = useRouterState({ select: (state) => state.location.searchStr });
    return useMemo(() => {
        const { item, ...list } = parsed;
        return { list: withRawSearch(list, searchStr), item };
    }, [parsed, searchStr]);
}

const listRoute = getRouteApi("/(application)/purchase/tracking/");

/**
 * URL state of the list report (FD04). It reads the validated search of the list route and writes it back. Every
 * change is applied to the router's latest search, never to a copy captured in an earlier render, so a debounced
 * search cannot undo a filter chosen after it started. The URL holds the tab, the filters and the search, never a page
 * (the lists are infinite, BR28). A tab change also clears the status of the other tab, and the search input is debounced
 * into the URL and follows it on back and forward.
 */
export function useTrackingTableState() {
    const router = useRouter();
    const parsed = listRoute.useSearch();
    const searchStr = useRouterState({ select: (state) => state.location.searchStr });
    const query = useMemo(() => withRawSearch(parsed, searchStr), [parsed, searchStr]);
    const navigate = listRoute.useNavigate();
    const go = useCallback(
        (update: (previous: TrackingListSearch) => TrackingListSearch) => {
            void navigate({ search: (previous) => update(withRawSearch(previous, router.state.location.searchStr)) });
        },
        [navigate, router],
    );
    const patch = useCallback((next: Partial<TrackingListSearch>) => go((previous) => ({ ...previous, ...next })), [go]);
    const commitSearch = useCallback((value: string) => patch({ search: value.trim() || undefined }), [patch]);
    const input = useDebouncedUrlInput(query.search ?? "", commitSearch);
    const setTab = useCallback((tab: TrackingListTab) => go((previous) => trackingListSearchForTab(previous, tab)), [go]);
    const reset = useCallback(() => {
        input.setValue("");
        // The category is a view, not a filter: Reset keeps it.
        go((previous) => ({ ...(previous.tab === undefined ? {} : { tab: previous.tab }), ...(previous.category === undefined ? {} : { category: previous.category }) }));
    }, [input, go]);
    // The list route always sets the tab (`parseTrackingListSearch`), so this default never applies on the route.
    // T18 (fe-list) changes it to "open" with its own test `use.tracking-table-state.test.tsx` (T10 may not write that file).
    const tab: TrackingListTab = query.tab ?? "production";
    return { query, tab, patch, setTab, reset, search: input.value, setSearch: input.setValue };
}

/**
 * Reload action for the stale-save message: refetches every active tracking query and rejects when one fails, so the
 * caller keeps the form and offers the action again.
 */
export function useRefreshTracking(): () => Promise<void> {
    const queryClient = useQueryClient();
    return useCallback(
        () => queryClient.refetchQueries({ queryKey: purchaseTrackingKeys.all, type: "active" }, { throwOnError: true }),
        [queryClient],
    );
}

/* ─── WRITE ─────────────────────────────────────────────────────────────── */

type WithoutKey<T> = Omit<T, "idempotency_key">;

/** Files of a shipment save. Missing lists mean no files. The selection id tells two choices of one file apart for the key (FS10). */
type ShipmentFiles = { sj_files?: readonly QCFileSelection[]; packing_list_files?: readonly QCFileSelection[] };
export type TrackingShipmentCreateVariables = ShipmentFiles & { poSlug: string; body: WithoutKey<RequestPurchaseTrackingShipmentCreateDTO> };
export type TrackingShipmentUpdateVariables = ShipmentFiles & {
    poSlug: string;
    shipmentSlug: string;
    body: WithoutKey<RequestPurchaseTrackingShipmentUpdateDTO>;
};
export type TrackingRemarkVariables = { poSlug: string; body: WithoutKey<RequestPurchaseTrackingRemarkDTO> };

type TrackingShipmentCreateCommand = { kind: "create"; variables: TrackingShipmentCreateVariables };
type TrackingShipmentUpdateCommand = { kind: "update"; variables: TrackingShipmentUpdateVariables };
/** Every write of a shipment shares the one attempt slot of the PO. */
export type TrackingShipmentCommand = TrackingShipmentCreateCommand | TrackingShipmentUpdateCommand;
/** The shipment a command belongs to: no slug for a new shipment, the slug of the edited shipment otherwise. */
export type TrackingShipmentTarget = { shipmentSlug?: string; /** BR38: the item `Kirim` opened a new shipment for. */ itemSlug?: string };
export type TrackingShipmentCommandAttempt = CommandSlotAttempt<TrackingShipmentCommand, string, TrackingShipmentTarget>;
export type TrackingShipmentAttemptSlot = CommandAttemptSlot<TrackingShipmentCommand, string, TrackingShipmentTarget>;
export const TRACKING_SHIPMENT_CREATE_POST_REPLAY_CODES = ["PO_NOT_EDITABLE"] as const;
export const TRACKING_SHIPMENT_UPDATE_POST_REPLAY_CODES = ["STALE_VERSION", "PO_NOT_EDITABLE", "REASON_REQUIRED"] as const;
export const trackingShipmentIdentity = (scope: string, poSlug: string, shipmentSlug?: string): string =>
    JSON.stringify([scope, poSlug, shipmentSlug ?? null]);

// ─── Production batches (production batches plan) ────────────────────────────
// Same rule as the production save: one idempotency key per payload that stays after an error and ends on success, and a stale
// save (409 `STALE_VERSION`) does not refetch, so the attempted input stays on screen until the user reloads.
export type TrackingBatchCreateVariables = { poSlug: string; poItemSlug: string; body: WithoutKey<RequestPurchaseTrackingBatchCreateDTO> };
export type TrackingBatchUpdateVariables = { poSlug: string; poItemSlug: string; batchSlug: string; body: WithoutKey<RequestPurchaseTrackingBatchUpdateDTO> };
export type TrackingBatchDeleteVariables = { poSlug: string; poItemSlug: string; batchSlug: string; body: WithoutKey<RequestPurchaseTrackingBatchDeleteDTO> };

export function useFormTrackingBatchCreate() {
    const queryClient = useQueryClient();
    const command = useCommandKey();
    return useMutation<ResponsePurchaseTrackingBatchDTO, ApiClientError, TrackingBatchCreateVariables>({
        mutationFn: (variables) =>
            command.send(variables, (key) => trackingService.createBatch(variables.poSlug, variables.poItemSlug, { ...variables.body, idempotency_key: key })),
        onSuccess: () => {
            void queryClient.invalidateQueries({ queryKey: purchaseTrackingKeys.all, type: "all" });
        },
    });
}

export function useFormTrackingBatchUpdate() {
    const queryClient = useQueryClient();
    const command = useCommandKey();
    return useMutation<ResponsePurchaseTrackingBatchDTO, ApiClientError, TrackingBatchUpdateVariables>({
        mutationFn: (variables) =>
            command.send(variables, (key) =>
                trackingService.setBatch(variables.poSlug, variables.poItemSlug, variables.batchSlug, { ...variables.body, idempotency_key: key }),
            ),
        onSuccess: () => {
            void queryClient.invalidateQueries({ queryKey: purchaseTrackingKeys.all, type: "all" });
        },
    });
}

export function useActionTrackingBatchDelete() {
    const queryClient = useQueryClient();
    const command = useCommandKey();
    return useMutation<ResponsePurchaseTrackingBatchDeleteDTO, ApiClientError, TrackingBatchDeleteVariables>({
        mutationFn: (variables) =>
            command.send(variables, (key) =>
                trackingService.deleteBatch(variables.poSlug, variables.poItemSlug, variables.batchSlug, { ...variables.body, idempotency_key: key }),
            ),
        onSuccess: () => {
            void queryClient.invalidateQueries({ queryKey: purchaseTrackingKeys.all, type: "all" });
        },
    });
}

/**
 * The reads a shipment command refreshes. Read when they are used, not when the hook renders: a page added to the cache
 * later is still included. "Periksa Data" reads the PO detail, the shipment list, and the shipment on edit (BR13). A
 * confirmed save refreshes the PO detail, the shipment list, and the change history of the PO. It does not refresh the
 * shipment read: the sheet that owns it closes right after the save, and the last observer that leaves cancels a fetch
 * that reads its signal (`inScope`), so that refresh could never count as fresh. The shipment read is invalidated and
 * leaves the cache with its sheet (`gcTime: 0`): the next sheet reads the shipment again.
 */
function useShipmentCommandReads(poSlug: string, shipmentSlug?: string) {
    const { current } = useScope();
    const queryClient = useQueryClient();
    const pageReadKeys = useCallback(() => {
        const scope = current();
        return [purchaseTrackingKeys.detail(scope, poSlug), ...trackingPoReadKeys(queryClient, scope, poSlug, ["shipments"])];
    }, [current, poSlug, queryClient]);
    const checkQueryKeys = useCallback(
        () => (shipmentSlug ? [purchaseTrackingKeys.shipment(current(), poSlug, shipmentSlug), ...pageReadKeys()] : pageReadKeys()),
        [current, pageReadKeys, poSlug, shipmentSlug],
    );
    const refreshQueryKeys = useCallback(
        () => [...pageReadKeys(), ...trackingPoReadKeys(queryClient, current(), poSlug, ["changes"])],
        [pageReadKeys, current, poSlug, queryClient],
    );
    // The reads just refreshed stay as they are. Every other tracking read (the worklist, other pages) turns stale.
    const markOtherReadsStale = useCallback(() => {
        void queryClient.invalidateQueries({ queryKey: purchaseTrackingKeys.all, type: "all", refetchType: "none" });
    }, [queryClient]);
    return { checkQueryKeys, refreshQueryKeys, markOtherReadsStale };
}

export type TrackingRemarkTarget = { poSlug: string };
export type TrackingRemarkAttemptSlot = CommandAttemptSlot<TrackingRemarkVariables, string, TrackingRemarkTarget>;
export const TRACKING_REMARK_POST_REPLAY_CODES = ["STALE_VERSION", "PO_NOT_EDITABLE", "REASON_REQUIRED"] as const;

/**
 * PO remark `Keterangan` save (BR21, BR22) with the shared outcome layer (FS12). The dialog owns the attempt slot while
 * it is mounted: closing it drops a pending save. A confirmed save refreshes the detail and the change history and marks
 * every other tracking read stale. The caller shows a 403 or a stale version (409) as an error.
 */
export function useFormTrackingRemark(options: { poSlug: string; slot: TrackingRemarkAttemptSlot }) {
    const { current } = useScope();
    const readIdentity = useCallback(() => trackingShipmentIdentity(current(), options.poSlug), [current, options.poSlug]);
    const { checkQueryKeys, refreshQueryKeys, markOtherReadsStale } = useShipmentCommandReads(options.poSlug);
    return useCommandOutcome<TrackingRemarkVariables, ResponsePurchaseTrackingRemarkResultDTO, string, TrackingRemarkTarget>({
        execute: (variables, key, isCurrent) => trackingService.setRemark(variables.poSlug, { ...variables.body, idempotency_key: key }, isCurrent),
        readIdentity,
        slot: options.slot,
        target: { poSlug: options.poSlug },
        ownsAttempt: (attempt) => attempt.target.poSlug === options.poSlug,
        postReplayCodes: TRACKING_REMARK_POST_REPLAY_CODES,
        refreshQueryKeys,
        checkQueryKeys,
        onCommit: markOtherReadsStale,
    });
}

export type TrackingPoEtaVariables = { poSlug: string; body: WithoutKey<RequestPurchaseTrackingPoEtaDTO> };
export type TrackingPoEtaTarget = { poSlug: string };
export type TrackingPoEtaAttemptSlot = CommandAttemptSlot<TrackingPoEtaVariables, string, TrackingPoEtaTarget>;
export const TRACKING_PO_ETA_POST_REPLAY_CODES = ["STALE_VERSION", "ETA_NOT_REVISABLE"] as const;

/**
 * `Ubah ETA` save (PU4 BR8, BR22) with the shared outcome layer (FS12). The panel owns the attempt slot while it is
 * mounted. A confirmed save refreshes the detail (the `eta` block), the ETA history and the change journal of the PO and
 * marks every other tracking read stale (the lists show `ETA Terbaru`). A 409 or 422 stays an error for the panel.
 */
export function useFormTrackingPoEta(options: { poSlug: string; slot: TrackingPoEtaAttemptSlot }) {
    const queryClient = useQueryClient();
    const { current } = useScope();
    const { poSlug } = options;
    const readIdentity = useCallback(() => trackingShipmentIdentity(current(), poSlug), [current, poSlug]);
    const { markOtherReadsStale } = useShipmentCommandReads(poSlug);
    const refreshQueryKeys = useCallback(() => {
        const scope = current();
        return [purchaseTrackingKeys.detail(scope, poSlug), ...trackingPoReadKeys(queryClient, scope, poSlug, ["eta-history", "changes"])];
    }, [current, poSlug, queryClient]);
    return useCommandOutcome<TrackingPoEtaVariables, ResponsePurchaseTrackingPoEtaResultDTO, string, TrackingPoEtaTarget>({
        execute: (variables, key, isCurrent) => trackingService.revisePoEta(variables.poSlug, { ...variables.body, idempotency_key: key }, isCurrent),
        readIdentity,
        slot: options.slot,
        target: { poSlug },
        ownsAttempt: (attempt) => attempt.target.poSlug === poSlug,
        postReplayCodes: TRACKING_PO_ETA_POST_REPLAY_CODES,
        refreshQueryKeys,
        checkQueryKeys: refreshQueryKeys,
        onCommit: markOtherReadsStale,
    });
}

type TrackingShipmentOutcomeOptions = {
    poSlug: string;
    shipmentSlug?: string;
    /** The attempt slot of the detail page: one shipment command at a time for the whole PO. */
    slot: TrackingShipmentAttemptSlot;
    onRefreshResult?: (fresh: boolean) => void;
};

/**
 * Shipment create and update use the shared outcome layer; the detail page owns the command attempt in its slot. One
 * outcome serves both commands: the attempt in the slot says which one it is, and belongs to its shipment target.
 */
export function useFormTrackingShipment(options: TrackingShipmentOutcomeOptions) {
    const queryClient = useQueryClient();
    const { current } = useScope();
    const readIdentity = useCallback(
        () => trackingShipmentIdentity(current(), options.poSlug, options.shipmentSlug),
        [current, options.poSlug, options.shipmentSlug],
    );
    const { checkQueryKeys, refreshQueryKeys, markOtherReadsStale } = useShipmentCommandReads(options.poSlug, options.shipmentSlug);
    const ownsAttempt = useCallback(
        (attempt: TrackingShipmentCommandAttempt) =>
            attempt.payload.variables.poSlug === options.poSlug && attempt.target.shipmentSlug === options.shipmentSlug,
        [options.poSlug, options.shipmentSlug],
    );
    // A save with a document creates or changes a QC incoming and moves PO quantities: the PO and QC incoming caches
    // refresh with the tracking caches after a confirmed save.
    const onCommit = useCallback(() => {
        markOtherReadsStale();
        void queryClient.invalidateQueries({ queryKey: purchasePoKeys.all, type: "all" });
        void queryClient.invalidateQueries({ queryKey: qcIncomingKeys.all, type: "all" });
    }, [markOtherReadsStale, queryClient]);
    const outcome = useCommandOutcome<TrackingShipmentCommand, ResponsePurchaseTrackingShipmentDTO, string, TrackingShipmentTarget>({
        execute: (command, key, isCurrent) => {
            if (command.kind === "create") {
                const { poSlug, body, sj_files = [], packing_list_files = [] } = command.variables;
                return trackingService.createShipment(poSlug, { payload: { ...body, idempotency_key: key }, sj_files, packing_list_files }, isCurrent);
            }
            const { poSlug, shipmentSlug, body, sj_files = [], packing_list_files = [] } = command.variables;
            return trackingService.updateShipment(poSlug, shipmentSlug, { payload: { ...body, idempotency_key: key }, sj_files, packing_list_files }, isCurrent);
        },
        readIdentity,
        slot: options.slot,
        target: { shipmentSlug: options.shipmentSlug },
        ownsAttempt,
        postReplayCodes: (command) =>
            command.kind === "create" ? TRACKING_SHIPMENT_CREATE_POST_REPLAY_CODES : TRACKING_SHIPMENT_UPDATE_POST_REPLAY_CODES,
        refreshQueryKeys,
        checkQueryKeys,
        onRefreshResult: options.onRefreshResult,
        onCommit,
    });

    return {
        create: {
            ...outcome,
            submit: (variables: TrackingShipmentCreateVariables) => outcome.submit({ kind: "create", variables }),
        },
        update: {
            ...outcome,
            submit: (variables: TrackingShipmentUpdateVariables) => outcome.submit({ kind: "update", variables }),
        },
    };
}

/**
 * Deletes a stored document of the linked incoming from the shipment sheet (shipment-arrival ui.md). The delete call
 * needs the incoming version. The shipment response carries it, so the sheet needs no `qc:incoming:read` and no extra
 * read. The hook is `ready` only when the response has a version. A confirmed delete also refreshes the tracking reads:
 * the shipment lists its active documents.
 */
export function useActionTrackingDocumentDelete(incoming: { slug: string; version?: number } | null) {
    const queryClient = useQueryClient();
    const deleteAttachment = useAttachmentDelete("INCOMING", incoming?.slug ?? "");
    const version = incoming?.version;
    const remove = async ({ attachmentSlug, note }: { attachmentSlug: string; note: string }) => {
        if (version === undefined) throw new ApiClientError(409, "Versi dokumen QC belum dimuat. Coba lagi.");
        const removed = await deleteAttachment.mutateAsync({ attachment_slug: attachmentSlug, expected_version: version, reason: note });
        await queryClient.invalidateQueries({ queryKey: purchaseTrackingKeys.all, type: "all" });
        return removed;
    };
    return { ready: version !== undefined, isPending: deleteAttachment.isPending, remove };
}

const deliveryRoute = getRouteApi("/(application)/purchase/delivery/");

/**
 * URL state of PO Delivery (FD04): the same rules as `useTrackingTableState`, with the tabs `Dalam Perjalanan` and
 * `Semua`. The URL holds the tab, the category and the search, never a page (BR28).
 */
export function useTrackingDeliveryTableState() {
    const router = useRouter();
    const parsed = deliveryRoute.useSearch();
    const searchStr = useRouterState({ select: (state) => state.location.searchStr });
    const query = useMemo(() => withRawSearch(parsed, searchStr), [parsed, searchStr]);
    const navigate = deliveryRoute.useNavigate();
    const go = useCallback(
        (update: (previous: TrackingDeliverySearch) => TrackingDeliverySearch) => {
            void navigate({ search: (previous) => update(withRawSearch(previous, router.state.location.searchStr)) });
        },
        [navigate, router],
    );
    const patch = useCallback((next: Partial<TrackingDeliverySearch>) => go((previous) => ({ ...previous, ...next })), [go]);
    const commitSearch = useCallback((value: string) => patch({ search: value.trim() || undefined }), [patch]);
    const input = useDebouncedUrlInput(query.search ?? "", commitSearch);
    const setTab = useCallback((tab: TrackingDeliverySearch["tab"]) => patch({ tab }), [patch]);
    const reset = useCallback(() => {
        input.setValue("");
        go((previous) => ({ tab: previous.tab, ...(previous.category === undefined ? {} : { category: previous.category }) }));
    }, [input, go]);
    return { query, patch, setTab, reset, search: input.value, setSearch: input.setValue };
}

const CATEGORY_OPTIONS = PurchaseOrderCategory.map((value) => ({ value, label: PURCHASE_ORDER_CATEGORY_LABELS[value] }));

/**
 * The categories the user may read and the one in use (like the PO list: one category at a time). A URL without a
 * valid category, or with one the user may not read, uses the first readable category.
 */
export function useTrackingCategories(selected: PurchaseOrderCategoryDTO | undefined) {
    const { has } = usePermissions();
    return useMemo(() => {
        const options = CATEGORY_OPTIONS.filter((option) => has(poPermission(option.value, "read")));
        const active = options.find((option) => option.value === selected)?.value ?? options[0]?.value;
        return { options, active };
    }, [has, selected]);
}

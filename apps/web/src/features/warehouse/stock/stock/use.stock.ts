import { useCallback } from "react";
import { skipToken, useQuery, useQueryClient, type QueryClient, type QueryKey } from "@tanstack/react-query";
import { useAtomValue, useStore } from "jotai";
import { useDebouncedUrlInput } from "@/shared/hooks";
import { PERMISSIONS } from "@/shared/permissions";
import { currentUserAtom } from "@/features/auth/auth.store";
import { usePermissions } from "@/features/auth/use.permissions";
import type {
    QueryItemStockDTO,
    QueryItemStockLocationsDTO,
    QueryItemStockSummaryDTO,
    RequestItemStockReportDTO,
    RequestItemStockSummaryReportDTO,
    ResponseAdjustItemStockDTO,
    ResponseItemStockReportDTO,
} from "@erp/shared/warehouse/stock/stock/stock.schema";
import { useActionTableReport } from "@/hooks/use-table-report-actions";
import { useCommandOutcome } from "@/hooks/use-command-outcome";
import type { CommandAttemptSlot } from "@/hooks/use-command-attempt-slot";
import { refetchQueryTargetsFresh } from "@/lib/query-refresh";
import { printTableReportInHost } from "@/lib/utils/print-host";
import { ITEM_STOCK_TAB_QUERY_ROOT } from "../tab/tab.queries";
import { ITEM_STOCK_QUERY_ROOT, itemStockQueries } from "./stock.queries";
import * as stockService from "./stock.service";
import type { ItemStockType } from "./stock.service";
import type { ItemStockAdjustCommand } from "./stock.schema";
import { withReportRateLimitText } from "./stock-report";

// READ gate: the key of the type (FG or RM). The API is the authority; this only keeps the query idle (UX).
// The Kartu Stok read (`card/use.card.ts`) uses the same gate.
export function useItemStockReader(type: ItemStockType) {
    const user = useAtomValue(currentUserAtom);
    const permissions = usePermissions();
    const readKey = type === "fg" ? PERMISSIONS.warehouse.itemStockFgRead : PERMISSIONS.warehouse.itemStockRmRead;
    return { scope: user?.id ?? "", allowed: !!user && permissions.has(readKey) };
}

// 1. READ — Daftar
export function useItemStockList(type: ItemStockType, query: QueryItemStockDTO) {
    const { scope, allowed } = useItemStockReader(type);
    const options = itemStockQueries.list(scope, type, query);
    return useQuery({ ...options, queryFn: allowed ? options.queryFn : skipToken });
}

// 2. READ — Ringkasan
export function useItemStockSummary(type: ItemStockType, query: QueryItemStockSummaryDTO) {
    const { scope, allowed } = useItemStockReader(type);
    const options = itemStockQueries.summary(scope, type, query);
    return useQuery({ ...options, queryFn: allowed ? options.queryFn : skipToken });
}

// 3. READ — Warehouse lookup of the filter and the adjust panel
// `purpose="disposal"` is for the disposal form only: it adds the QC Warehouse (S4-2c). Every other caller sends none.
export function useItemStockLocations(type: ItemStockType, purpose?: QueryItemStockLocationsDTO["purpose"]) {
    const { scope, allowed } = useItemStockReader(type);
    const options = itemStockQueries.locations(scope, type, purpose);
    return useQuery({ ...options, queryFn: allowed ? options.queryFn : skipToken });
}

// A filter change resets the page to 1. Search is debounced into the URL (FD04).
export function useItemStockTableState(
    query: QueryItemStockDTO,
    navigate: (next: QueryItemStockDTO, replace?: boolean) => void,
) {
    const patch = useCallback((next: Partial<QueryItemStockDTO>) => navigate({ ...query, page: 1, ...next }), [query, navigate]);
    const commitSearch = useCallback((value: string) => patch({ search: value.trim() || undefined }), [patch]);
    const input = useDebouncedUrlInput(query.search ?? "", commitSearch);
    return { patch, search: input.value, setSearch: input.setValue };
}

// 4. WRITE — adjust. The send runs on the shared outcome layer (ADR 0015, FS12). The list screen owns the attempt slot and
// passes it in; the layer claims it per row, checks the identity at each send, and refreshes the reads after a commit.
/** The row an attempt belongs to. `sku` names the item in the uncertain notice of the list. */
export interface ItemStockAdjustTarget {
    rowKey: string;
    sku: string;
}

export type ItemStockAdjustSlot = CommandAttemptSlot<ItemStockAdjustCommand, string | null, ItemStockAdjustTarget>;

export interface ItemStockAdjustOptions {
    slot: ItemStockAdjustSlot;
    rowKey: string;
    sku: string;
    /** Reports the refresh after a confirmed save. `false` means the saved stock is stale (DS-M07). */
    onRefreshResult?: (fresh: boolean) => void;
}

/**
 * The codes that the adjust service raises after its replay check (`stock.service.ts` → `adjust`, and the ledger
 * `lib/item-stock-ledger.ts`). A resend refused with one of them is a confirmed refusal. The replay check raises
 * IDEMPOTENCY_CONFLICT itself. The permission check, the rate limiter, and the route validator answer before the
 * replay check: their codes are not listed.
 */
export const ITEM_STOCK_ADJUST_POST_REPLAY_CODES = [
    "STOCK_PERIOD_INVALID",
    "STOCK_LOCATION_NOT_FOUND",
    "STOCK_LOCATION_INVALID",
    "STOCK_ITEM_NOT_FOUND",
    "STOCK_QTY_INVALID",
    "STOCK_QTY_OUT_OF_RANGE",
    "STOCK_INSUFFICIENT",
    "STOCK_POSTING_CONFLICT",
] as const;

/**
 * The cached reads of the type that an adjust changes: the enabled Daftar, Ringkasan, and Kartu Stok reads (not the
 * Warehouse lookup). The Kartu Stok key nests under the same root (`card/card.queries.ts`).
 */
function itemStockReadKeys(queryClient: QueryClient, type: ItemStockType): QueryKey[] {
    return queryClient
        .getQueryCache()
        .findAll({ queryKey: [ITEM_STOCK_QUERY_ROOT], type: "all" })
        .filter((query) => query.queryKey[2] === type && query.queryKey[3] !== "locations" && !query.isDisabled() && !query.isStatic())
        .map((query) => query.queryKey);
}

export function useFormItemStockAdjust(type: ItemStockType, options: ItemStockAdjustOptions) {
    const queryClient = useQueryClient();
    const store = useStore();
    // Subscribes to the session: a change of the identity re-renders the layer, which then drops the attempt of that identity.
    useAtomValue(currentUserAtom);
    const readIdentity = useCallback(() => store.get(currentUserAtom)?.id ?? null, [store]);
    const readKeys = useCallback(() => itemStockReadKeys(queryClient, type), [queryClient, type]);
    const onCommit = useCallback(() => {
        void queryClient.invalidateQueries({ queryKey: [ITEM_STOCK_TAB_QUERY_ROOT], type: "all", refetchType: "none" });
    }, [queryClient]);

    return useCommandOutcome<ItemStockAdjustCommand, ResponseAdjustItemStockDTO, string | null, ItemStockAdjustTarget>({
        execute: (command, key, isCurrent) => stockService.adjust(type, { ...command, idempotency_key: key }, isCurrent),
        readIdentity,
        slot: options.slot,
        target: { rowKey: options.rowKey, sku: options.sku },
        ownsAttempt: (attempt) => attempt.target.rowKey === options.rowKey,
        postReplayCodes: ITEM_STOCK_ADJUST_POST_REPLAY_CODES,
        refreshQueryKeys: readKeys,
        checkQueryKeys: readKeys,
        onRefreshResult: options.onRefreshResult,
        onCommit,
    });
}

/** Refetches the cached reads of the type. It resolves true only when every read is fresh ("Muat Ulang"). */
export function useItemStockReload(type: ItemStockType) {
    const queryClient = useQueryClient();
    return useCallback(() => refetchQueryTargetsFresh(queryClient, itemStockReadKeys(queryClient, type)), [queryClient, type]);
}

// 5. ACTION — report of Daftar (CSV and print). A 429 gets the report text (AC54), never the server text.
export function useActionItemStockReport(type: ItemStockType) {
    return useActionTableReport<RequestItemStockReportDTO, ResponseItemStockReportDTO>({
        csv: (body) => withReportRateLimitText(() => stockService.reportCsv(type, body)),
        report: (body) => withReportRateLimitText(() => stockService.report(type, body)),
        print: printTableReportInHost,
        filename: `stok-item-${type}.csv`,
    });
}

// 6. ACTION — report of Ringkasan (CSV and print). A 429 gets the report text (AC54), never the server text.
export function useActionItemStockSummaryReport(type: ItemStockType) {
    return useActionTableReport<RequestItemStockSummaryReportDTO, ResponseItemStockReportDTO>({
        csv: (body) => withReportRateLimitText(() => stockService.summaryReportCsv(type, body)),
        report: (body) => withReportRateLimitText(() => stockService.summaryReport(type, body)),
        print: printTableReportInHost,
        filename: `ringkasan-stok-item-${type}.csv`,
    });
}

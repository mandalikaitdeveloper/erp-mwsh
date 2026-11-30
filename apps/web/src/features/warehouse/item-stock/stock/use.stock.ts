import { useCallback } from "react";
import { skipToken, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useAtomValue, useSetAtom } from "jotai";
import { useDebouncedUrlInput } from "@/shared/hooks";
import { notificationAtom } from "@/shared/store";
import { PERMISSIONS } from "@/shared/permissions";
import { currentUserAtom } from "@/features/auth/auth.store";
import { usePermissions } from "@/features/auth/use.permissions";
import type { ApiClientError } from "@/lib/api";
import type {
    QueryItemStockDTO,
    QueryItemStockSummaryDTO,
    RequestAdjustItemStockFgDTO,
    RequestAdjustItemStockRmDTO,
    RequestItemStockReportDTO,
    RequestItemStockSummaryReportDTO,
    ResponseAdjustItemStockDTO,
    ResponseItemStockReportDTO,
} from "@erp/shared/warehouse/item-stock/stock/stock.schema";
import { useActionTableReport } from "@/hooks/use-table-report-actions";
import { printTableReportInHost } from "@/lib/utils/print-host";
import { ITEM_STOCK_TAB_QUERY_ROOT } from "../tab/tab.queries";
import { ITEM_STOCK_QUERY_ROOT, itemStockQueries } from "./stock.queries";
import * as stockService from "./stock.service";
import type { ItemStockType } from "./stock.service";
import { withReportRateLimitText } from "./stock-report";

// READ gate: the key of the type (FG or RM). The API is the authority; this only keeps the query idle (UX).
function useItemStockReader(type: ItemStockType) {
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
export function useItemStockLocations(type: ItemStockType) {
    const { scope, allowed } = useItemStockReader(type);
    const options = itemStockQueries.locations(scope, type);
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

// 4. WRITE — adjust. The Adjust panel owns the idempotency key (FS10): this hook sends the body it gets and refreshes.
export function useFormItemStockAdjust(type: ItemStockType) {
    const setNotif = useSetAtom(notificationAtom);
    const qc = useQueryClient();

    const mutation = useMutation<ResponseAdjustItemStockDTO, ApiClientError, RequestAdjustItemStockFgDTO | RequestAdjustItemStockRmDTO>({
        mutationKey: [ITEM_STOCK_QUERY_ROOT, type, "adjust"],
        mutationFn: (body) => stockService.adjust(type, body),
        // A replay answer (replayed: true) is a success too (BR9).
        onSuccess: async () => {
            setNotif({ title: type === "fg" ? "Adjust Stok FG Item" : "Adjust Stok RM Item", message: "Stok berhasil diadjust" });
            await Promise.all([
                qc.invalidateQueries({ queryKey: [ITEM_STOCK_QUERY_ROOT], type: "all" }),
                qc.invalidateQueries({ queryKey: [ITEM_STOCK_TAB_QUERY_ROOT], type: "all" }),
            ]);
        },
    });

    return { mutateAsync: mutation.mutateAsync, isPending: mutation.isPending };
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

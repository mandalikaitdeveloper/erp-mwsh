import { useCallback, useEffect, useRef } from "react";
import { skipToken, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate, useSearch } from "@tanstack/react-router";
import { useAtomValue, useSetAtom } from "jotai";
import type {
    QueryItemStockSalesImportDTO,
    QueryItemStockSalesImportLineDTO,
    RequestCancelItemStockSalesImportDTO,
    RequestPreviewItemStockSalesImportDTO,
    ResponseEnqueueItemStockSalesImportDTO,
    ResponseItemStockSalesImportDTO,
    ResponseItemStockSalesImportPreviewDTO,
} from "@erp/shared/warehouse/item-stock/outlet-sales/outlet-sales.schema";
import { currentUserAtom } from "@/features/auth/auth.store";
import { usePermissions } from "@/features/auth/use.permissions";
import { useCommandAttemptSlot } from "@/hooks/use-command-attempt-slot";
import { useCommandOutcome } from "@/hooks/use-command-outcome";
import type { ApiClientError } from "@/lib/api";
import { downloadBlob } from "@/lib/utils";
import { useDebouncedUrlInput } from "@/shared/hooks";
import { PERMISSIONS } from "@/shared/permissions";
import { errorAtom } from "@/shared/store";
import { IMPORT_RATE_LIMIT_MESSAGE } from "@/features/warehouse/item-stock/import/import-view";
import { OUTLET_ITEM_STOCK_QUERY_ROOT } from "@/features/warehouse/item-stock/outlet/outlet.queries";
import { ITEM_STOCK_DOCUMENT_POST_REPLAY_CODES, useItemStockIdentity } from "@/features/warehouse/item-stock/shared/use.item-stock-command";
import { OUTLET_SALES_TEMPLATE_FAILED_MESSAGE, OUTLET_SALES_TEMPLATE_FILE_NAME } from "./outlet-sales.labels";
import { OUTLET_SALES_QUERY_ROOT, outletSalesQueries } from "./outlet-sales.queries";
import type { OutletSalesImportSearch, OutletSalesLinesSearch } from "./outlet-sales-state";
import * as service from "./outlet-sales.service";

// A cancel resend answers these for sure: the shared document codes, and an import that another cancel closed (api.md S7g Error cases).
const CANCEL_POST_REPLAY_CODES = [...ITEM_STOCK_DOCUMENT_POST_REPLAY_CODES, "SALES_IMPORT_CANCELLED"] as const;
type Cancel = Omit<RequestCancelItemStockSalesImportDTO, "idempotency_key">;

// The server text is not shown: the message says what happened and what to do (DS-W03, FS06).
function templateErrorMessage(error: ApiClientError): string {
    return error.status === 429 ? IMPORT_RATE_LIMIT_MESSAGE : OUTLET_SALES_TEMPLATE_FAILED_MESSAGE;
}

// A sales import changes the outlet item stock (GOOD out, RETURN in) as well as its own document list, so a write refreshes both roots.
function useRefreshOutletSales() {
    const client = useQueryClient();
    return useCallback(() => {
        void client.invalidateQueries({ queryKey: [OUTLET_SALES_QUERY_ROOT], type: "all" });
        void client.invalidateQueries({ queryKey: [OUTLET_ITEM_STOCK_QUERY_ROOT], type: "all" });
    }, [client]);
}

// READ gate: the outlet item stock read key. The preview and the status also need the import key (BR94). The API is the authority; this only keeps the query idle (UX).
export function useOutletSalesAccess() {
    const user = useAtomValue(currentUserAtom);
    const permissions = usePermissions();
    const canRead = !!user && permissions.has(PERMISSIONS.outlet.itemStockRead);
    return { scope: user?.id ?? "", canRead, canImport: canRead && permissions.has(PERMISSIONS.outlet.itemStockSalesImport) };
}

export function useOutletSalesImportList(query: QueryItemStockSalesImportDTO) {
    const { scope, canRead } = useOutletSalesAccess();
    const options = outletSalesQueries.list(scope, query);
    return useQuery({ ...options, queryFn: canRead ? options.queryFn : skipToken });
}

export function useOutletSalesImport(slug: string) {
    const { scope, canRead } = useOutletSalesAccess();
    const options = outletSalesQueries.detail(scope, slug);
    return useQuery({ ...options, queryFn: canRead && !!slug ? options.queryFn : skipToken });
}

export function useOutletSalesImportLines(slug: string, query: QueryItemStockSalesImportLineDTO) {
    const { scope, canRead } = useOutletSalesAccess();
    const options = outletSalesQueries.lines(scope, slug, query);
    return useQuery({ ...options, queryFn: canRead && !!slug ? options.queryFn : skipToken });
}

// The SKU search of the lines is debounced into the URL; a search change resets the page to 1 (FD04).
export function useOutletSalesLinesTableState(search: OutletSalesLinesSearch, onSearchChange: (patch: Partial<OutletSalesLinesSearch>) => void) {
    const commit = useCallback((value: string) => onSearchChange({ search: value.trim() || undefined, page: 1 }), [onSearchChange]);
    const input = useDebouncedUrlInput(search.search ?? "", commit);
    return { search: input.value, setSearch: input.setValue };
}

// ─── ACTION (template download, preview upload, execute) ──────────────────
export function useActionOutletSalesImport() {
    const client = useQueryClient();
    const { scope } = useOutletSalesAccess();
    const setError = useSetAtom(errorAtom);

    const preview = useMutation<ResponseItemStockSalesImportPreviewDTO, ApiClientError, { file: File; request: RequestPreviewItemStockSalesImportDTO & { sales_date: string } }>({
        mutationFn: ({ file, request }) => service.preview(file, request),
        // The upload answer is the preview. Step 2 reads it from the cache; GET /preview/:id runs only on a reload.
        onSuccess: (data) => {
            client.setQueryData(outletSalesQueries.preview(scope, data.import_id).queryKey, data);
        },
    });

    const execute = useMutation<ResponseEnqueueItemStockSalesImportDTO, ApiClientError, string>({
        mutationFn: (importId) => service.execute(importId),
    });

    const template = useMutation<Blob, ApiClientError, void>({
        mutationFn: () => service.template(),
        onSuccess: (blob) => downloadBlob(blob, OUTLET_SALES_TEMPLATE_FILE_NAME),
        onError: (error) => setError({ message: templateErrorMessage(error) }),
    });

    return { preview, execute, template };
}

// ─── READ (preview of the import id in the URL, after a reload) ───────────
export function useOutletSalesImportPreview(importId: string) {
    const { scope, canImport } = useOutletSalesAccess();
    const options = outletSalesQueries.preview(scope, importId);
    return useQuery({ ...options, queryFn: canImport ? options.queryFn : skipToken });
}

// The import id in the wizard URL. A reload loads the preview of this id (AC174). A new file clears it first, so a refused file leaves no stale preview.
export function useOutletSalesImportSearch() {
    const search = useSearch({ from: "/(application)/outlet/item-stock/sales-import/new" });
    const navigate = useNavigate({ from: "/outlet/item-stock/sales-import/new" });
    const setImportId = useCallback(
        (importId: string | undefined) => {
            void navigate({ search: (prev: OutletSalesImportSearch) => ({ ...prev, import_id: importId }), replace: true });
        },
        [navigate],
    );
    return { importId: search.import_id ?? "", setImportId };
}

// ─── READ (job status) ────────────────────────────────────────────────────
// The status query polls until the job is DONE or FAILED (see outlet-sales.queries.ts).
export function useOutletSalesImportStatus(importId: string) {
    const { scope, canImport } = useOutletSalesAccess();
    const refresh = useRefreshOutletSales();
    const options = outletSalesQueries.status(scope, importId);
    const query = useQuery({ ...options, queryFn: canImport ? options.queryFn : skipToken });
    const done = query.data?.state === "DONE";
    const failed = query.data?.state === "FAILED";

    // Refresh once per import id. A failed job refreshes too: nothing posted, but the list must not show a stale state.
    const refreshed = useRef(new Set<string>());
    useEffect(() => {
        if (!importId || !(done || failed) || refreshed.current.has(importId)) return;
        refreshed.current.add(importId);
        refresh();
    }, [importId, done, failed, refresh]);

    return { ...query, done, failed };
}

// ─── ACTION (cancel, BR93) ────────────────────────────────────────────────
// One key per dialog open (a new hook instance gets a new key), the same key for a resend of the same payload (FS10, FS12).
export function useActionCancelOutletSalesImport(slug: string) {
    const slot = useCommandAttemptSlot<Cancel, string | null, string>();
    const readIdentity = useItemStockIdentity();
    const onCommit = useRefreshOutletSales();
    return useCommandOutcome<Cancel, ResponseItemStockSalesImportDTO, string | null, string>({
        slot,
        readIdentity,
        target: slug,
        ownsAttempt: (attempt) => attempt.target === slug,
        postReplayCodes: CANCEL_POST_REPLAY_CODES,
        execute: (body, key, isCurrent, target) => service.cancel(target, { ...body, idempotency_key: key }, isCurrent),
        onCommit,
    });
}

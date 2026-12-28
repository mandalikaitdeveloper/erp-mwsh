import { QuerySupplierSchema } from "./supplier.schema";
import { RequestSupplierReportSchema, SUPPLIER_REPORT_COLUMN_KEYS, type RequestSupplierReportDTO, type ResponseSupplierReportDTO } from "@erp/shared/suppliers/supplier.schema";
import { useActionTableReport } from "@/hooks/use-table-report-actions";
import type { PrintReportIdentity } from "@/lib/utils/print-report";
import { renderSupplierReport } from "./components/print-supplier-list";
import { forecastRmKeys } from "@/features/forecast/rm/rm.queries";
import { invalidateRecommendationQueries } from "@/features/forecast/recommendation/recommendation.queries";
import { useCallback, useMemo } from "react";
import { useQuery, useMutation, useQueryClient, skipToken } from "@tanstack/react-query";
import { useSearch, useNavigate } from "@tanstack/react-router";
import { useSetAtom } from "jotai";
import { useDebouncedUrlInput } from "@/shared/hooks";
import { notificationAtom, errorAtom } from "@/shared/store";
import type { ApiClientError } from "@/lib/api";
import { supplierQueries } from "./supplier.queries";
import * as supplierService from "./supplier.service";
import type {
    RequestSupplierDTO,
    ResponseSupplierDTO,
    QuerySupplierDTO,
    ResponseSupplierExportRowsDTO,
} from "./supplier.schema";
import { SUPPLIER_KEY } from "./supplier.queries";

// `useSearch` resolves `from` against the route ID (group included);
// `useNavigate` resolves `from` against the fullPath (group stripped).
const ROUTE_ID = "/(application)/suppliers/";
const ROUTE_PATH = "/suppliers/";

export function useSupplier(params?: QuerySupplierDTO, slug?: string) {
    const isListActive = !!(params && !slug);
    const isDetailActive = !!(slug && !params);
    const list = useQuery({
        queryKey: supplierQueries.list(params as QuerySupplierDTO).queryKey,
        queryFn: params && !slug ? supplierQueries.list(params).queryFn : skipToken,
    });
    const detail = useQuery({
        queryKey: supplierQueries.detail(slug ?? "").queryKey,
        queryFn: slug && !params ? supplierQueries.detail(slug).queryFn : skipToken,
    });
    return {
        suppliers: list.data,
        supplier: detail.data,
        isLoading: list.isLoading || detail.isLoading,
        isError: list.isError || detail.isError,
        isFetching: list.isFetching || detail.isFetching,
        refetch: async () => {
            if (isListActive) await list.refetch();
            if (isDetailActive) await detail.refetch();
        },
    };
}

export function useSupplierForm() {
    const setNotif = useSetAtom(notificationAtom);
    const qc = useQueryClient();
    const invalidate = () => {
        void qc.invalidateQueries({ queryKey: [SUPPLIER_KEY], type: "all" });
        void qc.invalidateQueries({
            predicate: query => query.queryKey[0] === forecastRmKeys.all[0] && query.queryKey[1] !== "run",
            type: "all",
        });
        // A supplier change moves the supplier fields and blockers of a Recommendation unit (T19, BR22).
        void invalidateRecommendationQueries(qc);
    };

    const create = useMutation<ResponseSupplierDTO, ApiClientError, RequestSupplierDTO>({
        mutationKey: ["suppliers", "create"],
        mutationFn: (body) => supplierService.create(body),
        onSuccess: () => {
            setNotif({ title: "Tambah Supplier", message: "Supplier berhasil ditambahkan" });
            invalidate();
        },
    });

    const update = useMutation<
        ResponseSupplierDTO,
        ApiClientError,
        { slug: string; body: Partial<RequestSupplierDTO> }
    >({
        mutationKey: ["suppliers", "update"],
        mutationFn: ({ slug, body }) => supplierService.update(slug, body),
        onSuccess: () => {
            setNotif({ title: "Ubah Supplier", message: "Supplier berhasil diperbarui" });
            invalidate();
        },
    });

    return { create, update };
}

export function useSupplierActions() {
    const setNotif = useSetAtom(notificationAtom);
    const setError = useSetAtom(errorAtom);
    const qc = useQueryClient();
    const invalidate = () => {
        void qc.invalidateQueries({ queryKey: [SUPPLIER_KEY], type: "all" });
        void qc.invalidateQueries({
            predicate: query => query.queryKey[0] === forecastRmKeys.all[0] && query.queryKey[1] !== "run",
            type: "all",
        });
        void invalidateRecommendationQueries(qc);
    };

    // Soft-delete moves the supplier to trash (recoverable via restore).
    const remove = useMutation<{ deleted: boolean }, ApiClientError, string>({
        mutationFn: (slug) => supplierService.softDelete(slug),
        onSuccess: () => {
            setNotif({ title: "Hapus Supplier", message: "Supplier dipindah ke trash" });
            invalidate();
        },
        onError: (err) => {
            setError({ message: err.message || "Gagal menghapus supplier" });
        },
    });

    const restore = useMutation<{ restored: boolean }, ApiClientError, string>({
        mutationFn: (slug) => supplierService.restore(slug),
        onSuccess: () => {
            setNotif({ title: "Restore Supplier", message: "Supplier dipulihkan" });
            invalidate();
        },
        onError: (err) => {
            setError({ message: err.message || "Gagal memulihkan supplier" });
        },
    });

    const clean = useMutation<{ deleted: number }, ApiClientError, void>({
        mutationFn: () => supplierService.clean(),
        onSuccess: (data) => {
            setNotif({
                title: "Kosongkan Sampah",
                message: `${data.deleted} supplier dihapus permanen`,
            });
            invalidate();
        },
        onError: (err) => {
            setError({ message: err.message || "Gagal mengosongkan Sampah" });
        },
    });

    // Export CSV of the current filter view. onSuccess turns the raw Blob into a
    // browser download; a BadRequestError (>50k rows) surfaces via errorAtom.
    const exportCsv = useMutation<Blob, ApiClientError, QuerySupplierDTO>({
        mutationFn: (params) => supplierService.exportCsv(params),
        onSuccess: (blob) => {
            const url = URL.createObjectURL(blob);
            const link = document.createElement("a");
            link.href = url;
            link.download = "data-supplier.csv";
            document.body.appendChild(link);
            link.click();
            document.body.removeChild(link);
            URL.revokeObjectURL(url);
            setNotif({ title: "Export Supplier", message: "Data berhasil diunduh" });
        },
        onError: (err) => {
            setError({ message: err.message || "Gagal mengunduh data" });
        },
    });

    // Print preview via exportRows JSON endpoint — the caller handles success
    // (popup-blocker, empty-data) in the button component; BE-thrown errors
    // (e.g. the >50k row export guard) surface here via errorAtom.
    const printAll = useMutation<ResponseSupplierExportRowsDTO, ApiClientError, QuerySupplierDTO>({
        mutationKey: ["suppliers", "print-all"],
        mutationFn: (params) => supplierService.exportRows(params),
        onError: (err) => {
            setError({ message: err.message || "Gagal memuat data untuk dicetak" });
        },
    });

    return { remove, restore, clean, exportCsv, printAll };
}

export function useSupplierTableState() {
    const navigate = useNavigate({ from: ROUTE_PATH });
    const search = useSearch({ from: ROUTE_ID });
    const patch = useCallback(
        (next: Partial<QuerySupplierDTO>) =>
            navigate({
                from: ROUTE_PATH,
                search: (prev: QuerySupplierDTO) => ({ ...prev, ...next }),
            }),
        [navigate],
    );

    const commitSearch = useCallback(
        (value: string) => {
            void patch({ search: value || undefined, page: 1 });
        },
        [patch],
    );
    const { value: searchInput, setValue: setSearchInput } = useDebouncedUrlInput(search.search ?? "", commitSearch);

    const sortBy = search.sortBy ?? "updated_at";
    const sortOrder = search.sortOrder ?? "desc";
    const onSort = useCallback(
        (key: string) => {
            patch({
                sortBy: key as QuerySupplierDTO["sortBy"],
                sortOrder: sortBy === key && sortOrder === "asc" ? "desc" : "asc",
                page: 1,
            });
        },
        [sortBy, sortOrder, patch],
    );

    // "Trash" mode === viewing soft-deleted rows (BE `trash=true`).
    const isTrashMode = search.trash === true;
    const toggleTrashMode = () => patch({ trash: isTrashMode ? undefined : true, page: 1 });

    const resetFilters = () => {
        setSearchInput("");
        patch({ search: undefined, sortBy: undefined, sortOrder: undefined, page: 1 });
    };

    const queryParams = useMemo<QuerySupplierDTO>(
        () => ({
            take: search.take ?? 25,
            page: search.page ?? 1,
            search: search.search ?? undefined,
            sortBy,
            sortOrder,
            trash: search.trash,
        }),
        [search, sortBy, sortOrder],
    );

    return {
        search: searchInput,
        setSearch: setSearchInput,
        sortBy,
        sortOrder,
        onSort,
        isTrashMode,
        toggleTrashMode,
        resetFilters,
        queryParams,
        setPage: (p: number) => patch({ page: p }),
        setPageSize: (t: number) => patch({ take: t, page: 1 }),
        patch,
    };
}

export function useSupplierQuery(params: QuerySupplierDTO) {
    const q = useSupplier(params);
    return { data: q.suppliers?.items ?? [], meta: q.suppliers, ...q };
}

export interface SupplierReportOptions {
    query: QuerySupplierDTO;
    columnIds: readonly string[];
    selectedIds: readonly string[];
    scope: "ALL" | "SELECTED";
    preparedBy?: PrintReportIdentity;
}

export function buildSupplierReportRequest(options: SupplierReportOptions): RequestSupplierReportDTO {
    const { page: _page, take: _take, visibleColumns: _visibleColumns, ...query } = QuerySupplierSchema.parse(options.query);
    const columns = [...new Set(options.columnIds.filter((id): id is typeof SUPPLIER_REPORT_COLUMN_KEYS[number] =>
        SUPPLIER_REPORT_COLUMN_KEYS.some((key) => key === id)))];
    return RequestSupplierReportSchema.parse({
        scope: options.scope, query, columns,
        ...(options.scope === "SELECTED" ? { selected_ids: [...new Set(options.selectedIds)] } : {}),
    });
}

export function useActionSupplierReport() {
    const action = useActionTableReport<RequestSupplierReportDTO, ResponseSupplierReportDTO>({
        csv: supplierService.exportReportCsv, report: supplierService.report, filename: "suppliers.csv", render: renderSupplierReport,
    });
    return {
        isPending: action.isPending,
        exportCsv: (options: SupplierReportOptions): Promise<void> => action.exportCsvSnapshot(() => buildSupplierReportRequest(options)),
        printPdf: (options: SupplierReportOptions): Promise<void> => action.printPdfSnapshot(() => buildSupplierReportRequest(options), options.preparedBy),
    };
}

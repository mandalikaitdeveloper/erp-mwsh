import { QueryFragranceSchema } from "./fragrance.schema";
import { RequestSupplierReportSchema, SUPPLIER_REPORT_COLUMN_KEYS, type RequestSupplierReportDTO, type ResponseSupplierReportDTO } from "@erp/shared/suppliers/supplier.schema";
import { useActionTableReport } from "@/hooks/use-table-report-actions";
import type { PrintReportIdentity } from "@/lib/utils/print-report";
import { renderSupplierReport } from "../components/print-supplier-list";
import { forecastRmKeys } from "@/features/forecast/rm/rm.queries";
import { invalidateRecommendationQueries } from "@/features/forecast/recommendation/recommendation.queries";
import { useCallback, useMemo } from "react";
import { useQuery, useMutation, useQueryClient, skipToken } from "@tanstack/react-query";
import { useSearch, useNavigate } from "@tanstack/react-router";
import { useSetAtom } from "jotai";
import { useDebouncedUrlInput } from "@/shared/hooks";
import { notificationAtom, errorAtom } from "@/shared/store";
import type { ApiClientError } from "@/lib/api";
import { fragranceQueries } from "./fragrance.queries";
import * as fragranceService from "./fragrance.service";
import type {
    RequestFragranceDTO,
    ResponseFragranceDTO,
    QueryFragranceDTO,
    ResponseFragranceExportRowsDTO,
} from "./fragrance.schema";
import { FRAGRANCE_SUPPLIER_KEY } from "./fragrance.queries";

// `useSearch` resolves `from` against the route ID (group included);
// `useNavigate` resolves `from` against the fullPath (group stripped).
const ROUTE_ID = "/(application)/suppliers/fragrance/";
const ROUTE_PATH = "/suppliers/fragrance/";

export function useFragrance(params?: QueryFragranceDTO, slug?: string) {
    const isListActive = !!(params && !slug);
    const isDetailActive = !!(slug && !params);
    const list = useQuery({
        queryKey: fragranceQueries.list(params as QueryFragranceDTO).queryKey,
        queryFn: params && !slug ? fragranceQueries.list(params).queryFn : skipToken,
    });
    const detail = useQuery({
        queryKey: fragranceQueries.detail(slug ?? "").queryKey,
        queryFn: slug && !params ? fragranceQueries.detail(slug).queryFn : skipToken,
    });
    return {
        fragrances: list.data,
        fragrance: detail.data,
        isLoading: list.isLoading || detail.isLoading,
        isError: list.isError || detail.isError,
        isFetching: list.isFetching || detail.isFetching,
        refetch: async () => {
            if (isListActive) await list.refetch();
            if (isDetailActive) await detail.refetch();
        },
    };
}

export function useFragranceForm() {
    const setNotif = useSetAtom(notificationAtom);
    const qc = useQueryClient();
    const invalidate = () => {
        void qc.invalidateQueries({ queryKey: [FRAGRANCE_SUPPLIER_KEY], type: "all" });
        void qc.invalidateQueries({
            predicate: query => query.queryKey[0] === forecastRmKeys.all[0] && query.queryKey[1] !== "run",
            type: "all",
        });
        // A supplier change moves the supplier fields and blockers of a Recommendation unit (T19, BR22).
        void invalidateRecommendationQueries(qc);
    };

    const create = useMutation<ResponseFragranceDTO, ApiClientError, RequestFragranceDTO>({
        mutationKey: ["fragrance-suppliers", "create"],
        mutationFn: (body) => fragranceService.create(body),
        onSuccess: () => {
            setNotif({
                title: "Tambah Supplier Fragrance",
                message: "Supplier fragrance berhasil ditambahkan",
            });
            invalidate();
        },
    });

    const update = useMutation<
        ResponseFragranceDTO,
        ApiClientError,
        { slug: string; body: Partial<RequestFragranceDTO> }
    >({
        mutationKey: ["fragrance-suppliers", "update"],
        mutationFn: ({ slug, body }) => fragranceService.update(slug, body),
        onSuccess: () => {
            setNotif({
                title: "Ubah Supplier Fragrance",
                message: "Supplier fragrance berhasil diperbarui",
            });
            invalidate();
        },
    });

    return { create, update };
}

export function useFragranceActions() {
    const setNotif = useSetAtom(notificationAtom);
    const setError = useSetAtom(errorAtom);
    const qc = useQueryClient();
    const invalidate = () => {
        void qc.invalidateQueries({ queryKey: [FRAGRANCE_SUPPLIER_KEY], type: "all" });
        void qc.invalidateQueries({
            predicate: query => query.queryKey[0] === forecastRmKeys.all[0] && query.queryKey[1] !== "run",
            type: "all",
        });
        void invalidateRecommendationQueries(qc);
    };

    // Soft-delete moves the fragrance supplier to trash (recoverable via restore).
    const remove = useMutation<{ deleted: boolean }, ApiClientError, string>({
        mutationFn: (slug) => fragranceService.softDelete(slug),
        onSuccess: () => {
            setNotif({
                title: "Hapus Supplier Fragrance",
                message: "Supplier fragrance dipindah ke trash",
            });
            invalidate();
        },
        onError: (err) => {
            setError({ message: err.message || "Gagal menghapus supplier fragrance" });
        },
    });

    const restore = useMutation<{ restored: boolean }, ApiClientError, string>({
        mutationFn: (slug) => fragranceService.restore(slug),
        onSuccess: () => {
            setNotif({
                title: "Restore Supplier Fragrance",
                message: "Supplier fragrance dipulihkan",
            });
            invalidate();
        },
        onError: (err) => {
            setError({ message: err.message || "Gagal memulihkan supplier fragrance" });
        },
    });

    const clean = useMutation<{ deleted: number }, ApiClientError, void>({
        mutationFn: () => fragranceService.clean(),
        onSuccess: (data) => {
            setNotif({
                title: "Kosongkan Sampah",
                message: `${data.deleted} supplier fragrance dihapus permanen`,
            });
            invalidate();
        },
        onError: (err) => {
            setError({ message: err.message || "Gagal mengosongkan Sampah" });
        },
    });

    // Export CSV of the current filter view. onSuccess turns the raw Blob into a
    // browser download; a BadRequestError (>50k rows) surfaces via errorAtom.
    const exportCsv = useMutation<Blob, ApiClientError, QueryFragranceDTO>({
        mutationFn: (params) => fragranceService.exportCsv(params),
        onSuccess: (blob) => {
            const url = URL.createObjectURL(blob);
            const link = document.createElement("a");
            link.href = url;
            link.download = "data-supplier-fragrance.csv";
            document.body.appendChild(link);
            link.click();
            document.body.removeChild(link);
            URL.revokeObjectURL(url);
            setNotif({ title: "Export Supplier Fragrance", message: "Data berhasil diunduh" });
        },
        onError: (err) => {
            setError({ message: err.message || "Gagal mengunduh data" });
        },
    });

    // Print preview via exportRows JSON endpoint — the caller handles success
    // (popup-blocker, empty-data) in the button component; BE-thrown errors
    // (e.g. the >50k row export guard) surface here via errorAtom.
    const printAll = useMutation<ResponseFragranceExportRowsDTO, ApiClientError, QueryFragranceDTO>({
        mutationKey: ["fragrance-suppliers", "print-all"],
        mutationFn: (params) => fragranceService.exportRows(params),
        onError: (err) => {
            setError({ message: err.message || "Gagal memuat data untuk dicetak" });
        },
    });

    return { remove, restore, clean, exportCsv, printAll };
}

export function useFragranceTableState() {
    const navigate = useNavigate({ from: ROUTE_PATH });
    const search = useSearch({ from: ROUTE_ID });
    const patch = useCallback(
        (next: Partial<QueryFragranceDTO>) =>
            navigate({
                from: ROUTE_PATH,
                search: (prev: QueryFragranceDTO) => ({ ...prev, ...next }),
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
                sortBy: key as QueryFragranceDTO["sortBy"],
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

    const queryParams = useMemo<QueryFragranceDTO>(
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

export function useFragranceQuery(params: QueryFragranceDTO) {
    const q = useFragrance(params);
    return { data: q.fragrances?.items ?? [], meta: q.fragrances, ...q };
}

export interface FragranceReportOptions {
    query: QueryFragranceDTO;
    columnIds: readonly string[];
    selectedIds: readonly string[];
    scope: "ALL" | "SELECTED";
    preparedBy?: PrintReportIdentity;
}

export function buildFragranceReportRequest(options: FragranceReportOptions): RequestSupplierReportDTO {
    const { page: _page, take: _take, visibleColumns: _visibleColumns, ...query } = QueryFragranceSchema.parse(options.query);
    const columns = [...new Set(options.columnIds.filter((id): id is typeof SUPPLIER_REPORT_COLUMN_KEYS[number] =>
        SUPPLIER_REPORT_COLUMN_KEYS.some((key) => key === id)))];
    return RequestSupplierReportSchema.parse({
        scope: options.scope, query, columns,
        ...(options.scope === "SELECTED" ? { selected_ids: [...new Set(options.selectedIds)] } : {}),
    });
}

export function useActionFragranceReport() {
    const action = useActionTableReport<RequestSupplierReportDTO, ResponseSupplierReportDTO>({
        csv: fragranceService.exportReportCsv, report: fragranceService.report, filename: "fragrances.csv", render: renderSupplierReport,
    });
    return {
        isPending: action.isPending,
        exportCsv: (options: FragranceReportOptions): Promise<void> => action.exportCsvSnapshot(() => buildFragranceReportRequest(options)),
        printPdf: (options: FragranceReportOptions): Promise<void> => action.printPdfSnapshot(() => buildFragranceReportRequest(options), options.preparedBy),
    };
}

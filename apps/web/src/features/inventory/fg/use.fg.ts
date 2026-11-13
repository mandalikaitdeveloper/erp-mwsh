import { QueryFGSchema } from "./fg.schema";
import { RequestFGReportSchema, FG_REPORT_COLUMN_KEYS, type RequestFGReportDTO, type ResponseFGReportDTO } from "@erp/shared/inventory/fg/fg.schema";
import { useActionTableReport } from "@/hooks/use-table-report-actions";
import type { PrintReportIdentity } from "@/lib/utils/print-report";
import { renderFGReport } from "./components/fg-print";
import { useCallback, useMemo } from "react";
import { useQuery, useMutation, useQueryClient, skipToken } from "@tanstack/react-query";
import { useSearch, useNavigate } from "@tanstack/react-router";
import { useSetAtom } from "jotai";
import { useDebouncedUrlInput } from "@/shared/hooks";
import { notificationAtom, errorAtom } from "@/shared/store";
import { ApiClientError, apiErrorCode } from "@/lib/api";
import type { FGStatusEnumDTO } from "@erp/shared";
import { invalidateRecipeBom } from "@/lib/recipe-bom-cache";
import { invalidateRawMaterialListQueries } from "@/lib/rm-cache";
import { invalidateFGForecast } from "./fg-forecast-cache";
import { updateFGListRows } from "./fg-list-cache";
import { INVENTORY_FG_KEY, inventoryFgQueries } from "./fg.queries";
import { inventoryRmQueries } from "@/features/inventory/rm/rm.queries";
import * as fgService from "./fg.service";
import type {
    RequestFGDTO,
    ResponseFGDTO,
    QueryFGDTO,
} from "./fg.schema";
import {
    FG_BULK_STATUS_BLOCKED,
    FGBulkStatusBlockedDetailsSchema,
    type FGBulkStatusBlockedDetailsDTO,
    type RequestFGBulkForecastDTO,
    type RequestFGBulkStatusDTO,
    type ResponseFGBulkStatusDTO,
    type ResponseFGCleanDTO,
    type ResponseFGDeleteDTO,
    type ResponseFGExportRowsDTO,
    type RequestFGPairedRmDTO,
} from "@erp/shared/inventory/fg/fg.schema";
import { FG_STATUS_LABEL } from "./fg.labels";
import type { RequestFGGroupingChangeDTO } from "@erp/shared/inventory/fg/grouping/grouping.schema";

// `useSearch` resolves `from` against the route ID (group included);
// `useNavigate` resolves `from` against the fullPath (group stripped).
const ROUTE_ID = "/(application)/inventory/fg/";
const ROUTE_PATH = "/inventory/fg/";

export function useInventoryFG(params?: QueryFGDTO, slug?: string) {
    const isListActive = !!(params && !slug);
    const isDetailActive = !!(slug && !params);
    const list = useQuery({
        queryKey: inventoryFgQueries.list(params as QueryFGDTO).queryKey,
        queryFn: params && !slug ? inventoryFgQueries.list(params).queryFn : skipToken,
    });
    const detail = useQuery({
        queryKey: inventoryFgQueries.detail(slug ?? "").queryKey,
        queryFn: slug && !params ? inventoryFgQueries.detail(slug).queryFn : skipToken,
    });
    return {
        fgs: list.data,
        fg: detail.data,
        isLoading: list.isLoading || detail.isLoading,
        isError: list.isError || detail.isError,
        isFetching: list.isFetching || detail.isFetching,
        refetch: async () => {
            if (isListActive) await list.refetch();
            if (!isDetailActive) return undefined;
            const result = await detail.refetch();
            return result.isError ? undefined : result.data;
        },
    };
}

export function useFormInventoryFG() {
    const setNotif = useSetAtom(notificationAtom);
    const qc = useQueryClient();
    const invalidate = () => {
        void invalidateRecipeBom(qc);
        qc.invalidateQueries({ queryKey: [INVENTORY_FG_KEY], type: "all" });
        qc.invalidateQueries({ queryKey: ["master.fg"], type: "all" });
        qc.invalidateQueries({ queryKey: ["forecast"], type: "all" });
    };

    const create = useMutation<ResponseFGDTO, ApiClientError, RequestFGDTO>({
        mutationKey: ["inventory.fg", "create"],
        mutationFn: (body) => fgService.create(body),
        onSuccess: (_data, body) => {
            if (body.forecast_group) invalidateFGForecast(qc);
            setNotif({ title: "Tambah FG", message: "Produk berhasil ditambahkan" });
            invalidate();
        },
    });

    const update = useMutation<
        ResponseFGDTO,
        ApiClientError,
        { slug: string; body: Partial<Omit<RequestFGDTO, "forecast_group" | "paired_rm">> & { forecast_group_change?: RequestFGGroupingChangeDTO } }
    >({
        mutationKey: ["inventory.fg", "update"],
        mutationFn: ({ slug, body }) => fgService.update(slug, body),
        onSuccess: (_data, { body }) => {
            if (body.forecast_group_change !== undefined) invalidateFGForecast(qc);
            setNotif({ title: "Ubah FG", message: "Produk berhasil diperbarui" });
            invalidate();
        },
    });

    return { create, update };
}

// The RM barcode limit of QueryRMSchema; a longer FG code cannot have a proposal (FG README P4).
const RM_BARCODE_MAX_LENGTH = 50;

/** FG paired RM link P3: the RM whose barcode is exactly the FG code. No request without RM read access. */
export function useFGPairedRmProposal(fgCode: string, canReadRm: boolean) {
    const enabled = canReadRm && fgCode.length > 0 && fgCode.length <= RM_BARCODE_MAX_LENGTH;
    const options = inventoryRmQueries.pairProposal(fgCode);
    return useQuery({ ...options, queryFn: enabled ? options.queryFn : skipToken });
}

export function useActionFGPairRm() {
    const setNotif = useSetAtom(notificationAtom);
    const qc = useQueryClient();
    return useMutation<ResponseFGDTO, ApiClientError, { slug: string; body: RequestFGPairedRmDTO }>({
        mutationKey: ["inventory.fg", "pair-rm"],
        mutationFn: ({ slug, body }) => fgService.pairRm(slug, body),
        onSuccess: ({ paired_rm }) => {
            void invalidateRecipeBom(qc);
            qc.invalidateQueries({ queryKey: [INVENTORY_FG_KEY], type: "all" });
            qc.invalidateQueries({ queryKey: ["master.fg"], type: "all" });
            invalidateRawMaterialListQueries(qc);
            setNotif({
                title: "RM Pasangan",
                message: paired_rm ? `RM pasangan "${paired_rm.name}" berhasil dihubungkan.` : "RM pasangan berhasil dihubungkan.",
            });
        },
    });
}

export function readFGBulkStatusBlockedDetails(error: unknown): FGBulkStatusBlockedDetailsDTO | undefined {
    if (!(error instanceof ApiClientError) || error.status !== 409 || apiErrorCode(error) !== FG_BULK_STATUS_BLOCKED) {
        return undefined;
    }
    const body = error.body;
    if (typeof body !== "object" || body === null || !("details" in body)) return undefined;

    const result = FGBulkStatusBlockedDetailsSchema.safeParse(body.details);
    return result.success ? result.data : undefined;
}

export function useActionInventoryFG() {
    const setNotif = useSetAtom(notificationAtom);
    const setError = useSetAtom(errorAtom);
    const qc = useQueryClient();
    const invalidate = () => {
        void invalidateRecipeBom(qc);
        qc.invalidateQueries({ queryKey: [INVENTORY_FG_KEY], type: "all" });
        qc.invalidateQueries({ queryKey: ["master.fg"], type: "all" });
        qc.invalidateQueries({ queryKey: ["forecast"], type: "all" });
        // An FG delete or restore moves its paired RM too.
        invalidateRawMaterialListQueries(qc);
    };

    // Lifecycle is a status enum; the BE PATCH /status/:slug sets it directly.
    const changeStatus = useMutation<
        ResponseFGDTO,
        ApiClientError,
        { slug: string; status: FGStatusEnumDTO }
    >({
        mutationFn: ({ slug, status }) => fgService.changeStatus(slug, status),
        onSuccess: ({ status, updated_at, updated_by, deleted_at }, { slug }) => {
            if (!deleted_at) updateFGListRows(qc, [slug], { status, updated_at, updated_by });
            setNotif({
                title: "Status FG",
                message: `Status produk diubah ke ${FG_STATUS_LABEL[status]}`,
            });
            invalidate();
        },
        onError: (err) => {
            setError({ message: err.message || "Gagal mengubah status produk" });
        },
    });

    const changeBulkStatus = useMutation<ResponseFGBulkStatusDTO, ApiClientError, RequestFGBulkStatusDTO>({
        mutationKey: ["inventory.fg", "bulk-status"],
        mutationFn: (body) => fgService.changeBulkStatus(body),
        onSuccess: ({ changed_count }, { slugs, status }) => {
            updateFGListRows(qc, slugs, { status });
            const label = FG_STATUS_LABEL[status];
            setNotif({
                title: "Ubah Status Produk",
                message: changed_count === 0
                    ? `Semua produk terpilih sudah berstatus ${label}`
                    : `${changed_count} produk diubah ke ${label}`,
            });
            invalidate();
        },
    });

    // Soft-delete moves the FG to trash (recoverable via restore).
    const remove = useMutation<ResponseFGDeleteDTO, ApiClientError, { slug: string; trashPairedRm?: boolean }>({
        mutationFn: ({ slug, trashPairedRm }) =>
            trashPairedRm === undefined ? fgService.softDelete(slug) : fgService.softDelete(slug, { trashPairedRm }),
        onSuccess: ({ paired_rm, released_rm }) => {
            setNotif({
                title: "Hapus FG",
                message: paired_rm
                    ? `Produk dipindah ke trash. RM pasangan "${paired_rm.name}" ikut dipindah ke trash.`
                    : released_rm
                        ? `Produk dipindah ke trash. RM pasangan "${released_rm.name}" tetap aktif dan dilepas dari produk ini.`
                        : "Produk dipindah ke trash",
            });
            invalidate();
        },
        onError: (err) => {
            setError({ message: err.message || "Gagal menghapus produk" });
        },
    });

    const restore = useMutation<ResponseFGDTO, ApiClientError, string>({
        mutationFn: (slug) => fgService.restore(slug),
        onSuccess: () => {
            setNotif({ title: "Restore FG", message: "Produk dipulihkan" });
            invalidate();
        },
        onError: (err) => {
            setError({ message: err.message || "Gagal memulihkan produk" });
        },
    });

    const clean = useMutation<ResponseFGCleanDTO, ApiClientError, void>({
        mutationFn: () => fgService.clean(),
        onSuccess: (data) => {
            setNotif({
                title: "Kosongkan Sampah",
                message: data.skipped_count > 0
                    ? `${data.count} produk dihapus permanen, ${data.skipped_count} dipertahankan karena memiliki forecast Finalized atau riwayat pergerakan stok`
                    : `${data.count} produk dihapus permanen`,
            });
            invalidate();
        },
        onError: (err) => {
            setError({ message: err.message || "Gagal mengosongkan Sampah" });
        },
    });

    const exportCsv = useMutation<Blob, ApiClientError, QueryFGDTO>({
        mutationFn: (params) => fgService.exportCsv(params),
        onSuccess: (blob) => {
            const url = URL.createObjectURL(blob);
            const link = document.createElement("a");
            link.href = url;
            link.download = "data-finish-goods.csv";
            document.body.appendChild(link);
            link.click();
            document.body.removeChild(link);
            URL.revokeObjectURL(url);
            setNotif({ title: "Export FG", message: "Data berhasil diunduh" });
        },
        onError: (err) => {
            setError({ message: err.message || "Gagal mengunduh data" });
        },
    });

    // Same shape/columns as exportCsv (BE exportRows shares the row-builder with
    // exportCsv) — the print dialog's column picker reuses those exact keys.
    const printAll = useMutation<ResponseFGExportRowsDTO, ApiClientError, QueryFGDTO>({
        mutationFn: (params) => fgService.exportRows(params),
        onError: (err) => {
            setError({ message: err.message || "Gagal memuat data untuk dicetak" });
        },
    });

    const bulkForecast = useMutation<
        { affected: number },
        ApiClientError,
        RequestFGBulkForecastDTO
    >({
        mutationKey: ["inventory.fg", "forecast-eligibility"],
        mutationFn: (body) => fgService.bulkForecast(body),
        onSuccess: (data, { slugs, is_others }) => {
            if (data.affected === new Set(slugs).size) {
                updateFGListRows(qc, slugs, { is_others });
            }
            setNotif({
                title: "Ubah Status Others",
                message: `${data.affected} produk diperbarui`,
            });
            invalidate();
        },
        onError: (err) => {
            setError({ message: err.message || "Gagal mengubah status others" });
        },
    });

    return {
        changeStatus,
        changeBulkStatus,
        remove,
        restore,
        clean,
        exportCsv,
        printAll,
        bulkForecast,
    };
}

type FGView = "products" | "discontinued" | "trash";

export function useInventoryFGTableState() {
    const navigate = useNavigate({ from: ROUTE_PATH });
    const search = useSearch({ from: ROUTE_ID });
    const patch = useCallback(
        (next: Partial<QueryFGDTO>) =>
            navigate({
                from: ROUTE_PATH,
                search: (prev) => ({ ...prev, ...next }),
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
                sortBy: key as QueryFGDTO["sortBy"],
                sortOrder: sortBy === key && sortOrder === "asc" ? "desc" : "asc",
                page: 1,
            });
        },
        [sortBy, sortOrder, patch],
    );

    const isTrashMode = search.trash === true;
    const isDiscontinueMode = !isTrashMode && search.status === "DISCONTINUE";
    const view: FGView = isTrashMode ? "trash" : isDiscontinueMode ? "discontinued" : "products";
    const setView = (next: FGView) => {
        if (next === view) return;
        const status = next === "discontinued" ? "DISCONTINUE"
            : search.status === "DISCONTINUE" ? undefined : search.status;
        void patch({ status, trash: next === "trash" ? true : undefined, page: 1 });
    };

    const resetFilters = () => {
        setSearchInput("");
        patch({
            search: undefined,
            gender: undefined,
            status: isDiscontinueMode ? "DISCONTINUE" : undefined,
            category_slug: undefined,
            size: undefined,
            sortBy: undefined,
            sortOrder: undefined,
            page: 1,
        });
    };

    const queryParams = useMemo<QueryFGDTO>(
        () => ({
            take: search.take ?? 25,
            page: search.page ?? 1,
            search: search.search ?? undefined,
            sortBy,
            sortOrder,
            gender: search.gender,
            status: search.status,
            // The main view and Trash hide DISCONTINUE; only the Discontinue toggle shows it.
            exclude_status: !search.status ? "DISCONTINUE" : undefined,
            category_slug: search.category_slug,
            size: search.size,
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
        isDiscontinueMode,
        view,
        setView,
        resetFilters,
        queryParams,
        setPage: (p: number) => patch({ page: p }),
        setPageSize: (t: number) => patch({ take: t, page: 1 }),
        patch,
    };
}

export function useInventoryFGQuery(params: QueryFGDTO) {
    const q = useInventoryFG(params);
    return { data: q.fgs?.items ?? [], meta: q.fgs, ...q };
}

export interface FGReportOptions {
    query: QueryFGDTO;
    columnIds: readonly string[];
    selectedIds: readonly string[];
    scope: "ALL" | "SELECTED";
    preparedBy?: PrintReportIdentity;
}

function reportFGColumnId(id: string): string {
    switch (id) {
        case "safety_percentage": return "safety";
        case "distribution_percentage": return "distribution";
        case "z_value": return "zValue";
        case "lead_time": return "leadTime";
        case "unit": return "uom";
        case "is_others": return "others";
        default: return id;
    }
}

export function buildFGReportRequest(options: FGReportOptions): RequestFGReportDTO {
    const { page: _page, take: _take, visibleColumns: _visibleColumns, ...query } = QueryFGSchema.parse(options.query);
    const columns = [...new Set(options.columnIds.map(reportFGColumnId).filter((id): id is typeof FG_REPORT_COLUMN_KEYS[number] =>
        FG_REPORT_COLUMN_KEYS.some((key) => key === id)))];
    return RequestFGReportSchema.parse({
        scope: options.scope, query, columns,
        ...(options.scope === "SELECTED" ? { selected_ids: [...new Set(options.selectedIds)] } : {}),
    });
}

export function useActionFGReport() {
    const action = useActionTableReport<RequestFGReportDTO, ResponseFGReportDTO>({
        csv: fgService.exportReportCsv, report: fgService.report, filename: "fgs.csv", render: renderFGReport,
    });
    return {
        isPending: action.isPending,
        exportCsv: (options: FGReportOptions): Promise<void> => action.exportCsvSnapshot(() => buildFGReportRequest(options)),
        printPdf: (options: FGReportOptions): Promise<void> => action.printPdfSnapshot(() => buildFGReportRequest(options), options.preparedBy),
    };
}

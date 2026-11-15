import { QueryRMSchema } from "@erp/shared/inventory/rm/rm.schema";
import { RequestRMReportSchema, RM_REPORT_COLUMN_KEYS, type RequestRMReportDTO, type ResponseRMReportDTO } from "@erp/shared/inventory/rm/rm.schema";
import { useActionTableReport } from "@/hooks/use-table-report-actions";
import type { PrintReportIdentity } from "@/lib/utils/print-report";
import { renderRMReport } from "./components/rm-print";
import { useCallback, useMemo } from "react";
import {
  useQuery,
  useMutation,
  useQueryClient,
  skipToken,
} from "@tanstack/react-query";
import { useSearch, useNavigate } from "@tanstack/react-router";
import { useSetAtom } from "jotai";
import { useDebouncedUrlInput } from "@/shared/hooks";
import { notificationAtom, errorAtom } from "@/shared/store";
import type { ApiClientError } from "@/lib/api";
import type { ItemStatusEnumDTO } from "@erp/shared";
import type { RequestAddFGRoleDTO, ResponseItemRoleDTO } from "@erp/shared/inventory/item/item.schema";
import { invalidateItemMasterQueries } from "@/lib/rm-cache";
import { itemErrorMessage } from "@/lib/utils/error";
import { inventoryRmQueries } from "./rm.queries";
import * as rmService from "./rm.service";
import type {
  RequestRMDTO,
  ResponseRMDTO,
  RequestRMBulkForecastDTO,
} from "@erp/shared/inventory/rm/rm.schema";
import type { QueryRMDTO } from "./rm.schema";
import type { ResponseRMExportRowsDTO } from "@erp/shared/inventory/rm/rm.schema";

// `useSearch` resolves `from` against the route ID (group included);
// `useNavigate` resolves `from` against the fullPath (group stripped).
const ROUTE_ID = "/(application)/inventory/rm/";
const ROUTE_PATH = "/inventory/rm/";

export function useInventoryRM(params?: QueryRMDTO, slug?: string) {
  const isListActive = !!(params && !slug);
  const isDetailActive = !!(slug && !params);
  const list = useQuery({
    queryKey: inventoryRmQueries.list(params as QueryRMDTO).queryKey,
    queryFn:
      params && !slug ? inventoryRmQueries.list(params).queryFn : skipToken,
  });
  const detail = useQuery({
    queryKey: inventoryRmQueries.detail(slug ?? "").queryKey,
    queryFn:
      slug && !params ? inventoryRmQueries.detail(slug).queryFn : skipToken,
  });
  return {
    rms: list.data,
    rm: detail.data,
    listIsLoading: list.isLoading,
    listIsError: list.isError,
    listIsFetching: list.isFetching,
    isLoading: list.isLoading || detail.isLoading,
    isError: list.isError || detail.isError,
    isFetching: list.isFetching || detail.isFetching,
    listRefetch: list.refetch,
    refetch: async () => {
      if (isListActive) await list.refetch();
      if (isDetailActive) await detail.refetch();
    },
  };
}

export function useFormInventoryRM() {
  const setNotif = useSetAtom(notificationAtom);
  const qc = useQueryClient();
  // IM20: both menus read the same item, so a write refreshes the FG and the RM roots.
  const invalidate = () => invalidateItemMasterQueries(qc);

  const create = useMutation<ResponseRMDTO, ApiClientError, RequestRMDTO>({
    mutationKey: ["inventory.rm", "create"],
    mutationFn: (body) => rmService.create(body),
    onSuccess: () => {
      setNotif({ title: "Tambah RM", message: "Raw material ditambahkan" });
      invalidate();
    },
  });

  const update = useMutation<
    ResponseRMDTO,
    ApiClientError,
    { slug: string; body: Partial<RequestRMDTO> }
  >({
    mutationKey: ["inventory.rm", "update"],
    mutationFn: ({ slug, body }) => rmService.update(slug, body),
    onSuccess: () => {
      setNotif({ title: "Ubah RM", message: "Raw material diperbarui" });
      invalidate();
    },
  });

  return { create, update };
}

export function useActionInventoryRM() {
  const setNotif = useSetAtom(notificationAtom);
  const setError = useSetAtom(errorAtom);
  const qc = useQueryClient();
  const invalidate = () => invalidateItemMasterQueries(qc);

  // IM3: an RM item has a status. The server also checks the write key of every other active role (IM5).
  const changeStatus = useMutation<
    ResponseRMDTO,
    ApiClientError,
    { slug: string; status: ItemStatusEnumDTO }
  >({
    mutationKey: ["inventory.rm", "status"],
    mutationFn: ({ slug, status }) => rmService.changeStatus(slug, status),
    onSuccess: () => {
      setNotif({ title: "Status RM", message: "Status raw material diperbarui" });
      invalidate();
    },
    onError: (err) =>
      setError({ message: itemErrorMessage(err) ?? (err.message || "Gagal mengubah status RM") }),
  });

  const softDelete = useMutation<{ deleted: boolean }, ApiClientError, string>({
    mutationFn: (slug) => rmService.softDelete(slug),
    onSuccess: () => {
      setNotif({
        title: "Hapus RM",
        message: "Raw material dipindah ke trash",
      });
      invalidate();
    },
    onError: (err) =>
      setError({ message: err.message || "Gagal menghapus RM" }),
  });

  const restore = useMutation<{ restored: boolean }, ApiClientError, string>({
    mutationFn: (slug) => rmService.restore(slug),
    onSuccess: () => {
      setNotif({ title: "Restore RM", message: "Raw material dipulihkan" });
      invalidate();
    },
    onError: (err) => setError({ message: err.message || "Gagal restore RM" }),
  });

  const hardDelete = useMutation<{ deleted: boolean }, ApiClientError, string>({
    mutationFn: (slug) => rmService.hardDelete(slug),
    onSuccess: () => {
      setNotif({
        title: "Hapus Permanen",
        message: "Raw material dihapus permanen",
      });
      invalidate();
    },
    onError: (err) =>
      setError({ message: err.message || "Gagal hapus permanen" }),
  });

  const clean = useMutation<{ deleted: number }, ApiClientError, void>({
    mutationFn: () => rmService.clean(),
    onSuccess: (data) => {
      setNotif({
        title: "Kosongkan Sampah",
        message: `${data.deleted} bahan baku dihapus permanen`,
      });
      invalidate();
    },
    onError: (err) =>
      setError({ message: err.message || "Gagal mengosongkan Sampah" }),
  });

  // Export CSV of the current filter view. onSuccess turns the raw Blob into a
  // browser download; a BadRequestError (>50k rows) surfaces via errorAtom.
  const exportCsv = useMutation<Blob, ApiClientError, QueryRMDTO>({
    mutationFn: (params) => rmService.exportCsv(params),
    onSuccess: (blob) => {
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = "data-rm.csv";
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
      setNotif({
        title: "Export Raw Material",
        message: "Data berhasil diunduh",
      });
    },
    onError: (err) =>
      setError({ message: err.message || "Gagal mengunduh data" }),
  });

  // Same shape/columns as exportCsv (BE exportRows shares the row-builder with
  // exportCsv) — the print dialog's column picker reuses those exact keys.
  const printAll = useMutation<
    ResponseRMExportRowsDTO,
    ApiClientError,
    QueryRMDTO
  >({
    mutationFn: (params) => rmService.exportRows(params),
    onError: (err) => {
      setError({ message: err.message || "Gagal memuat data untuk dicetak" });
    },
  });

  const bulkForecast = useMutation<
    { affected: number },
    ApiClientError,
    RequestRMBulkForecastDTO
  >({
    mutationKey: ["inventory.rm", "forecast-eligibility"],
    mutationFn: (body) => rmService.bulkForecast(body),
    onSuccess: (data) => {
      setNotif({
        title: "Ubah Status Forecast",
        message: `${data.affected} material diperbarui`,
      });
      invalidate();
    },
    onError: (err) =>
      setError({ message: err.message || "Gagal mengubah status forecast" }),
  });

  return {
    changeStatus,
    softDelete,
    restore,
    hardDelete,
    clean,
    exportCsv,
    printAll,
    bulkForecast,
  };
}

/**
 * FG role of an RM item (IM2): add or soft-remove it. Both menus refresh (IM20). The error text comes from
 * the N7 code; a 404 also refreshes the lists, because the row is gone or in Trash (ui.md "Forms").
 */
export function useActionRMRole() {
  const setNotif = useSetAtom(notificationAtom);
  const setError = useSetAtom(errorAtom);
  const qc = useQueryClient();

  const onError = (error: ApiClientError, fallback: string) => {
    setError({ message: itemErrorMessage(error, { role: "FG" }) ?? (error.message || fallback) });
    if (error.status === 404) invalidateItemMasterQueries(qc);
  };

  const addFgRole = useMutation<ResponseItemRoleDTO, ApiClientError, { slug: string; body: RequestAddFGRoleDTO }>({
    mutationKey: ["inventory.rm", "add-fg-role"],
    mutationFn: ({ slug, body }) => rmService.addFgRole(slug, body),
    onSuccess: () => {
      setNotif({ title: "Peran FG", message: "Peran FG ditambahkan." });
      invalidateItemMasterQueries(qc);
    },
    onError: (error) => onError(error, "Gagal menambah peran FG"),
  });

  const removeFgRole = useMutation<ResponseItemRoleDTO, ApiClientError, string>({
    mutationKey: ["inventory.rm", "remove-fg-role"],
    mutationFn: (slug) => rmService.removeFgRole(slug),
    onSuccess: () => {
      setNotif({ title: "Peran FG", message: "Peran FG dihapus." });
      invalidateItemMasterQueries(qc);
    },
    onError: (error) => onError(error, "Gagal menghapus peran FG"),
  });

  return { addFgRole, removeFgRole };
}

export function useInventoryRMTableState() {
  const navigate = useNavigate({ from: ROUTE_PATH });
  const search = useSearch({ from: ROUTE_ID });
  const patch = useCallback(
    (next: Partial<QueryRMDTO>) =>
      navigate({
        from: ROUTE_PATH,
        search: (prev: QueryRMDTO) => ({ ...prev, ...next }),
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
        sortBy: key as QueryRMDTO["sortBy"],
        sortOrder: sortBy === key && sortOrder === "asc" ? "desc" : "asc",
        page: 1,
      });
    },
    [sortBy, sortOrder, patch],
  );

  const isTrashMode = search.trash === true;
  const toggleTrashMode = () =>
    patch({ trash: isTrashMode ? undefined : true, page: 1 });

  const resetFilters = () => {
    setSearchInput("");
    patch({
      search: undefined,
      category_slug: undefined,
      unit_slug: undefined,
      supplier_slug: undefined,
      sortBy: undefined,
      sortOrder: undefined,
      page: 1,
    });
  };

  const queryParams = useMemo<QueryRMDTO>(
    () => ({
      take: search.take ?? 25,
      page: search.page ?? 1,
      search: search.search ?? undefined,
      sortBy,
      sortOrder,
      category_slug: search.category_slug,
      unit_slug: search.unit_slug,
      supplier_slug: search.supplier_slug,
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

export function useInventoryRMQuery(params?: QueryRMDTO) {
  const q = useInventoryRM(params);
  return {
    data: q.rms?.items ?? [],
    meta: q.rms,
    ...q,
    isLoading: q.listIsLoading,
    isError: q.listIsError,
    isFetching: q.listIsFetching,
    refetch: q.listRefetch,
  };
}

export interface RMReportOptions {
    query: QueryRMDTO;
    columnIds: readonly string[];
    selectedIds: readonly string[];
    scope: "ALL" | "SELECTED";
    preparedBy?: PrintReportIdentity;
}

function reportRMColumnId(id: string): string {
    switch (id) {
        case "is_others": return "others";
        case "z_value": return "zValue";
        case "suppliers": return "supplier";
        default: return id;
    }
}

export function buildRMReportRequest(options: RMReportOptions): RequestRMReportDTO {
    const { page: _page, take: _take, visibleColumns: _visibleColumns, ...query } = QueryRMSchema.parse(options.query);
    const columns = [...new Set(options.columnIds.map(reportRMColumnId).filter((id): id is typeof RM_REPORT_COLUMN_KEYS[number] =>
        RM_REPORT_COLUMN_KEYS.some((key) => key === id)))];
    return RequestRMReportSchema.parse({
        scope: options.scope, query, columns,
        ...(options.scope === "SELECTED" ? { selected_ids: [...new Set(options.selectedIds)] } : {}),
    });
}

export function useActionRMReport() {
    const action = useActionTableReport<RequestRMReportDTO, ResponseRMReportDTO>({
        csv: rmService.exportReportCsv, report: rmService.report, filename: "rms.csv", render: renderRMReport,
    });
    return {
        isPending: action.isPending,
        exportCsv: (options: RMReportOptions): Promise<void> => action.exportCsvSnapshot(() => buildRMReportRequest(options)),
        printPdf: (options: RMReportOptions): Promise<void> => action.printPdfSnapshot(() => buildRMReportRequest(options), options.preparedBy),
    };
}

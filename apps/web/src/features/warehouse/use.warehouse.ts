import { useCallback, useMemo } from "react";
import { useQuery, useMutation, useQueryClient, skipToken } from "@tanstack/react-query";
import { useSearch, useNavigate } from "@tanstack/react-router";
import { useSetAtom } from "jotai";
import { useDebouncedUrlInput } from "@/shared/hooks";
import { notificationAtom, errorAtom } from "@/shared/store";
import { apiErrorCode, type ApiClientError } from "@/lib/api";
import { WAREHOUSE_ERROR_CODE } from "@erp/shared/warehouse/warehouse.schema";
import { WAREHOUSE_MAIN_LOCKED_MESSAGE } from "./warehouse.constants";
import { cleanTrashResultMessage } from "@/lib/clean-trash-message";
import { warehouseQueries } from "./warehouse.queries";
import * as warehouseService from "./warehouse.service";
import {
    QueryWarehouseSchema,
    type RequestWarehouseDTO,
    type RequestWarehouseMainDTO,
    type UpdateWarehouseDTO,
    type ResponseWarehouseDTO,
    type QueryWarehouseDTO,
    type ResponseCleanWarehouseDTO,
} from "@erp/shared/warehouse/warehouse.schema";
import { warehouseTransferKeys } from "@/features/warehouse/transfer/transfer.queries";
import { WAREHOUSE_KEY } from "./warehouse.queries";
import { purchaseTrackingKeys } from "@/features/purchase/tracking/tracking.queries";
import { qcIncomingKeys } from "@/features/qc/incoming/incoming.queries";

/**
 * The toast of Kosongkan Sampah (BR48, AC83). The kept count shows only when item stock history kept a Warehouse.
 * The shared formatter (`lib/clean-trash-message.ts`) builds the text.
 */
function cleanWarehouseResultMessage({ deleted, skipped }: ResponseCleanWarehouseDTO): string {
    return cleanTrashResultMessage(
        { count: deleted, skipped },
        "gudang",
        "punya riwayat stok item",
        "Tidak ada gudang yang dihapus.",
    );
}

// `useSearch` resolves `from` against the route ID (group included);
// `useNavigate` resolves `from` against the fullPath (group stripped).
const ROUTE_ID = "/(application)/warehouse/";
const ROUTE_PATH = "/warehouse/";

// BR1: Daftar Gudang sorts by name A–Z until the URL holds a sort.
export const WAREHOUSE_DEFAULT_SORT = { sortBy: "name", sortOrder: "asc" } as const;

/** Parses the list search of the URL. The schema default is `updated_at desc`, so the default sort is set here first. */
export function parseWarehouseListSearch(search: Record<string, unknown>): QueryWarehouseDTO {
    return QueryWarehouseSchema.parse({
        ...search,
        sortBy: search.sortBy ?? WAREHOUSE_DEFAULT_SORT.sortBy,
        sortOrder: search.sortOrder ?? WAREHOUSE_DEFAULT_SORT.sortOrder,
    });
}

export function useWarehouse(params?: QueryWarehouseDTO, slug?: string) {
    const isListActive = !!(params && !slug);
    const isDetailActive = !!(slug && !params);
    const list = useQuery({
        queryKey: warehouseQueries.list(params as QueryWarehouseDTO).queryKey,
        queryFn: params && !slug ? warehouseQueries.list(params).queryFn : skipToken,
    });
    const detail = useQuery({
        queryKey: warehouseQueries.detail(slug ?? "").queryKey,
        queryFn: slug && !params ? warehouseQueries.detail(slug).queryFn : skipToken,
    });
    return {
        warehouses: list.data,
        warehouse: detail.data,
        isLoading: list.isLoading || detail.isLoading,
        isError: list.isError || detail.isError,
        isFetching: list.isFetching || detail.isFetching,
        refetch: async () => {
            if (isListActive) await list.refetch();
            if (isDetailActive) await detail.refetch();
        },
    };
}

export function useWarehouseSupplyOptions(enabled: boolean) {
    const options = warehouseQueries.supplyOptions();
    const query = useQuery({ queryKey: options.queryKey, queryFn: enabled ? options.queryFn : skipToken });
    return { ...query, isLoading: enabled && query.isPending };
}

export function useWarehouseForm() {
    const setNotif = useSetAtom(notificationAtom);
    const qc = useQueryClient();
    const invalidate = async (slug?: string) => {
        await Promise.all([
            qc.invalidateQueries({ queryKey: slug ? warehouseQueries.detail(slug).queryKey : ["warehouses"], type: "all" }),
            ...(slug ? [qc.invalidateQueries({ queryKey: [WAREHOUSE_KEY], type: "all" })] : []),
            qc.invalidateQueries({ queryKey: warehouseTransferKeys.all, type: "all" }),
        ]);
    };

    const create = useMutation<ResponseWarehouseDTO, ApiClientError, RequestWarehouseDTO>({
        mutationKey: ["warehouses", "create"],
        mutationFn: (body) => warehouseService.create(body),
        onSuccess: () => {
            setNotif({ title: "Tambah Gudang", message: "Gudang berhasil ditambahkan" });
            invalidate();
        },
    });

    const update = useMutation<
        ResponseWarehouseDTO,
        ApiClientError,
        { slug: string; body: UpdateWarehouseDTO; successMessage?: string }
    >({
        mutationKey: ["warehouses", "update"],
        mutationFn: ({ slug, body }) => warehouseService.update(slug, body),
        onSuccess: async (_data, variables) => {
            setNotif({ title: variables.successMessage ? "Jaringan Pasokan Gudang" : "Ubah Gudang", message: variables.successMessage ?? "Gudang berhasil diperbarui" });
            await invalidate(variables.slug);
        },
        onError: async (error, variables) => {
            if (error.status === 404) {
                await qc.invalidateQueries({ queryKey: warehouseQueries.detail(variables.slug).queryKey, type: "all" });
            }
        },
    });

    return { create, update };
}

export function useWarehouseActions() {
    const setNotif = useSetAtom(notificationAtom);
    const setError = useSetAtom(errorAtom);
    const qc = useQueryClient();
    const invalidate = () => qc.invalidateQueries({ queryKey: [WAREHOUSE_KEY], type: "all" });

    // Soft-delete moves the warehouse to trash (recoverable via restore).
    const remove = useMutation<{ deleted: boolean }, ApiClientError, string>({
        mutationFn: (slug) => warehouseService.softDelete(slug),
        onSuccess: () => {
            setNotif({ title: "Hapus Gudang", message: "Gudang dipindah ke trash" });
            invalidate();
        },
        onError: (err) => {
            // BR13: a main Warehouse cannot go to the trash; the UI owns the wording.
            if (err.status === 409 && apiErrorCode(err) === WAREHOUSE_ERROR_CODE.WAREHOUSE_MAIN_LOCKED) {
                setError({ message: WAREHOUSE_MAIN_LOCKED_MESSAGE });
                return;
            }
            setError({ message: err.message || "Gagal menghapus gudang" });
        },
    });

    const restore = useMutation<{ restored: boolean }, ApiClientError, string>({
        mutationFn: (slug) => warehouseService.restore(slug),
        onSuccess: () => {
            setNotif({ title: "Restore Gudang", message: "Gudang dipulihkan" });
            invalidate();
        },
        onError: (err) => {
            setError({ message: err.message || "Gagal memulihkan gudang" });
        },
    });

    const clean = useMutation<ResponseCleanWarehouseDTO, ApiClientError, void>({
        mutationFn: () => warehouseService.clean(),
        onSuccess: (data) => {
            setNotif({
                title: "Kosongkan Sampah",
                message: cleanWarehouseResultMessage(data),
            });
            invalidate();
        },
        onError: (err) => {
            setError({ message: err.message || "Gagal mengosongkan Sampah" });
        },
    });

    return { remove, restore, clean };
}

/**
 * Move the main mark to a Warehouse (supply BR10). The move also writes the old holder, so the root key refreshes the
 * list and every detail. The destination option readers of Purchase tracking and QC list only the main holders.
 * The dialog shows the error (422, 409), so this hook sets no error toast. A 409 may mean a concurrent move, so the
 * caches refresh on error too.
 */
export function useActionSetWarehouseMain() {
    const setNotif = useSetAtom(notificationAtom);
    const qc = useQueryClient();
    const refresh = () =>
        Promise.all([
            qc.invalidateQueries({ queryKey: [WAREHOUSE_KEY], type: "all" }),
            qc.invalidateQueries({ queryKey: purchaseTrackingKeys.destinationWarehouses(), type: "all" }),
            qc.invalidateQueries({ queryKey: qcIncomingKeys.destinationWarehouses(), type: "all" }),
        ]);

    return useMutation<ResponseWarehouseDTO, ApiClientError, { slug: string; body: RequestWarehouseMainDTO }>({
        mutationKey: ["warehouses", "main"],
        mutationFn: ({ slug, body }) => warehouseService.setMain(slug, body),
        onSuccess: async () => {
            setNotif({ title: "Gudang Utama", message: "Gudang utama berhasil dipindahkan" });
            await refresh();
        },
        onError: async (error) => {
            if (error.status === 409) await refresh();
        },
    });
}

export function useWarehouseTableState() {
    const navigate = useNavigate({ from: ROUTE_PATH });
    const search = useSearch({ from: ROUTE_ID });
    const patch = useCallback(
        (next: Partial<QueryWarehouseDTO>) =>
            navigate({
                from: ROUTE_PATH,
                search: (prev: QueryWarehouseDTO) => ({ ...prev, ...next }),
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

    const sortBy = search.sortBy ?? WAREHOUSE_DEFAULT_SORT.sortBy;
    const sortOrder = search.sortOrder ?? WAREHOUSE_DEFAULT_SORT.sortOrder;
    const onSort = useCallback(
        (key: string) => {
            patch({
                sortBy: key as QueryWarehouseDTO["sortBy"],
                sortOrder: sortBy === key && sortOrder === "asc" ? "desc" : "asc",
                page: 1,
            });
        },
        [sortBy, sortOrder, patch],
    );

    // Single-value type membership filter (BE `type: { has }`); undefined = all.
    const typeFilter = search.type;
    const setTypeFilter = (type: QueryWarehouseDTO["type"]) => patch({ type, page: 1 });

    const stockRoleFilter = search.stock_role;
    const setStockRoleFilter = (stock_role: QueryWarehouseDTO["stock_role"]) => patch({ stock_role, page: 1 });

    // "Trash" mode === viewing soft-deleted rows (BE `trash=true`).
    const isTrashMode = search.trash === true;
    const toggleTrashMode = () => patch({ trash: isTrashMode ? undefined : true, page: 1 });

    const resetFilters = () => {
        setSearchInput("");
        patch({ search: undefined, sortBy: undefined, sortOrder: undefined, type: undefined, stock_role: undefined, page: 1 });
    };

    const queryParams = useMemo<QueryWarehouseDTO>(
        () => ({
            take: search.take ?? 25,
            page: search.page ?? 1,
            search: search.search ?? undefined,
            type: search.type,
            stock_role: search.stock_role,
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
        typeFilter,
        setTypeFilter,
        stockRoleFilter,
        setStockRoleFilter,
        isTrashMode,
        toggleTrashMode,
        resetFilters,
        queryParams,
        setPage: (p: number) => patch({ page: p }),
        setPageSize: (t: number) => patch({ take: t, page: 1 }),
        patch,
    };
}

export function useWarehouseQuery(params: QueryWarehouseDTO) {
    const q = useWarehouse(params);
    return { data: q.warehouses?.items ?? [], meta: q.warehouses, ...q };
}

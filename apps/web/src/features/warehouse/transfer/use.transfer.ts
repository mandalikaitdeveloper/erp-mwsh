import { skipToken, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef } from "react";
import { useCallback, useMemo } from "react";
import { useAtomValue, useSetAtom, useStore } from "jotai";
import { currentUserAtom } from "@/features/auth/auth.store";
import { useCommandOutcome } from "@/hooks/use-command-outcome";
import { useCommandAttemptSlot, type CommandAttemptSlot } from "@/hooks/use-command-attempt-slot";
import { useNavigate, useSearch } from "@tanstack/react-router";
import type {
  QueryStockTransferDTO,
  QueryStockTransferItemOptionDTO,
  QueryStockTransferOutletItemOptionDTO,
  QueryStockTransferOutletWarehouseOptionDTO,
  RequestStockTransferActionDTO,
  RequestStockTransferDTO,
  RequestStockTransferOutletReceiptDTO,
  RequestStockTransferPrepareDTO,
  RequestStockTransferReceiptDTO,
  RequestStockTransferResolutionDTO,
  RequestStockTransferReservationReductionDTO,
} from "@erp/shared/warehouse/transfer/transfer.schema";
import { useDebouncedUrlInput } from "@/shared/hooks";
import { apiErrorCode, type ApiClientError } from "@/lib/api";
import type { QueryStockTransferWarehouseOptionDTO, ResponseStockTransferDTO } from "@erp/shared/warehouse/transfer/transfer.schema";
import { errorAtom, notificationAtom } from "@/shared/store";
import * as transferService from "./transfer.service";
import { transferQueries, warehouseTransferKeys } from "./transfer.queries";
import { warehouseMyTasksKeys } from "@/features/warehouse/my-tasks/my-tasks.queries";
import { ITEM_STOCK_QUERY_ROOT } from "@/features/warehouse/item-stock/stock/stock.queries";
import { ITEM_STOCK_TAB_QUERY_ROOT } from "@/features/warehouse/item-stock/tab/tab.queries";
import { OUTLET_ITEM_STOCK_QUERY_ROOT } from "@/features/warehouse/item-stock/outlet/outlet.queries";
import { forecastKeys } from "@/features/forecast/forecast.queries";
import { forecastOthersKeys } from "@/features/forecast/others/others.queries";
import { forecastRmKeys } from "@/features/forecast/rm/rm.queries";

export function useTransferList(query: Partial<QueryStockTransferDTO>) {
  return useQuery({ ...transferQueries.list(query), staleTime: 30_000 });
}

export function useTransferDetail(slug: string | undefined) {
  const options = transferQueries.detail(slug ?? "");
  return useQuery({ ...options, queryFn: slug ? options.queryFn : skipToken });
}

export function useTransferWarehouses(query: QueryStockTransferWarehouseOptionDTO | undefined) {
  const options = transferQueries.warehouses(query ?? { purpose: "source" });
  return useQuery({ ...options, queryFn: query ? options.queryFn : skipToken });
}

export function useTransferItemOptions(query: QueryStockTransferItemOptionDTO | undefined) {
  const options = transferQueries.itemOptions(query ?? { source_warehouse_slug: "", entity_type: "RM", take: 25 });
  return useQuery({ ...options, queryFn: query ? options.queryFn : skipToken });
}

export function useTransferOutletWarehouses(query: QueryStockTransferOutletWarehouseOptionDTO | undefined) {
  const options = transferQueries.outletWarehouses(query ?? { outlet_slug: "" });
  return useQuery({ ...options, queryFn: query ? options.queryFn : skipToken });
}

export function useTransferOutletItemOptions(query: QueryStockTransferOutletItemOptionDTO | undefined) {
  const options = transferQueries.outletItemOptions(query ?? { source_outlet_slug: "", take: 25 });
  return useQuery({ ...options, queryFn: query ? options.queryFn : skipToken });
}

const TRANSFER_ROUTE_ID = "/(application)/warehouse/transfer/";
const TRANSFER_ROUTE_PATH = "/warehouse/transfer/";

export function useTransferTableState() {
  const search = useSearch({ from: TRANSFER_ROUTE_ID }) as Omit<QueryStockTransferDTO, "status_group"> & { status_group?: QueryStockTransferDTO["status_group"] | "all" };
  const navigate = useNavigate({ from: TRANSFER_ROUTE_PATH });
  const patch = useCallback((next: Partial<Omit<QueryStockTransferDTO, "status_group"> & { status_group: QueryStockTransferDTO["status_group"] | "all" }>) => navigate({
    search: (previous) => ({ ...previous, ...next }),
  }), [navigate]);
  const commitSearch = useCallback((value: string) => { void patch({ search: value.trim() || undefined, page: 1 }); }, [patch]);
  const { value: searchInput, setValue: setSearchInput } = useDebouncedUrlInput(search.search ?? "", commitSearch);
  const queryParams = useMemo(() => ({
    page: search.page,
    take: search.take,
    sortBy: search.sortBy,
    sortOrder: search.sortOrder,
    search: search.search,
    status_group: search.status_group === "all" ? undefined : search.status_group ?? "my_tasks",
    entity_type: search.entity_type,
    source_warehouse: search.source_warehouse,
    destination_warehouse: search.destination_warehouse,
    outlet: search.outlet,
    direction: search.direction,
  }), [search]);
  const reset = useCallback(() => {
    setSearchInput("");
    void patch({ search: undefined, status_group: undefined, entity_type: undefined, source_warehouse: undefined, destination_warehouse: undefined, outlet: undefined, direction: undefined, page: 1 });
  }, [patch, setSearchInput]);
  return {
    search: searchInput,
    setSearch: setSearchInput,
    queryParams,
    statusGroup: search.status_group ?? "my_tasks",
    setStatusGroup: (status_group: QueryStockTransferDTO["status_group"] | "all") => void patch({ status_group, page: 1 }),
    setEntityType: (entity_type: QueryStockTransferDTO["entity_type"]) => void patch({ entity_type, page: 1 }),
    setSourceWarehouse: (source_warehouse: string | undefined) => void patch({ source_warehouse, page: 1 }),
    setDestinationWarehouse: (destination_warehouse: string | undefined) => void patch({ destination_warehouse, page: 1 }),
    setOutlet: (outlet: string | undefined) => void patch({ outlet, page: 1 }),
    setDirection: (direction: QueryStockTransferDTO["direction"]) => void patch({ direction, page: 1 }),
    setPage: (page: number) => void patch({ page }),
    setPageSize: (take: number) => void patch({ take, page: 1 }),
    reset,
  };
}

type IdempotentBody = { idempotency_key: string };
type ActionVariables<T extends IdempotentBody> = Omit<T, "idempotency_key">;

function useTransferAction<T extends IdempotentBody>(
  action: (body: T) => Promise<ResponseStockTransferDTO>,
  scope: string,
  open = true,
  postsStock = false,
  inlineErrors = false,
  detailSlug = scope,
  inlineNothingReserved = false,
  successMessage = "Perubahan transfer disimpan",
) {
  const queryClient = useQueryClient();
  const setNotification = useSetAtom(notificationAtom);
  const setError = useSetAtom(errorAtom);
  const pending = useRef<{ fingerprint: string; key: string } | null>(null);
  const wasClosed = useRef(!open);
  useEffect(() => {
    if (open && wasClosed.current) pending.current = null;
    wasClosed.current = !open;
  }, [open]);
  return useMutation<ResponseStockTransferDTO, ApiClientError, ActionVariables<T>>({
    mutationFn: (variables) => {
      const fingerprint = JSON.stringify({ scope, variables });
      if (pending.current?.fingerprint !== fingerprint) {
        pending.current = { fingerprint, key: crypto.randomUUID() };
      }
      return action({ ...variables, idempotency_key: pending.current.key } as T);
    },
    onSuccess: async (data) => {
      pending.current = null;
      setNotification({ title: "Transfer Stok", message: successMessage });
      await queryClient.invalidateQueries({ queryKey: warehouseTransferKeys.all, type: "all" });
      await queryClient.invalidateQueries({ queryKey: warehouseMyTasksKeys.all, type: "all" });
      if (data.stock_domain === "ITEM") await Promise.all([
        queryClient.invalidateQueries({ queryKey: [ITEM_STOCK_QUERY_ROOT], type: "all" }),
        queryClient.invalidateQueries({ queryKey: [ITEM_STOCK_TAB_QUERY_ROOT], type: "all" }),
        queryClient.invalidateQueries({ queryKey: [OUTLET_ITEM_STOCK_QUERY_ROOT], type: "all" }),
      ]);
      if (postsStock) await Promise.all([
        queryClient.invalidateQueries({ queryKey: data.entity_type === "RM" ? ["inventory.rm.stock"] : ["inventory.fg.stock"], type: "all" }),
        queryClient.invalidateQueries({ queryKey: data.entity_type === "RM" ? ["inventory.rm.stock.summary"] : ["inventory.fg.stock.summary"], type: "all" }),
        queryClient.invalidateQueries({ queryKey: data.entity_type === "RM" ? ["inventory", "rm", "stock", "summary"] : ["inventory", "fg", "stock", "summary"], type: "all" }),
        queryClient.invalidateQueries({ queryKey: data.entity_type === "RM" ? ["inventory-rm-stock"] : ["inventory-fg-stock"], type: "all" }),
        queryClient.invalidateQueries({ queryKey: forecastRmKeys.all, type: "all" }),
        queryClient.invalidateQueries({ queryKey: forecastOthersKeys.all, type: "all" }),
        queryClient.invalidateQueries({ queryKey: forecastKeys.all, type: "all" }),
      ]);
    },
    onError: async (error) => {
      if (error.status === 403 && apiErrorCode(error) === "STOCK_TRANSFER_SCOPE_FORBIDDEN") {
        await queryClient.invalidateQueries({ queryKey: warehouseTransferKeys.detail(detailSlug), type: "all" });
      }
      if (inlineNothingReserved && error.status === 409 && apiErrorCode(error) === "STOCK_TRANSFER_NOTHING_RESERVED") return;
      if (!inlineErrors || ![400, 409, 422].includes(error.status)) setError({ message: error.message || "Gagal menyimpan transfer" });
    },
  });
}

const TRANSFER_POST_REPLAY_CODES = ["STOCK_INSUFFICIENT", "STALE_VERSION", "STOCK_TRANSFER_STATE_INVALID", "STOCK_TRANSFER_DOMAIN_INVALID"] as const;
export function useFormTransferCreate() {
  const slot = useCommandAttemptSlot<ActionVariables<RequestStockTransferDTO>, string | null, null>();
  const store = useStore(); useAtomValue(currentUserAtom);
  const client = useQueryClient();
  return useCommandOutcome<ActionVariables<RequestStockTransferDTO>, ResponseStockTransferDTO, string | null, null>({
    slot, readIdentity: () => store.get(currentUserAtom)?.id ?? null, target: null,
    postReplayCodes: TRANSFER_POST_REPLAY_CODES,
    execute: (body, key, isCurrent) => transferService.create({ ...body, idempotency_key: key }, isCurrent),
    onCommit: () => { void client.invalidateQueries({ queryKey: warehouseTransferKeys.all, refetchType: "none" }); void client.invalidateQueries({ queryKey: warehouseMyTasksKeys.all, type: "all" }); void client.invalidateQueries({ queryKey: [ITEM_STOCK_QUERY_ROOT], type: "all" }); void client.invalidateQueries({ queryKey: [ITEM_STOCK_TAB_QUERY_ROOT], type: "all" }); void client.invalidateQueries({ queryKey: [OUTLET_ITEM_STOCK_QUERY_ROOT], type: "all" }); },
    refreshQueryKeys: () => client.getQueryCache().findAll({ queryKey: warehouseTransferKeys.lists() }).map((query) => query.queryKey),
  });
}
export function useFormTransferEdit(slug: string) {
  const slot = useCommandAttemptSlot<ActionVariables<RequestStockTransferDTO>, string | null, string>();
  const store = useStore(); useAtomValue(currentUserAtom);
  const client = useQueryClient();
  return useCommandOutcome<ActionVariables<RequestStockTransferDTO>, ResponseStockTransferDTO, string | null, string>({
    slot, readIdentity: () => store.get(currentUserAtom)?.id ?? null, target: slug,
    ownsAttempt: (attempt) => attempt.target === slug,
    postReplayCodes: TRANSFER_POST_REPLAY_CODES,
    execute: (body, key, isCurrent, target) => transferService.edit(target, { ...body, idempotency_key: key }, isCurrent),
    onCommit: () => { void client.invalidateQueries({ queryKey: warehouseTransferKeys.all, refetchType: "none" }); void client.invalidateQueries({ queryKey: warehouseMyTasksKeys.all, type: "all" }); void client.invalidateQueries({ queryKey: [ITEM_STOCK_QUERY_ROOT], type: "all" }); void client.invalidateQueries({ queryKey: [ITEM_STOCK_TAB_QUERY_ROOT], type: "all" }); void client.invalidateQueries({ queryKey: [OUTLET_ITEM_STOCK_QUERY_ROOT], type: "all" }); },
    refreshQueryKeys: () => client.getQueryCache().find({ queryKey: warehouseTransferKeys.detail(slug), exact: true })
      ? [warehouseTransferKeys.detail(slug)]
      : client.getQueryCache().findAll({ queryKey: warehouseTransferKeys.lists() }).map((query) => query.queryKey),
  });
}
export function useActionTransferSubmit(slug: string, inlineErrors = false) { return useTransferAction<RequestStockTransferActionDTO>((body) => transferService.submit(slug, body), slug, true, false, inlineErrors, slug, true); }
export function useActionTransferSubmitCreated() {
  const queryClient = useQueryClient();
  const setNotification = useSetAtom(notificationAtom);
  const setError = useSetAtom(errorAtom);
  const pending = useRef<{ fingerprint: string; key: string } | null>(null);
  return useMutation<ResponseStockTransferDTO, ApiClientError, { slug: string; expected_version: number }>({
    mutationFn: ({ slug, ...variables }) => {
      const fingerprint = JSON.stringify({ slug, ...variables });
      if (pending.current?.fingerprint !== fingerprint) pending.current = { fingerprint, key: crypto.randomUUID() };
      return transferService.submit(slug, { ...variables, idempotency_key: pending.current.key });
    },
    onSuccess: async () => {
      pending.current = null;
      setNotification({ title: "Transfer Stok", message: "Transfer diajukan" });
      await queryClient.invalidateQueries({ queryKey: warehouseTransferKeys.all, type: "all" });
      await queryClient.invalidateQueries({ queryKey: warehouseMyTasksKeys.all, type: "all" });
    },
    onError: (error) => { if (![400, 409, 422].includes(error.status)) setError({ message: error.message || "Gagal mengajukan transfer" }); },
  });
}
export function useActionTransferRequestSend(slug: string, inlineErrors = false) { return useTransferAction<RequestStockTransferPrepareDTO>((body) => transferService.requestSend(slug, body), slug, true, false, inlineErrors); }
export function useActionTransferApproveSend(slug: string) { return useTransferAction<RequestStockTransferActionDTO>((body) => transferService.approveSend(slug, body), slug); }
export function useActionTransferRejectSend(slug: string, open = true) { return useTransferAction<RequestStockTransferActionDTO>((body) => transferService.rejectSend(slug, body), slug, open, false, true); }
export function useActionTransferCancel(slug: string, open = true) { return useTransferAction<RequestStockTransferActionDTO>((body) => transferService.cancel(slug, body), slug, open, false, true); }
export function useActionTransferPrepare(slug: string) { return useTransferAction<RequestStockTransferPrepareDTO>((body) => transferService.prepare(slug, body), slug, true, false, true); }
export function useActionTransferSend(slug: string, open = true) { return useTransferAction<RequestStockTransferActionDTO>((body) => transferService.send(slug, body), slug, open, true); }
export function useActionTransferReceive(slug: string) { return useTransferAction<RequestStockTransferReceiptDTO>((body) => transferService.receive(slug, body), slug, true, true, true); }
export function useActionTransferApproveReceipt(slug: string, receipt: string) { return useTransferAction<RequestStockTransferActionDTO>((body) => transferService.approveReceipt(slug, receipt, body), `${slug}:${receipt}`, true, true, false, slug); }
export function useActionTransferRejectReceipt(slug: string, receipt: string, open = true) { return useTransferAction<RequestStockTransferActionDTO>((body) => transferService.rejectReceipt(slug, receipt, body), `${slug}:${receipt}`, open, false, true, slug); }
export function useActionTransferResolveDifference(slug: string, open = true) { return useTransferAction<RequestStockTransferResolutionDTO>((body) => transferService.resolveDifference(slug, body), slug, open, false, true); }
export function useActionTransferConfirmReturn(slug: string, id: string, open = true) { return useTransferAction<RequestStockTransferActionDTO>((body) => transferService.confirmReturn(slug, id, body), `${slug}:${id}`, open, true, false, slug); }
export function useActionTransferApproveLoss(slug: string, id: string, open = true) { return useTransferAction<RequestStockTransferActionDTO>((body) => transferService.approveLoss(slug, id, body), `${slug}:${id}`, open, true, false, slug); }
export function useActionTransferRejectLoss(slug: string, id: string, open = true) { return useTransferAction<RequestStockTransferActionDTO>((body) => transferService.rejectLoss(slug, id, body), `${slug}:${id}`, open, false, true, slug); }
export function useActionTransferCancelResolution(slug: string, id: string, open = true) { return useTransferAction<RequestStockTransferActionDTO>((body) => transferService.cancelResolution(slug, id, body), `${slug}:${id}`, open, false, false, slug); }

// S7f (BR77): the outlet receives a Kiriman in one step. An S11 write: it uses the outcome layer (FS12), so a lost answer keeps
// the key and the payload until the user resolves it. The page owns the slot, so a closed dialog does not drop the attempt.
// The ITEM branch refreshes item stock and outlet stock. The codes below are raised by `outletReceipt` only after its replay check.
export type OutletReceiptAttempt = Omit<RequestStockTransferOutletReceiptDTO, "idempotency_key">;
const OUTLET_RECEIPT_POST_REPLAY_CODES = ["STALE_VERSION", "STOCK_TRANSFER_STATE_INVALID", "STOCK_TRANSFER_INVALID", "STOCK_TRANSFER_QUANTITY_INVALID", "STOCK_LOCATION_INVALID"] as const;
export function useActionTransferOutletReceipt(slug: string, suppliedSlot?: CommandAttemptSlot<OutletReceiptAttempt, string | null, string>, onRefreshResult?: (fresh: boolean) => void) {
  const localSlot = useCommandAttemptSlot<OutletReceiptAttempt, string | null, string>();
  const store = useStore();
  useAtomValue(currentUserAtom);
  const client = useQueryClient();
  return useCommandOutcome<OutletReceiptAttempt, ResponseStockTransferDTO, string | null, string>({
    slot: suppliedSlot ?? localSlot,
    onRefreshResult,
    readIdentity: () => store.get(currentUserAtom)?.id ?? null,
    target: slug,
    ownsAttempt: (attempt) => attempt.target === slug,
    postReplayCodes: OUTLET_RECEIPT_POST_REPLAY_CODES,
    execute: (body, key, isCurrent, target) => transferService.outletReceipt(target, { ...body, idempotency_key: key }, isCurrent),
    onCommit: () => { void client.invalidateQueries({ queryKey: warehouseTransferKeys.all, refetchType: "none" }); void client.invalidateQueries({ queryKey: warehouseMyTasksKeys.all, type: "all" }); void client.invalidateQueries({ queryKey: [ITEM_STOCK_QUERY_ROOT], type: "all" }); void client.invalidateQueries({ queryKey: [ITEM_STOCK_TAB_QUERY_ROOT], type: "all" }); void client.invalidateQueries({ queryKey: [OUTLET_ITEM_STOCK_QUERY_ROOT], type: "all" }); },
    refreshQueryKeys: () => client.getQueryCache().find({ queryKey: warehouseTransferKeys.detail(slug), exact: true })
      ? [warehouseTransferKeys.detail(slug)]
      : client.getQueryCache().findAll({ queryKey: warehouseTransferKeys.lists() }).map((query) => query.queryKey),
  });
}

export type ReductionAttempt = Omit<RequestStockTransferReservationReductionDTO, "idempotency_key">;
export function useActionReduceTransferReservation(slug: string, suppliedSlot?: CommandAttemptSlot<ReductionAttempt, string | null, string>, onRefreshResult?: (fresh: boolean) => void) {
  const localSlot = useCommandAttemptSlot<ReductionAttempt, string | null, string>();
  const store = useStore();
  useAtomValue(currentUserAtom);
  const client = useQueryClient();
  return useCommandOutcome<ReductionAttempt, ResponseStockTransferDTO, string | null, string>({
    slot: suppliedSlot ?? localSlot,
    onRefreshResult,
    readIdentity: () => store.get(currentUserAtom)?.id ?? null,
    target: slug,
    ownsAttempt: (attempt) => attempt.target === slug,
    postReplayCodes: ["STALE_VERSION", "STOCK_TRANSFER_STATE_INVALID", "STOCK_TRANSFER_RESERVATION_BELOW_PREPARED"],
    execute: (body, key, isCurrent, target) => transferService.reduceReservation(target, { ...body, idempotency_key: key }, isCurrent),
    onCommit: () => { void client.invalidateQueries({ queryKey: warehouseTransferKeys.all, refetchType: "none" }); void client.invalidateQueries({ queryKey: warehouseMyTasksKeys.all, type: "all" }); void client.invalidateQueries({ queryKey: [ITEM_STOCK_QUERY_ROOT], type: "all" }); void client.invalidateQueries({ queryKey: [ITEM_STOCK_TAB_QUERY_ROOT], type: "all" }); void client.invalidateQueries({ queryKey: [OUTLET_ITEM_STOCK_QUERY_ROOT], type: "all" }); },
    refreshQueryKeys: () => client.getQueryCache().find({ queryKey: warehouseTransferKeys.detail(slug), exact: true })
      ? [warehouseTransferKeys.detail(slug)]
      : client.getQueryCache().findAll({ queryKey: warehouseTransferKeys.lists() }).map((query) => query.queryKey),
  });
}

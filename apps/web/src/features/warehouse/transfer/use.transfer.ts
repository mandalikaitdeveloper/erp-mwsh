import { skipToken, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRef } from "react";
import { useSetAtom } from "jotai";
import type {
  QueryStockTransferDTO,
  QueryStockTransferItemOptionDTO,
  RequestStockTransferActionDTO,
  RequestStockTransferDTO,
  RequestStockTransferPrepareDTO,
  RequestStockTransferReceiptDTO,
  RequestStockTransferResolutionDTO,
} from "@erp/shared/warehouse/transfer/transfer.schema";
import type { ApiClientError } from "@/lib/api";
import type { ResponseStockTransferDTO } from "@erp/shared/warehouse/transfer/transfer.schema";
import { errorAtom, notificationAtom } from "@/shared/store";
import * as transferService from "./transfer.service";
import { transferQueries, warehouseTransferKeys } from "./transfer.queries";

export function useTransferList(query: Partial<QueryStockTransferDTO>) {
  return useQuery(transferQueries.list(query));
}

export function useTransferDetail(slug: string | undefined) {
  const options = transferQueries.detail(slug ?? "");
  return useQuery({ ...options, queryFn: slug ? options.queryFn : skipToken });
}

export function useTransferWarehouses() {
  return useQuery(transferQueries.warehouses());
}

export function useTransferItemOptions(query: QueryStockTransferItemOptionDTO | undefined) {
  const options = transferQueries.itemOptions(query ?? { source_warehouse: "", entity_type: "RM" });
  return useQuery({ ...options, queryFn: query ? options.queryFn : skipToken });
}

type IdempotentBody = { idempotency_key: string };
type ActionVariables<T extends IdempotentBody> = Omit<T, "idempotency_key">;

function useTransferAction<T extends IdempotentBody>(
  action: (body: T) => Promise<ResponseStockTransferDTO>,
) {
  const queryClient = useQueryClient();
  const setNotification = useSetAtom(notificationAtom);
  const setError = useSetAtom(errorAtom);
  const pending = useRef<{ fingerprint: string; key: string } | null>(null);
  return useMutation<ResponseStockTransferDTO, ApiClientError, ActionVariables<T>>({
    mutationFn: (variables) => {
      const fingerprint = JSON.stringify(variables);
      if (pending.current?.fingerprint !== fingerprint) {
        pending.current = { fingerprint, key: crypto.randomUUID() };
      }
      return action({ ...variables, idempotency_key: pending.current.key } as T);
    },
    onSuccess: async () => {
      pending.current = null;
      setNotification({ title: "Transfer Stok", message: "Perubahan transfer disimpan" });
      await queryClient.invalidateQueries({ queryKey: warehouseTransferKeys.all, type: "all" });
    },
    onError: (error) => setError({ message: error.message || "Gagal menyimpan transfer" }),
  });
}

export function useTransferCreate() { return useTransferAction<RequestStockTransferDTO>(transferService.create); }
export function useTransferEdit(slug: string) { return useTransferAction<RequestStockTransferDTO>((body) => transferService.edit(slug, body)); }
export function useTransferSubmit(slug: string) { return useTransferAction<RequestStockTransferActionDTO>((body) => transferService.submit(slug, body)); }
export function useTransferRequestSend(slug: string) { return useTransferAction<RequestStockTransferPrepareDTO>((body) => transferService.requestSend(slug, body)); }
export function useTransferApproveSend(slug: string) { return useTransferAction<RequestStockTransferActionDTO>((body) => transferService.approveSend(slug, body)); }
export function useTransferRejectSend(slug: string) { return useTransferAction<RequestStockTransferActionDTO>((body) => transferService.rejectSend(slug, body)); }
export function useTransferCancel(slug: string) { return useTransferAction<RequestStockTransferActionDTO>((body) => transferService.cancel(slug, body)); }
export function useTransferPrepare(slug: string) { return useTransferAction<RequestStockTransferPrepareDTO>((body) => transferService.prepare(slug, body)); }
export function useTransferSend(slug: string) { return useTransferAction<RequestStockTransferActionDTO>((body) => transferService.send(slug, body)); }
export function useTransferReceive(slug: string) { return useTransferAction<RequestStockTransferReceiptDTO>((body) => transferService.receive(slug, body)); }
export function useTransferApproveReceipt(slug: string, receipt: string) { return useTransferAction<RequestStockTransferActionDTO>((body) => transferService.approveReceipt(slug, receipt, body)); }
export function useTransferRejectReceipt(slug: string, receipt: string) { return useTransferAction<RequestStockTransferActionDTO>((body) => transferService.rejectReceipt(slug, receipt, body)); }
export function useTransferResolveDifference(slug: string) { return useTransferAction<RequestStockTransferResolutionDTO>((body) => transferService.resolveDifference(slug, body)); }
export function useTransferConfirmReturn(slug: string, id: string) { return useTransferAction<RequestStockTransferActionDTO>((body) => transferService.confirmReturn(slug, id, body)); }
export function useTransferApproveLoss(slug: string, id: string) { return useTransferAction<RequestStockTransferActionDTO>((body) => transferService.approveLoss(slug, id, body)); }
export function useTransferRejectLoss(slug: string, id: string) { return useTransferAction<RequestStockTransferActionDTO>((body) => transferService.rejectLoss(slug, id, body)); }
export function useTransferCancelResolution(slug: string, id: string) { return useTransferAction<RequestStockTransferActionDTO>((body) => transferService.cancelResolution(slug, id, body)); }

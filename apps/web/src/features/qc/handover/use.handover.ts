import { skipToken, useQuery } from "@tanstack/react-query";
import type { QueryQCHandoverDTO, ResponseQCHandoverDTO } from "@erp/shared/qc/handover/handover.schema";
import { invalidateAllRMStockCaches } from "@/features/inventory/rm/stock/use.stock";
import { qcIncomingKeys } from "../incoming/incoming.queries";
import { useQCMutation } from "../incoming/qc-mutation";
import * as handoverService from "./handover.service";
import { handoverQueries, qcHandoverKeys } from "./handover.queries";

// The hook owns idempotency_key (see useQCMutation); callers send the rest of the body.
type Vars<T> = Omit<T, "idempotency_key">;
type DecideVars = Vars<Parameters<typeof handoverService.approveQc>[1]>;

// Approval does not change a balance: refresh the queue and the detail only (contract §13).
const own = (slug: string) => [qcHandoverKeys.lists(), qcHandoverKeys.detail(slug)];
// Allocation and transfer also change the lot balances on the Incoming detail.
const withLots = (slug: string) => [...own(slug), qcIncomingKeys.all];

export function useHandoverList(query: Partial<QueryQCHandoverDTO>) {
  return useQuery(handoverQueries.list(query));
}

// skipToken (not enabled) also blocks a manual refetch without a slug.
export function useHandoverDetail(slug: string | undefined) {
  return useQuery({
    ...handoverQueries.detail(slug ?? ""),
    queryFn: slug ? handoverQueries.detail(slug).queryFn : skipToken,
  });
}

export function useHandoverPrintData(slug: string | undefined) {
  return useQuery({
    ...handoverQueries.printData(slug ?? ""),
    queryFn: slug ? handoverQueries.printData(slug).queryFn : skipToken,
  });
}

export function useHandoverCreate() {
  return useQCMutation<ResponseQCHandoverDTO, Vars<Parameters<typeof handoverService.create>[0]>>({
    mutationFn: (body, idempotency_key) => handoverService.create({ ...body, idempotency_key }),
    invalidates: () => [qcHandoverKeys.lists(), qcIncomingKeys.all],
    // The lot versions come from the Incoming detail.
    reloads: () => [qcIncomingKeys.all],
  });
}

export function useHandoverEdit(slug: string) {
  return useQCMutation<ResponseQCHandoverDTO, Vars<Parameters<typeof handoverService.edit>[1]>>({
    mutationFn: (body, idempotency_key) => handoverService.edit(slug, { ...body, idempotency_key }),
    invalidates: () => withLots(slug),
    reloads: () => own(slug),
  });
}

export function useHandoverSubmit(slug: string) {
  return useQCMutation<ResponseQCHandoverDTO, Vars<Parameters<typeof handoverService.submit>[1]>>({
    mutationFn: (body, idempotency_key) => handoverService.submit(slug, { ...body, idempotency_key }),
    invalidates: () => own(slug),
    reloads: () => own(slug),
  });
}

export function useHandoverApproveQC(slug: string) {
  return useQCMutation<ResponseQCHandoverDTO, DecideVars>({
    mutationFn: (body, idempotency_key) => handoverService.approveQc(slug, { ...body, idempotency_key }),
    invalidates: () => own(slug),
    reloads: () => own(slug),
  });
}

export function useHandoverApproveRM(slug: string) {
  return useQCMutation<ResponseQCHandoverDTO, DecideVars>({
    mutationFn: (body, idempotency_key) => handoverService.approveRm(slug, { ...body, idempotency_key }),
    invalidates: () => own(slug),
    reloads: () => own(slug),
  });
}

// Rejects the active stage; the API requires the approval key of that stage.
export function useHandoverReject(slug: string) {
  return useQCMutation<ResponseQCHandoverDTO, Vars<Parameters<typeof handoverService.reject>[1]>>({
    mutationFn: (body, idempotency_key) => handoverService.reject(slug, { ...body, idempotency_key }),
    invalidates: () => own(slug),
    reloads: () => own(slug),
  });
}

export function useHandoverReceive(slug: string) {
  return useQCMutation<ResponseQCHandoverDTO, Vars<Parameters<typeof handoverService.receive>[1]>>({
    mutationFn: (body, idempotency_key) => handoverService.receive(slug, { ...body, idempotency_key }),
    invalidates: () => withLots(slug),
    alsoInvalidate: invalidateAllRMStockCaches,
    reloads: () => own(slug),
  });
}

export function useHandoverCancel(slug: string) {
  return useQCMutation<ResponseQCHandoverDTO, Vars<Parameters<typeof handoverService.cancel>[1]>>({
    mutationFn: (body, idempotency_key) => handoverService.cancel(slug, { ...body, idempotency_key }),
    invalidates: () => withLots(slug),
    reloads: () => own(slug),
  });
}

export function useHandoverReverse(slug: string) {
  return useQCMutation<ResponseQCHandoverDTO, Vars<Parameters<typeof handoverService.reverse>[1]>>({
    mutationFn: (body, idempotency_key) => handoverService.reverse(slug, { ...body, idempotency_key }),
    invalidates: () => withLots(slug),
    alsoInvalidate: invalidateAllRMStockCaches,
    reloads: () => own(slug),
  });
}

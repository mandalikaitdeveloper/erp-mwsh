import { skipToken, useQuery } from "@tanstack/react-query";
import type { QueryQCIncomingDTO, ResponseQCIncomingDTO } from "@erp/shared/qc/incoming/incoming.schema";
import { purchasePoKeys } from "@/features/purchase/po/po.queries";
import { candidatesKeys } from "@/features/purchase/po/candidates/candidates.queries";
import { discrepancyKeys } from "@/features/purchase/discrepancy/discrepancy.queries";
import { forecastRmKeys } from "@/features/forecast/rm/rm.queries";
import { invalidateAllRMStockCaches } from "@/features/inventory/rm/stock/use.stock";
import * as incomingService from "./incoming.service";
import { incomingQueries, qcIncomingKeys } from "./incoming.queries";
import { useQCMutation } from "./qc-mutation";

// The hook owns idempotency_key (see useQCMutation); callers send the rest of the body.
type Vars<T> = Omit<T, "idempotency_key">;

// Allocation, receipt, and count change the PO: detail, list, open lines, discrepancy, and RM planning (contract §13).
const PURCHASE_KEYS = [purchasePoKeys.all, discrepancyKeys.all, candidatesKeys.all, forecastRmKeys.all];
const own = (slug: string) => [qcIncomingKeys.lists(), qcIncomingKeys.detail(slug)];

export function useIncomingList(query: Partial<QueryQCIncomingDTO>) {
  return useQuery(incomingQueries.list(query));
}

// skipToken (not enabled) also blocks a manual refetch without a slug.
export function useIncomingDetail(slug: string | undefined) {
  return useQuery({
    ...incomingQueries.detail(slug ?? ""),
    queryFn: slug ? incomingQueries.detail(slug).queryFn : skipToken,
  });
}

export function useIncomingCreate() {
  return useQCMutation<ResponseQCIncomingDTO, Vars<Parameters<typeof incomingService.create>[0]>>({
    mutationFn: (body, idempotency_key) => incomingService.create({ ...body, idempotency_key }),
    invalidates: () => [qcIncomingKeys.lists(), ...PURCHASE_KEYS],
    reloads: (body) => [purchasePoKeys.detail(body.po_slug)],
  });
}

export function useIncomingEdit(slug: string) {
  return useQCMutation<ResponseQCIncomingDTO, Vars<Parameters<typeof incomingService.edit>[1]>>({
    mutationFn: (body, idempotency_key) => incomingService.edit(slug, { ...body, idempotency_key }),
    invalidates: () => [...own(slug), ...PURCHASE_KEYS],
    reloads: () => own(slug),
  });
}

export function useIncomingReceive(slug: string) {
  return useQCMutation<ResponseQCIncomingDTO, Vars<Parameters<typeof incomingService.receive>[1]>>({
    mutationFn: (body, idempotency_key) => incomingService.receive(slug, { ...body, idempotency_key }),
    invalidates: () => [...own(slug), ...PURCHASE_KEYS],
    alsoInvalidate: invalidateAllRMStockCaches,
    reloads: () => own(slug),
  });
}

export function useIncomingCount(slug: string) {
  return useQCMutation<ResponseQCIncomingDTO, Vars<Parameters<typeof incomingService.count>[1]>>({
    mutationFn: (body, idempotency_key) => incomingService.count(slug, { ...body, idempotency_key }),
    invalidates: () => [...own(slug), ...PURCHASE_KEYS],
    alsoInvalidate: invalidateAllRMStockCaches,
    reloads: () => own(slug),
  });
}

// HOLD to GOOD/REJECT changes stock conditions only; the PO coverage stays the same.
export function useIncomingDecide(slug: string) {
  return useQCMutation<ResponseQCIncomingDTO, Vars<Parameters<typeof incomingService.decide>[1]>>({
    mutationFn: (body, idempotency_key) => incomingService.decide(slug, { ...body, idempotency_key }),
    invalidates: () => own(slug),
    alsoInvalidate: invalidateAllRMStockCaches,
    reloads: () => own(slug),
  });
}

export function useIncomingCorrect(slug: string) {
  return useQCMutation<ResponseQCIncomingDTO, Vars<Parameters<typeof incomingService.correct>[1]>>({
    mutationFn: (body, idempotency_key) => incomingService.correct(slug, { ...body, idempotency_key }),
    invalidates: () => [...own(slug), ...PURCHASE_KEYS],
    alsoInvalidate: invalidateAllRMStockCaches,
    reloads: () => own(slug),
  });
}

export function useIncomingCancel(slug: string) {
  return useQCMutation<ResponseQCIncomingDTO, Vars<Parameters<typeof incomingService.cancel>[1]>>({
    mutationFn: (body, idempotency_key) => incomingService.cancel(slug, { ...body, idempotency_key }),
    invalidates: () => [...own(slug), ...PURCHASE_KEYS],
    reloads: () => own(slug),
  });
}

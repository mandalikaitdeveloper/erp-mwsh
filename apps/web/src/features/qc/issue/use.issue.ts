import { skipToken, useQuery } from "@tanstack/react-query";
import type { QueryQCIssueDTO, RequestQCIssueReleaseDTO, RequestQCIssueReleaseReverseDTO, ResponseQCIssueDTO } from "@erp/shared/qc/issue/issue.schema";
import { invalidateItemStockCaches } from "@/features/warehouse/stock/stock/stock.queries";
import { purchasePoKeys } from "@/features/purchase/po/po.queries";
import { qcIncomingKeys } from "../incoming/incoming.queries";
import { qcPenyerahanKeys } from "../penyerahan/penyerahan.queries";
import { useQCMutation } from "../incoming/qc-mutation";
import * as issueService from "./issue.service";
import { issueQueries, qcIssueKeys } from "./issue.queries";

// The hook owns idempotency_key (see useQCMutation); callers send the rest of the body.
type Vars<T> = Omit<T, "idempotency_key">;
type ReverseVars = Vars<Parameters<typeof issueService.reverse>[1]>;

// Issue movements change the lot balances on the Incoming detail (permanent issue, outstanding loan).
const own = (slug: string) => [qcIssueKeys.lists(), qcIssueKeys.detail(slug), qcIncomingKeys.all];
const reloadOwn = (slug: string) => [qcIssueKeys.lists(), qcIssueKeys.detail(slug)];
// A stock movement out of or back into a QC lot also changes the PO "Dalam QC" quantity (in_qc_qty).
const moved = (slug: string) => [...own(slug), purchasePoKeys.all];

export function useIssueList(query: Partial<QueryQCIssueDTO>) {
  return useQuery(issueQueries.list(query));
}

// skipToken (not enabled) also blocks a manual refetch without a slug.
export function useIssueDetail(slug: string | undefined) {
  return useQuery({
    ...issueQueries.detail(slug ?? ""),
    queryFn: slug ? issueQueries.detail(slug).queryFn : skipToken,
  });
}

export function useIssueCreate() {
  return useQCMutation<ResponseQCIssueDTO, Vars<Parameters<typeof issueService.create>[0]>>({
    mutationFn: (body, idempotency_key) => issueService.create({ ...body, idempotency_key }),
    invalidates: () => [qcIssueKeys.lists(), qcIncomingKeys.all, purchasePoKeys.all],
    alsoInvalidate: invalidateItemStockCaches,
    // The lot versions come from the Incoming detail.
    reloads: () => [qcIncomingKeys.all],
  });
}

export function useIssueReturn(slug: string) {
  return useQCMutation<ResponseQCIssueDTO, Vars<Parameters<typeof issueService.recordReturn>[1]>>({
    mutationFn: (body, idempotency_key) => issueService.recordReturn(slug, { ...body, idempotency_key }),
    invalidates: () => moved(slug),
    alsoInvalidate: invalidateItemStockCaches,
    reloads: () => reloadOwn(slug),
  });
}

// A settlement turns the outstanding loan into consumption without a stock movement.
export function useIssueSettle(slug: string) {
  return useQCMutation<ResponseQCIssueDTO, Vars<Parameters<typeof issueService.settle>[1]>>({
    mutationFn: (body, idempotency_key) => issueService.settle(slug, { ...body, idempotency_key }),
    invalidates: () => own(slug),
    reloads: () => reloadOwn(slug),
  });
}

export function useIssueReverse(slug: string) {
  return useQCMutation<ResponseQCIssueDTO, ReverseVars>({
    mutationFn: (body, idempotency_key) => issueService.reverse(slug, { ...body, idempotency_key }),
    invalidates: () => moved(slug),
    alsoInvalidate: invalidateItemStockCaches,
    reloads: () => reloadOwn(slug),
  });
}

export function useIssueReverseReturn(slug: string) {
  return useQCMutation<ResponseQCIssueDTO, ReverseVars & { event_slug: string }>({
    mutationFn: ({ event_slug, ...body }, idempotency_key) => issueService.reverseReturn(slug, event_slug, { ...body, idempotency_key }),
    invalidates: () => moved(slug),
    alsoInvalidate: invalidateItemStockCaches,
    reloads: () => reloadOwn(slug),
  });
}

// A release moves REJECT to GOOD at the QC Warehouse. The lot remaining GOOD changes, so the Incoming detail and the
// Penyerahan DRAFT sync reload too (BR40, BR48). The hook owns the idempotency_key (useQCMutation).
const released = (slug: string) => [...own(slug), qcPenyerahanKeys.all];

export function useActionReleaseIssue(slug: string) {
  return useQCMutation<ResponseQCIssueDTO, Vars<RequestQCIssueReleaseDTO>>({
    mutationFn: (body, idempotency_key) => issueService.releaseIssue(slug, { ...body, idempotency_key }),
    invalidates: () => released(slug),
    reloads: () => reloadOwn(slug),
  });
}

export function useActionReverseIssueRelease(slug: string) {
  return useQCMutation<ResponseQCIssueDTO, Vars<RequestQCIssueReleaseReverseDTO> & { event_slug: string }>({
    mutationFn: ({ event_slug, ...body }, idempotency_key) => issueService.reverseIssueRelease(slug, event_slug, { ...body, idempotency_key }),
    invalidates: () => released(slug),
    reloads: () => reloadOwn(slug),
  });
}

// A settlement reversal reopens the loan without a stock movement.
export function useIssueReverseSettlement(slug: string) {
  return useQCMutation<ResponseQCIssueDTO, ReverseVars & { event_slug: string }>({
    mutationFn: ({ event_slug, ...body }, idempotency_key) => issueService.reverseSettlement(slug, event_slug, { ...body, idempotency_key }),
    invalidates: () => own(slug),
    reloads: () => reloadOwn(slug),
  });
}

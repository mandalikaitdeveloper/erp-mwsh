import { skipToken, useQuery, useQueryClient } from "@tanstack/react-query";
import type { QueryQCIssueDTO, ResponseQCIssueDTO } from "@erp/shared/qc/issue/issue.schema";
import { invalidateAllRMStockCaches } from "@/features/inventory/rm/stock/use.stock";
import { purchasePoKeys } from "@/features/purchase/po/po.queries";
import { qcIncomingKeys } from "../incoming/incoming.queries";
import { useQCMutation } from "../incoming/qc-mutation";
import { useQCCommand } from "../use.qc-command";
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

// Refusals that the server gives only after its replay check. Each one follows from a version, a status, or the payload, so the
// first send did not commit either. STOCK_INSUFFICIENT and a stock opname can pass later, so they are not here.
const POST_REPLAY_CODES = ["STALE_VERSION", "QC_STATE_INVALID", "QC_QUANTITY_MISMATCH"] as const;

/** "Catat Pengeluaran" (FS10, FS12). The page owns the attempt, so it outlives the dialog (L472). */
export function useIssueCreate() {
  const client = useQueryClient();
  const create = useQCCommand<Vars<Parameters<typeof issueService.create>[0]>, ResponseQCIssueDTO>({
    target: "create",
    send: (body, idempotency_key, isCurrent) => issueService.create({ ...body, idempotency_key }, isCurrent),
    postReplayCodes: POST_REPLAY_CODES,
    savedTitle: ({ issue_number }) => `Goods Issue ${issue_number} tersimpan`,
    onCommit: () => {
      for (const queryKey of [qcIssueKeys.lists(), qcIncomingKeys.all, purchasePoKeys.all]) void client.invalidateQueries({ queryKey });
      void invalidateAllRMStockCaches(client);
    },
  });
  // The list tells whether the document exists, and the lot versions come from the Incoming detail.
  const check = () => Promise.all([qcIssueKeys.lists(), qcIncomingKeys.all].map((queryKey) => client.invalidateQueries({ queryKey })));
  return { ...create, check };
}
export type IssueCreate = ReturnType<typeof useIssueCreate>;

/** "Catat Pengembalian" (FS10, FS12). The detail page owns the attempt. */
export function useIssueReturn(slug: string) {
  return useQCCommand<Vars<Parameters<typeof issueService.recordReturn>[1]>, ResponseQCIssueDTO>({
    target: slug,
    send: (body, idempotency_key, isCurrent, target) => issueService.recordReturn(target, { ...body, idempotency_key }, isCurrent),
    postReplayCodes: POST_REPLAY_CODES,
    refreshQueryKeys: [qcIssueKeys.detail(slug)],
    savedTitle: ({ issue_number }) => `Pengembalian ${issue_number} tersimpan`,
    onCommit: (client) => {
      for (const queryKey of [qcIssueKeys.lists(), qcIncomingKeys.all, purchasePoKeys.all]) void client.invalidateQueries({ queryKey });
      void invalidateAllRMStockCaches(client);
    },
  });
}
export type IssueReturn = ReturnType<typeof useIssueReturn>;

// A settlement turns the outstanding loan into consumption without a stock movement.
export function useIssueSettle(slug: string) {
  return useQCMutation<ResponseQCIssueDTO, Vars<Parameters<typeof issueService.settle>[1]>>({
    mutationFn: (body, idempotency_key) => issueService.settle(slug, { ...body, idempotency_key }),
    invalidates: () => own(slug),
    reloads: () => reloadOwn(slug),
  });
}

// The refusals that the reversal raises after its second replay lookup (special-test N9): already reversed, a stale version,
// a downstream document, and the lot of a special test sample that is decided. The refusals before it stay uncertain.
const REVERSE_POST_REPLAY_CODES = ["QC_STATE_INVALID", "STALE_VERSION", "QC_DOWNSTREAM_EXISTS", "QC_SPECIAL_SAMPLE_LOT_DECIDED"] as const;

/** "Balik" (FS10, FS12, special-test N9). The detail page owns the attempt, so it outlives the reason dialog (L472). */
export function useIssueReverseCommand(slug: string) {
  return useQCCommand<ReverseVars, ResponseQCIssueDTO>({
    target: slug,
    send: (body, idempotency_key, isCurrent, target) => issueService.reverse(target, { ...body, idempotency_key }, isCurrent),
    postReplayCodes: REVERSE_POST_REPLAY_CODES,
    refreshQueryKeys: [qcIssueKeys.detail(slug)],
    savedTitle: ({ issue_number }) => `Goods Issue ${issue_number} dibalik`,
    onCommit: (client) => {
      for (const queryKey of [qcIssueKeys.lists(), qcIncomingKeys.all, purchasePoKeys.all]) void client.invalidateQueries({ queryKey });
      void invalidateAllRMStockCaches(client);
    },
  });
}
export type IssueReverseCommand = ReturnType<typeof useIssueReverseCommand>;

// The old "Balik", until issue-detail.tsx moves to useIssueReverseCommand (special-test N9).
export function useIssueReverse(slug: string) {
  return useQCMutation<ResponseQCIssueDTO, ReverseVars>({
    mutationFn: (body, idempotency_key) => issueService.reverse(slug, { ...body, idempotency_key }),
    invalidates: () => moved(slug),
    alsoInvalidate: invalidateAllRMStockCaches,
    reloads: () => reloadOwn(slug),
  });
}

export function useIssueReverseReturn(slug: string) {
  return useQCMutation<ResponseQCIssueDTO, ReverseVars & { event_slug: string }>({
    mutationFn: ({ event_slug, ...body }, idempotency_key) => issueService.reverseReturn(slug, event_slug, { ...body, idempotency_key }),
    invalidates: () => moved(slug),
    alsoInvalidate: invalidateAllRMStockCaches,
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

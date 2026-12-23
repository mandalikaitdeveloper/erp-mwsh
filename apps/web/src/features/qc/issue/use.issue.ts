import { skipToken, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import type { QueryQCIssueDTO, ResponseQCIssueDTO } from "@erp/shared/qc/issue/issue.schema";
import { invalidateItemStockCaches } from "@/features/warehouse/stock/stock/stock.queries";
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
// A stock movement out of or back into a QC lot also changes the PO "Dalam QC" quantity (in_qc_qty). It changes the undecided
// rest of the lot too, so every Goods Issue detail reads again: a special test sample shows whether its lot is decided (BR23).
const MOVED = [qcIssueKeys.all, qcIncomingKeys.all, purchasePoKeys.all];
// The same for a save that the page owns. Its own detail reads through refreshQueryKeys, which tells a failed read (FS12), so
// the details only go stale here: each one reads again when it shows next.
function invalidateMovement(client: QueryClient) {
  for (const queryKey of [qcIssueKeys.lists(), qcIncomingKeys.all, purchasePoKeys.all]) void client.invalidateQueries({ queryKey });
  void client.invalidateQueries({ queryKey: qcIssueKeys.details(), refetchType: "none" });
  void invalidateItemStockCaches(client);
}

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
    onCommit: invalidateMovement,
  });
  // The list tells whether the document exists, and the lot versions come from the Incoming detail.
  const check = () => Promise.all([qcIssueKeys.lists(), qcIncomingKeys.all].map((queryKey) => client.invalidateQueries({ queryKey })));
  return { ...create, check };
}
export type IssueCreate = ReturnType<typeof useIssueCreate>;

// The return of a loan also stops on an active sort result of its lot (full-inspection AB8, api.md → Lost answers).
const RETURN_POST_REPLAY_CODES = [...POST_REPLAY_CODES, "QC_LOT_SORTED"] as const;

/** "Catat Pengembalian" (FS10, FS12). The detail page owns the attempt. */
export function useIssueReturn(slug: string) {
  return useQCCommand<Vars<Parameters<typeof issueService.recordReturn>[1]>, ResponseQCIssueDTO>({
    target: slug,
    send: (body, idempotency_key, isCurrent, target) => issueService.recordReturn(target, { ...body, idempotency_key }, isCurrent),
    postReplayCodes: RETURN_POST_REPLAY_CODES,
    refreshQueryKeys: [qcIssueKeys.detail(slug)],
    savedTitle: ({ issue_number }) => `Pengembalian ${issue_number} tersimpan`,
    onCommit: invalidateMovement,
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
// a downstream document, the lot of a special test sample that is decided, and a lot with an active sort result (full-inspection
// AC23). The refusals before it stay uncertain.
const REVERSE_POST_REPLAY_CODES = ["QC_STATE_INVALID", "STALE_VERSION", "QC_DOWNSTREAM_EXISTS", "QC_SPECIAL_SAMPLE_LOT_DECIDED", "QC_LOT_SORTED"] as const;

/** "Balik" (FS10, FS12, special-test N9). The detail page owns the attempt, so it outlives the reason dialog (L472). */
export function useIssueReverseCommand(slug: string) {
  return useQCCommand<ReverseVars, ResponseQCIssueDTO>({
    target: slug,
    send: (body, idempotency_key, isCurrent, target) => issueService.reverse(target, { ...body, idempotency_key }, isCurrent),
    postReplayCodes: REVERSE_POST_REPLAY_CODES,
    refreshQueryKeys: [qcIssueKeys.detail(slug)],
    savedTitle: ({ issue_number }) => `Goods Issue ${issue_number} dibalik`,
    onCommit: invalidateMovement,
  });
}
export type IssueReverseCommand = ReturnType<typeof useIssueReverseCommand>;

export function useIssueReverseReturn(slug: string) {
  return useQCMutation<ResponseQCIssueDTO, ReverseVars & { event_slug: string }>({
    mutationFn: ({ event_slug, ...body }, idempotency_key) => issueService.reverseReturn(slug, event_slug, { ...body, idempotency_key }),
    invalidates: () => MOVED,
    alsoInvalidate: invalidateItemStockCaches,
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

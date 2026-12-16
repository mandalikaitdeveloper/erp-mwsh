import { skipToken, useQueries, useQueryClient } from "@tanstack/react-query";
import { useStore } from "jotai";
import { authScopeFromStore, useAuthScope } from "@/features/auth/auth-scope";
import { invalidateAllRMStockCaches } from "@/features/inventory/rm/stock/use.stock";
import { qcIssueKeys } from "../issue/issue.queries";
import type { DecisionCommand } from "./incoming-decision-forms";
import * as incomingDecisionService from "./incoming-decision.service";
import { incomingQueries } from "./incoming.queries";
import { useLotCommandRecovery } from "./use.lot-command-recovery";

// Refusals that the server gives only after its replay check, under the locks: the first send did not commit either.
const POST_REPLAY_CODES = ["STALE_VERSION", "SAMPLING_PLAN_CHANGED", "QC_HOLD_REQUIRED", "QC_HOLD_BA_REQUIRED"];

/**
 * The decision of one lot that the Incoming page owns (FS10, FS12, L472). It changes stock conditions, and a Permintaan Sampel
 * makes a Goods Issue; the PO coverage stays the same.
 */
export function useIncomingDecide(slug: string) {
  return useLotCommandRecovery<DecisionCommand>({
    slug,
    // lot_code names the lot in the toast; the contract is strict and does not know it.
    send: (target, { lot_code: _lotCode, photos, ...payload }, idempotency_key, isCurrent) =>
      incomingDecisionService.decide(target, { ...payload, idempotency_key }, photos.map(({ file }) => file), isCurrent),
    postReplayCodes: POST_REPLAY_CODES,
    releaseCodes: ["IDEMPOTENCY_CONFLICT", "SAMPLING_PLAN_CHANGED"],
    savedTitle: ({ lot_code }) => `Keputusan ${lot_code} tersimpan`,
    onCommit: (client) => {
      void invalidateAllRMStockCaches(client);
      void client.invalidateQueries({ queryKey: qcIssueKeys.lists() });
    },
  });
}

// The plans of the chosen versions for "Keputusan Kualitas" (BR12, BR14), one read per version. No request without a
// version or a session. read() takes a fresh read for a choice change; the reads stay mounted, so a reload of the detail
// compares each chosen version with a new read (ui.md → comparison). A mounted read does not repeat read().
// enabled false (a closed dialog, or no choose key) keeps every read idle, also when the detail is invalidated (FD06).
export function useIncomingSamplingPlans(slug: string, standards: readonly string[], enabled: boolean) {
  const store = useStore();
  const scope = useAuthScope();
  const client = useQueryClient();
  const options = (standard: string) => incomingQueries.samplingPlans(slug, standard, scope, () => authScopeFromStore(store));
  const reads = useQueries({
    queries: standards.map(standard => {
      const query = options(standard);
      return { ...query, queryFn: enabled && standard && scope ? query.queryFn : skipToken, refetchOnMount: false };
    }),
  });
  const read = (standard: string) => client.query({ ...options(standard), staleTime: 0 });
  return { reads, read };
}

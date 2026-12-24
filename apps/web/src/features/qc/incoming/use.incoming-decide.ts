import { skipToken, useQueries, useQueryClient } from "@tanstack/react-query";
import { useStore } from "jotai";
import type { QCSamplingPlanPurposeDTO } from "@erp/shared/qc/incoming/incoming.schema";
import { authScopeFromStore, useAuthScope } from "@/features/auth/auth-scope";
import { invalidateItemStockCaches } from "@/features/warehouse/stock/stock/stock.queries";
import { invalidateRecommendationQueries } from "@/features/forecast/recommendation/recommendation.queries";
import { qcIssueKeys } from "../issue/issue.queries";
import { qcPenyerahanKeys } from "../penyerahan/penyerahan.queries";
import type { DecisionCommand } from "./incoming-decision-forms";
import * as incomingDecisionService from "./incoming-decision.service";
import { incomingQueries } from "./incoming.queries";
import { INCOMING_PURCHASE_KEYS } from "./use.incoming";
import { useLotCommandRecovery } from "./use.lot-command-recovery";

// Refusals that the server gives only after its replay check, under the locks: the first send did not commit either.
const POST_REPLAY_CODES = [
  "STALE_VERSION", "SAMPLING_PLAN_CHANGED", "QC_STATE_INVALID", "QC_RECHECK_LIMIT", "WAREHOUSE_ARCHIVED", "WAREHOUSE_STOCK_ROLE_INVALID",
  "STOCK_WAREHOUSE_FROZEN", "STOCK_INSUFFICIENT", "QC_FG_QTY_NOT_WHOLE",
  // The batch gate of the final decision and REJECT_LOT runs under the lot lock (final-decision BR43, ui.md → Batch gate).
  "QC_SUPPLIER_BATCH_REQUIRED",
  // The photo rules run after the replay lookup, so a resend of an older saved request replays (final-decision BR50, BR53, AB26).
  "QC_HOLD_PHOTO_REQUIRED", "QC_DEFECT_PHOTO_LIMIT",
  // The special test rules run under the lot lock, after the replay lookup (special-test api.md, ui.md → Lost answer).
  "QC_SPECIAL_SAMPLE_ABOVE_LOT", "QC_SPECIAL_DEFAULT_MISSING", "QC_SPECIAL_TEST_NOT_ALLOWED",
  // "Sortir 100%" and its result (full-inspection api.md → Lost answers).
  "QC_FULL_INSPECTION_NOT_OFFERED", "QC_DOWNSTREAM_EXISTS",
];

/**
 * The quality check and the final decision of one lot that the Incoming page owns (FS10, FS12, L472). A final decision changes
 * RM and FG stock. It makes a Goods Issue per sample, one Penyerahan, and the "Tindak Lanjut REJECT" of the PO.
 */
export function useIncomingDecide(slug: string) {
  return useLotCommandRecovery<DecisionCommand>({
    slug,
    send: (target, command, idempotency_key, isCurrent) => command.kind === "FINAL"
      ? incomingDecisionService.decideFinal(target, { ...command.body, idempotency_key }, isCurrent)
      : incomingDecisionService.decide(target, { expected_version: command.expected_version, decision_items: command.decision_items, idempotency_key },
        command.photos.map(({ file }) => file), isCurrent),
    postReplayCodes: POST_REPLAY_CODES,
    releaseCodes: ["IDEMPOTENCY_CONFLICT", "SAMPLING_PLAN_CHANGED"],
    savedTitle: ({ kind, lot_code }) => `${kind === "FINAL" ? "Keputusan akhir" : "Cek kualitas"} ${lot_code} tersimpan`,
    draftOf: (command) => command.kind === "FINAL" ? { form: "final", lot: command.body.lot_slug } : { form: "quality", lot: command.decision_items[0].lot_slug },
    onCommit: (client) => {
      void invalidateItemStockCaches(client);
      for (const queryKey of INCOMING_PURCHASE_KEYS) void client.invalidateQueries({ queryKey });
      // A decision changes the received and rejected quantity of the PO, so a Recommendation unit (BR16, BR22).
      void invalidateRecommendationQueries(client);
      // The lists and each Goods Issue detail: a sort result blocks the reversal of a Goods Issue of its lot (full-inspection AC23, LOT_SORTED).
      void client.invalidateQueries({ queryKey: qcIssueKeys.all });
      void client.invalidateQueries({ queryKey: qcPenyerahanKeys.all });
    },
  });
}

// The plans of the chosen versions for "Cek Kualitas" (BR12, BR14), one read per version. No request without a
// version or a session. read() takes a fresh read for a choice change; the reads stay mounted, so a reload of the detail
// compares each chosen version with a new read (ui.md → comparison). A mounted read does not repeat read().
// enabled false (a closed dialog, or no choose key) keeps every read idle, also when the detail is invalidated (FD06).
// The SPECIAL purpose reads the special plans of a special test card (special-test BR5).
export function useIncomingSamplingPlans(slug: string, standards: readonly string[], enabled: boolean, purpose: QCSamplingPlanPurposeDTO = "VISUAL") {
  const store = useStore();
  const scope = useAuthScope();
  const client = useQueryClient();
  const options = (standard: string) => incomingQueries.samplingPlans(slug, standard, scope, () => authScopeFromStore(store), purpose);
  const reads = useQueries({
    queries: standards.map(standard => {
      const query = options(standard);
      return { ...query, queryFn: enabled && standard && scope ? query.queryFn : skipToken, refetchOnMount: false };
    }),
  });
  const read = (standard: string) => client.query({ ...options(standard), staleTime: 0 });
  return { reads, read };
}

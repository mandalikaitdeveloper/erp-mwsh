import type { ResponseQCIncomingDTO } from "@erp/shared/qc/incoming/incoming.schema";
import { formatAuditTime, formatBusinessDate, qty } from "../../components/qc-ui";
import { IncomingHistoryRow, type IncomingHistoryActions } from "./incoming-history-row";
import { SamplingDecisionSummary } from "./incoming-sampling-plan";

type Lot = NonNullable<ResponseQCIncomingDTO["items"]>[number]["lots"][number];

/** The decisions of one lot, as rows of its history. */
export function IncomingDecisionHistory({ lot, uom, ...actions }: IncomingHistoryActions & { lot: Lot; uom: string | null }) {
  return lot.decisions.map((decision) => (
    <IncomingHistoryRow key={decision.slug} {...actions} corrected={decision.reversed}
      target={{ kind: "DECISION", sourceSlug: decision.slug, label: `keputusan lot ${lot.lot_code} ${formatAuditTime(decision.created_at)}` }}>
      Keputusan {formatBusinessDate(decision.occurred_on)}: GOOD {qty(decision.good_qty, uom)} · REJECT {qty(decision.reject_qty, uom)}
      {decision.reason && <> · {decision.reason}</>}
      {decision.notes && <> · {decision.notes}</>} · {decision.created_by}
      {decision.sampling_plan && <SamplingDecisionSummary plan={decision.sampling_plan} />}
    </IncomingHistoryRow>
  ));
}

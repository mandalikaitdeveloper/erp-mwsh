import { AlertTriangle } from "lucide-react";
import type { ResponseQCIncomingDTO } from "@erp/shared/qc/incoming/incoming.schema";
import { formatQuantity, formatSignedQuantity } from "@/lib/utils";
import { formatAuditTime, formatBusinessDate, qty } from "@/features/qc/qc-format";
import { round2 } from "@/features/qc/qc-form";
import { correctionNeedsRelease, countBoxText, releaseReason } from "../incoming-count-forms";
import { CHECK_OUTCOME } from "@/features/qc/components/qc-labels";
import { PERMISSIONS } from "@/shared/permissions";
import { activeBaFiles } from "../incoming-decision-forms";
import { checkAction, moveText } from "../full-inspection-text";
import { HOLD_ACTION_LABEL } from "../incoming-hold-action-form.schema";
import { batchText } from "../prints/lot-document";
import { IncomingChangeRow, IncomingHistoryRow, type IncomingHistoryActions } from "./incoming-history-row";

type Lot = NonNullable<ResponseQCIncomingDTO["items"]>[number]["lots"][number];
type Count = Lot["counts"][number];

/** The boxes of a count and what QC found in them. A count from before the boxes has none (BR43). */
export function CountBoxes({ count, uom }: { count: Count; uom: string | null }) {
  const lines = count.box_lines;
  if (lines.length === 0) return null;
  const strong = lines.flatMap((line) => line.findings).filter((finding) => finding.is_strong_shortage).reduce((sum, finding) => sum + finding.box_count, 0);
  const light = lines.filter((line) => line.is_average_below && line.average_weight_qty !== null);
  return (
    <>
      <span className="block text-muted-foreground">
        {countBoxText(lines)} · {formatQuantity(count.opened_box_count ?? 0)} box dibuka dari minimal {formatQuantity(count.minimum_opened_box_count ?? 0)}
      </span>
      {strong > 0 && (
        <span className="flex items-start gap-1.5 font-semibold text-destructive">
          <AlertTriangle className="mt-0.5 size-3.5 shrink-0" aria-hidden /> {formatQuantity(strong)} box kurang lebih dari 2 kali toleransi
        </span>
      )}
      {light.map((line) => (
        <span key={line.position} className="flex items-start gap-1.5 text-warning">
          <AlertTriangle className="mt-0.5 size-3.5 shrink-0" aria-hidden /> Rata-rata berat {qty(line.average_weight_qty, uom)}, di bawah isi per box {qty(line.box_content_qty, uom)}
        </span>
      ))}
    </>
  );
}

function CountLine({ count, uom }: { count: Count; uom: string | null }) {
  const counted = count.box_lines.length > 0;
  const difference = round2(count.actual_qty - count.expected_qty);
  const action = checkAction(count.full_inspection, "COUNT");
  const moved = moveText(count.full_inspection, "COUNT");
  // The result of "Hitung 100%" says so, also without a difference (full-inspection AC10).
  const outcome = count.full_count ? "Hasil hitung 100%" : (counted && difference !== 0) || count.outcome !== "RELEASED" ? CHECK_OUTCOME[count.outcome] : null;
  return (
    <span className="flex flex-col gap-0.5">
      <span>
        Hitung {formatBusinessDate(count.occurred_on)}: <strong>{qty(count.actual_qty, uom)}</strong>
        {counted && <>, selisih <span className={difference === 0 ? undefined : "font-semibold text-warning"}>{formatSignedQuantity(difference, uom)}</span></>}
        {outcome && <> · {outcome}</>}{count.ba_number && <> · {count.ba_number}</>}{action && <> · {action}</>} · {count.created_by}
      </span>
      {moved && <span className="block break-words">{moved}</span>}
      <CountBoxes count={count} uom={uom} />
      {activeBaFiles(count).length > 0 && <span className="block break-words">BA bertanda tangan: {activeBaFiles(count).map((file) => file.original_name).join(", ")}</span>}
      {count.note && <span className="block break-words">Catatan: {count.note}</span>}
      {count.opened_box_reason && <span className="block break-words">Alasan box dibuka kurang dari minimal: {count.opened_box_reason}</span>}
      {releaseReason(count) && <span className="block break-words">Alasan release: {releaseReason(count)}</span>}
      {count.over_receipt_reason && <span className="block break-words">Alasan jumlah melebihi sisa PO: {count.over_receipt_reason}</span>}
    </span>
  );
}

/** The receipt, the batch changes, the counts, and the changes of the Berita Acara texts of one lot, as rows of its history. */
export function IncomingCountHistory({ lot, uom, ...actions }: IncomingHistoryActions & { lot: Lot; uom: string | null }) {
  return (
    <>
      <IncomingHistoryRow {...actions} target={{ kind: "RECEIVE", sourceSlug: lot.slug, label: `penerimaan lot ${lot.lot_code}` }}
        corrected={lot.corrections.some((correction) => correction.source_event_slug === lot.slug)}>
        Terima awal {qty(lot.received_qty, uom)}
      </IncomingHistoryRow>
      {/* final-decision BR45: each change of the supplier batch, oldest first; a first batch comes from "-". I17 allows inner spaces.
          An internal number carries "(Tanpa batch supplier)" (BR60, BR62). */}
      {(lot.batch_changes ?? []).map((change) => (
        <IncomingChangeRow key={change.slug}>
          Batch supplier {change.from === null ? "-" : batchText(change.from, change.from_internal)} → {batchText(change.to, change.to_internal)} · {change.changed_by} · {formatAuditTime(change.changed_at)}
        </IncomingChangeRow>
      ))}
      {lot.counts.map((count) => (
        <IncomingHistoryRow key={count.slug} {...actions} corrected={count.reversed}
          correctionPermissions={(kind) => [...actions.correctionPermissions(kind), ...(correctionNeedsRelease(lot, count) ? [PERMISSIONS.qc.incomingRelease] : [])]}
          target={{ kind: "COUNT", sourceSlug: count.slug, lotSlug: lot.slug, label: `hitung lot ${lot.lot_code} ${formatAuditTime(count.created_at)}` }}>
          <CountLine count={count} uom={uom} />
        </IncomingHistoryRow>
      ))}
      {/* form-templates BR10: the server sends the 20 newest changes of the lot, oldest first. "-" is an empty text. */}
      {(lot.hold_action_changes ?? []).map((change) => (
        <IncomingChangeRow key={change.slug}>
          <span className="block">Isi BA {change.ba_number}</span>
          {change.changes.map(({ field, from, to }) => (
            <span key={field} className="block">{HOLD_ACTION_LABEL[field]}: {from ?? "-"} → {to ?? "-"}</span>
          ))}
          <span className="block">{change.changed_by} · {formatAuditTime(change.changed_at)}</span>
        </IncomingChangeRow>
      ))}
    </>
  );
}

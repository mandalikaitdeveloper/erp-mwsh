import type { ReactNode } from "react";
import { rejectedByCount } from "@erp/shared/qc/incoming/final-decision-calculation";
import type { ResponseQCIncomingDTO } from "@erp/shared/qc/incoming/incoming.schema";
import { formatNumber, formatQuantity } from "@/lib/utils";
import { CHECK_OUTCOME } from "@/features/qc/components/qc-labels";
import { formatAuditTime, qty } from "@/features/qc/qc-format";
import { round2 } from "@/features/qc/qc-form";
import { countColumns, releaseReason } from "../incoming-count-forms";
import { activeBaFiles, type IncomingLot } from "../incoming-decision-forms";
import { checkAction, moveText } from "../full-inspection-text";
import { CountColumn, GoodRows } from "./count-columns";
import type { ShownDefectPhoto } from "./defect-photo-dialog";
import { CountBoxes } from "./incoming-count-history";
import { DecisionDefects, DecisionSpecialTests, isVisualDefect, ownSpecialTests, typedReasonLabel } from "./incoming-decision-history";
import { samplingLimits } from "./incoming-sampling-plan";

type Count = NonNullable<ResponseQCIncomingDTO["items"]>[number]["lots"][number]["counts"][number];
type Decision = IncomingLot["decisions"][number];

/** One earlier check of a lot, as a tab of its dialog (final-decision BR27). */
export type LotCheck = { slug: string; outcome: string; content: ReactNode };

/** The facts of a check. A fact without a value has no row. */
function CheckFacts({ rows }: { rows: readonly (readonly [string, ReactNode])[] }) {
  return (
    <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1.5 text-sm">
      {rows.filter(([, value]) => value !== null && value !== "").map(([label, value]) => (
        <div key={label} className="contents">
          <dt className="text-muted-foreground">{label}</dt>
          <dd className="break-words tabular-nums text-foreground">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

const fileNames = (check: Pick<Decision, "ba_files">) => activeBaFiles(check).map((file) => file.original_name).join(", ");

/** The full inspection of a HOLD: the choice of the check, or its later move (full-inspection BR5, BR13). */
const orderText = (...order: Parameters<typeof checkAction>) => checkAction(...order) ?? moveText(...order);

function CountCheck({ count, uom }: { count: Count; uom: string | null }) {
  const difference = round2(count.actual_qty - count.expected_qty);
  // A count from before the count by boxes has only its quantities (lot-inspection BR43).
  const columns = count.box_lines.length > 0 ? countColumns(count.box_lines, difference) : null;
  const rejects = count.box_lines.flatMap((line) => line.findings.filter((finding) => finding.effect_qty < 0));
  return (
    <div className="flex flex-col gap-4">
      <CheckFacts rows={[
        ["Hasil", CHECK_OUTCOME[count.outcome]], ["Tindakan", orderText(count.full_inspection, "COUNT")], ["Waktu", formatAuditTime(count.created_at)], ["Oleh", count.created_by],
        ["Jumlah box dibuka", count.opened_box_count === null ? null : `${formatQuantity(count.opened_box_count)} box`],
      ]} />
      <div className="grid items-start gap-3 sm:grid-cols-2">
        <CountColumn title="Good" className="border-success/30 bg-success/5" quantityLabel="Total good lot"
          boxes={columns && count.opened_box_count !== null ? Math.max(0, count.opened_box_count - columns.reject_boxes) : columns?.good_boxes} quantity={qty(count.actual_qty, uom)}>
          {columns && <GoodRows rows={columns.good_rows} unit={uom} unopened={count.opened_box_count === null ? 0 : count.box_lines.reduce((sum, line) => sum + line.box_count, 0) - count.opened_box_count} />}
        </CountColumn>
        <CountColumn title="Issue" className="border-destructive/30 bg-destructive/5" boxes={columns?.reject_boxes} quantity={qty(rejectedByCount(count.expected_qty, count.actual_qty), uom)}>
          {rejects.length > 0 && (
            <ul aria-label="Rincian issue" className="flex flex-col gap-0.5 text-xs tabular-nums text-muted-foreground">
              {/* The stored rows never change. */}
              {rejects.map((finding, index) => <li key={index}>{formatQuantity(finding.box_count)} box isi {qty(finding.content_qty, uom)}, kurang {qty(-finding.effect_qty, uom)}</li>)}
            </ul>
          )}
        </CountColumn>
      </div>
      <div className="text-xs"><CountBoxes count={count} uom={uom} /></div>
      <CheckFacts rows={[
        ["Catatan", count.note], ["Alasan release", releaseReason(count)], ["Alasan jumlah melebihi sisa PO", count.over_receipt_reason], ["Berita Acara", count.ba_number], ["BA bertanda tangan", fileNames(count)],
      ]} />
    </div>
  );
}

function QualityCheck({ decision, uom, onOpenPhoto }: { decision: Decision; uom: string | null; onOpenPhoto: (photo: ShownDefectPhoto) => void }) {
  const { sampling_plan: plan, sample_defect_qty: rejected } = decision;
  return (
    <div className="flex flex-col gap-4">
      <CheckFacts rows={[
        ["Hasil", qualityOutcome(decision)], ["Tindakan", orderText(decision.full_inspection, "QUALITY")], ["Waktu", formatAuditTime(decision.created_at)], ["Oleh", decision.created_by],
        ["Sampel", plan ? `${formatNumber(plan.sample_size)} Pcs · ${samplingLimits(plan)}` : null],
        ["Total Issue", rejected === null ? null : qty(rejected, plan ? "Pcs" : uom)],
        ["Jumlah ditahan", decision.held_qty === null ? null : qty(decision.held_qty, uom)],
        ["Alasan cek lagi", decision.recheck_reason ?? null],
        [decision.deviation_reason ? typedReasonLabel(decision) : "Alasan", decision.deviation_reason ?? decision.reason], ["Catatan", decision.notes],
        ["Berita Acara", decision.ba_number], ["BA bertanda tangan", fileNames(decision)],
      ]} />
      {decision.defects.some(isVisualDefect) && (
        <section aria-label="Keterangan issue" className="rounded-md border border-destructive/30 bg-destructive/5 p-3 text-sm">
          <DecisionDefects decision={decision} uom={uom} onOpen={onOpenPhoto} />
        </section>
      )}
      {/* special-test ui.md → Tab of an earlier check: each special test of that check, read-only, with its Goods Issue. */}
      {ownSpecialTests(decision).length > 0 && (
        <section aria-label="Uji khusus" className="rounded-md border border-border p-3 text-sm">
          <DecisionSpecialTests decision={decision} uom={uom} onOpen={onOpenPhoto} />
        </section>
      )}
    </div>
  );
}

const qualityOutcome = ({ result }: Decision): string => (result === "DECIDED" ? "Keputusan" : CHECK_OUTCOME[result]);

/** The earlier quantity checks of a lot, oldest first. */
export const countChecks = (counts: readonly Count[], uom: string | null): LotCheck[] =>
  counts.map((count) => ({ slug: count.slug, outcome: CHECK_OUTCOME[count.outcome], content: <CountCheck count={count} uom={uom} /> }));

/** The earlier quality checks of a lot, oldest first. A corrected check does not count (final-decision BR12). */
export const qualityChecks = (lot: IncomingLot, uom: string | null, onOpenPhoto: (photo: ShownDefectPhoto) => void): LotCheck[] =>
  lot.decisions.filter((decision) => !decision.reversed)
    .map((decision) => ({ slug: decision.slug, outcome: qualityOutcome(decision), content: <QualityCheck decision={decision} uom={uom} onOpenPhoto={onOpenPhoto} /> }));

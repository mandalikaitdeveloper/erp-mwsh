import { Fragment, useState, type ReactNode } from "react";
import type { ResponseQCAttachmentDTO } from "@erp/shared/qc/attachment/attachment.schema";
import { carriedRechecks, rejectDefects, sumDefects } from "@erp/shared/qc/incoming/decision-calculation";
import type { ResponseQCIncomingDTO } from "@erp/shared/qc/incoming/incoming.schema";
import { Button } from "@/components/ui/button";
import { usePermissions } from "@/features/auth/use.permissions";
import { qcCategoryRead } from "@/features/qc/qc-category-permissions";
import { formatNumber, formatQuantity } from "@/lib/utils";
import { AttachmentPreviewDialog } from "@/features/qc/attachment/components/attachment-preview-dialog";
import { ISSUE_STATUS, SAMPLE_PURPOSE } from "@/features/qc/components/qc-labels";
import { QCStatusBadge } from "@/features/qc/components/qc-ui";
import { formatAuditTime, formatBusinessDate, qty } from "@/features/qc/qc-format";
import { round2 } from "@/features/qc/qc-form";
import { activeBaFiles, type IncomingLot } from "../incoming-decision-forms";
import { samplingVersionName } from "../incoming-decision-plans";
import { checkAction, moveText } from "../full-inspection-text";
import { DefectPhotoButtons } from "./decision-defect-lines";
import { IncomingDefectPhotoDialog, type ShownDefectPhoto } from "./defect-photo-dialog";
import { IncomingHistoryRow, type IncomingHistoryActions } from "./incoming-history-row";
import { SamplingDecisionSummary, samplingLimits } from "./incoming-sampling-plan";
import { sectionTitle } from "./lot-fields";

type Decision = IncomingLot["decisions"][number];
type Defect = Decision["defects"][number];
type SpecialTest = NonNullable<Decision["special_tests"]>[number];
type Open = { photo: ShownDefectPhoto } | { file: ResponseQCAttachmentDTO; decision: string };

type LineProps = { children: ReactNode };

const Line = ({ children }: LineProps) => <span className="mt-1 flex flex-wrap items-center gap-1.5">{children}</span>;

type DecisionHistoryProps = IncomingHistoryActions & {
  lot: IncomingLot;
  uom: string | null;
  /** The Incoming of the lot: its photos and BA files open through it. */
  incoming: ResponseQCIncomingDTO;
};

/** The decisions of one lot, as rows of its history. Each row shows what was stored with the decision (BR41). */
export function IncomingDecisionHistory({ lot, uom, incoming, ...actions }: DecisionHistoryProps) {
  const { has } = usePermissions();
  const [open, setOpen] = useState<Open | null>(null);
  const canOpen = has(qcCategoryRead(incoming.po.category));
  const carried = new Set(carriedRechecks(lot.decisions));
  return (
    <>
      {lot.decisions.map((decision) => (
        <IncomingHistoryRow key={decision.slug} {...actions} corrected={decision.reversed}
          target={{ kind: "DECISION", sourceSlug: decision.slug, label: `keputusan lot ${lot.lot_code} ${formatAuditTime(decision.created_at)}` }}>
          <DecisionFacts decision={decision} uom={uom} counts={carried.has(decision)} />
          <DecisionDefects decision={decision} uom={uom} onOpen={canOpen ? (photo) => setOpen({ photo }) : undefined} />
          <DecisionSpecialTests decision={decision} uom={uom} onOpen={canOpen ? (photo) => setOpen({ photo }) : undefined} />
          {decision.reversed && <KeptSpecialIssues decision={decision} uom={uom} />}
          <BaFiles decision={decision} onOpen={canOpen ? (file) => setOpen({ file, decision: decision.slug }) : undefined} />
          {decision.samples.map((sample) => (
            <Line key={sample.issue_slug}>
              Sampel {SAMPLE_PURPOSE[sample.purpose]} {qty(sample.qty, uom)} · {sample.issue_number} · {sample.recipient_name}
              {sample.purpose_detail && <> · {sample.purpose_detail}</>}{sample.reversed && " (dibalik)"}
            </Line>
          ))}
        </IncomingHistoryRow>
      ))}
      {open && "photo" in open && <IncomingDefectPhotoDialog {...open.photo} incomingSlug={incoming.slug} onClose={() => setOpen(null)} />}
      {open && "file" in open && <AttachmentPreviewDialog open attachment={open.file} ownerType="DECISION" ownerSlug={open.decision} onOpenChange={(value) => { if (!value) setOpen(null); }} />}
    </>
  );
}

type DecisionFactsProps = { decision: Decision; uom: string | null };

/** What the row is: a check moves no stock, and "Keputusan" gives GOOD and REJECT. */
function DecisionResult({ decision, uom }: DecisionFactsProps) {
  const day = formatBusinessDate(decision.occurred_on);
  if (decision.result === "RECHECK") return <>Cek kualitas {day}: Cek ulang</>;
  // A result of "Sortir 100%" stores the quantity that QC checked (full-inspection BR6).
  if ((decision.checked_qty ?? null) !== null) return <>Cek kualitas {day} · Hasil sortir: {formatNumber(decision.checked_qty!)} diperiksa</>;
  if (decision.result === "RELEASED") return <>Cek kualitas {day}: Release</>;
  if (decision.result === "DECIDED") return <>Keputusan {day}: GOOD {qty(decision.good_qty, uom)} · ISSUE {qty(decision.reject_qty, uom)}</>;
  const action = checkAction(decision.full_inspection, "QUALITY");
  return (
    <>
      HOLD {day}: {qty(decision.held_qty, uom)} · {decision.ba_number}{action && <> · {action}</>}
      {decision.reversed && <> <QCStatusBadge label="Dibatalkan" tone="destructive" /></>}
    </>
  );
}

/** The typed reason of a "Cek ulang" has its own name, apart from "Alasan cek lagi" (full-inspection AC31). */
export const typedReasonLabel = ({ result }: Pick<Decision, "result">): string => (result === "RECHECK" ? "Alasan cek ulang" : "Alasan");

/** `counts`: a "Cek ulang" whose issues stay in REJECT (full-inspection BR19). */
function DecisionFacts({ decision, uom, counts }: DecisionFactsProps & { counts: boolean }) {
  const kept = counts ? sumDefects(rejectDefects(decision)) : 0;
  const { sampling_plan: plan, recommendation, deviation_reason: typed } = decision;
  const defects = decision.sample_defect_qty;
  const moved = moveText(decision.full_inspection, "QUALITY");
  return (
    <>
      <DecisionResult decision={decision} uom={uom} />
      {kept > 0 && <> · {formatQuantity(kept)} issue tetap dihitung</>}
      {defects !== null && <> · {plan ? `${formatNumber(defects)} issue dari ${formatNumber(plan.sample_size)} unit` : `${qty(defects, uom)} issue`}</>}
      {recommendation && <> · Rekomendasi {recommendation === "HOLD" ? "HOLD" : "Terima"}</>}
      {decision.recheck_reason && <> · Alasan cek lagi: {decision.recheck_reason}</>}
      {typed && <> · {typedReasonLabel(decision)}: {typed}</>}
      {decision.reason && decision.reason !== typed && <> · {decision.reason}</>}
      {decision.notes && <> · {decision.notes}</>} · {decision.created_by}
      {moved && <Line>{moved}</Line>}
      {plan && <SamplingDecisionSummary plan={plan} />}
    </>
  );
}

type DecisionDefectsProps = { decision: Decision; uom: string | null; onOpen?: (photo: ShownDefectPhoto) => void };

/** A line of the visual test. The lines of a special test name their test (special-test N10). */
export const isVisualDefect = (defect: Defect): boolean => (defect.special_test_position ?? null) === null;

/** The lines of the visual test, and the sorting lines. */
export function DecisionDefects({ decision, uom, onOpen }: DecisionDefectsProps) {
  return decision.defects.filter(isVisualDefect).map((defect) => (
    <Line key={defect.position}>
      {defect.source === "SORTING" ? "Issue sortir" : decision.sampling_plan ? "Issue sampel" : "Issue"} {qty(defect.defect_qty, decision.sampling_plan ? null : uom)} · {defect.reason}
      {onOpen ? <DefectPhotoButtons photos={defect.photos} reason={defect.reason} onOpen={onOpen} /> : <> · {defect.photos.length} foto</>}
    </Line>
  ));
}

/**
 * The special tests that a decision took its own sample for (special-test BR16, BR20). A later decision that reuses that sample
 * carries the same tests, so it shows none of them again: each Goods Issue shows once.
 */
export const ownSpecialTests = (decision: Pick<Decision, "sample_decision_slug" | "special_tests">): SpecialTest[] =>
  (decision.sample_decision_slug === null ? decision.special_tests ?? [] : []);

type StoredSpecialTestsProps = { decision: Decision; uom: string | null; onOpenPhoto: (photo: ShownDefectPhoto) => void };

/** special-test BR16: a follow-up that reuses the first sample shows the stored special tests of that sample read-only. */
export function StoredSpecialTests({ decision, uom, onOpenPhoto }: StoredSpecialTestsProps) {
  if (ownSpecialTests(decision).length === 0) return null;
  return (
    <section aria-label="Uji khusus" className="flex flex-col text-sm">
      <h3 className={sectionTitle}>Uji khusus</h3>
      <DecisionSpecialTests decision={decision} uom={uom} onOpen={onOpenPhoto} />
    </section>
  );
}

/** Riwayat (special-test ui.md): each stored special test with its plan, its Jumlah cacat, its Goods Issue, and its baris issue. */
export function DecisionSpecialTests({ decision, uom, onOpen }: DecisionDefectsProps) {
  return ownSpecialTests(decision).map((test) => {
    const { sampling_plan: plan, issue } = test;
    return (
      <Fragment key={test.position}>
        <Line>
          Uji khusus {test.position}: {test.name} · Sampel {formatNumber(plan.sample_size)} pcs · {samplingLimits(plan)} · {samplingVersionName(plan.standard)}
          {plan.was_default && <> <QCStatusBadge label="Default Uji Khusus" tone="success" /></>}
          {plan.chosen_reason && <> · Alasan standar: {plan.chosen_reason}</>}
          <> · {formatNumber(test.defect_qty)} cacat</>
          {issue && <> · Uji merusak sampel: {issue.issue_number} {qty(issue.qty, uom)} ({ISSUE_STATUS[issue.status].label})</>}
        </Line>
        {decision.defects.filter((defect) => defect.special_test_position === test.position).map((defect) => (
          <Line key={defect.position}>
            Issue {test.name} {qty(defect.defect_qty, null)} · {defect.reason}
            {onOpen ? <DefectPhotoButtons photos={defect.photos} reason={defect.reason} onOpen={onOpen} /> : <> · {defect.photos.length} foto</>}
          </Line>
        ))}
      </Fragment>
    );
  });
}

type KeptSpecialIssuesProps = { decision: Decision; uom: string | null };

/** special-test BR19, AC35: a correction keeps the Goods Issue of the destroyed units, so the corrected row says what stays out. */
function KeptSpecialIssues({ decision, uom }: KeptSpecialIssuesProps) {
  const kept = round2(ownSpecialTests(decision).reduce((sum, { issue }) => sum + (issue && issue.status !== "REVERSED" ? issue.qty : 0), 0));
  return kept > 0 ? <Line>Goods Issue uji khusus tetap keluar: {qty(kept, uom)}</Line> : null;
}

type BaFilesProps = { decision: Decision; onOpen?: (file: ResponseQCAttachmentDTO) => void };

function BaFiles({ decision, onOpen }: BaFilesProps) {
  const files = activeBaFiles(decision);
  if (files.length === 0) return null;
  return (
    <Line>
      BA bertanda tangan:
      {files.map((file) => onOpen ? (
        <Button key={file.slug} type="button" variant="link" size="sm" className="h-auto max-w-40 px-0 text-xs max-sm:h-11" aria-label={`Lihat ${file.original_name}`} onClick={() => onOpen(file)}>
          <span className="truncate">{file.original_name}</span>
        </Button>
      ) : <span key={file.slug}>{file.original_name}</span>)}
    </Line>
  );
}

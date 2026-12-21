import { useState, type ReactNode } from "react";
import type { ResponseQCAttachmentDTO } from "@erp/shared/qc/attachment/attachment.schema";
import type { ResponseQCIncomingDTO } from "@erp/shared/qc/incoming/incoming.schema";
import { Button } from "@/components/ui/button";
import { usePermissions } from "@/features/auth/use.permissions";
import { poPermission } from "@/features/purchase/po/po-permissions";
import { formatNumber } from "@/lib/utils";
import { AttachmentPreviewDialog } from "@/features/qc/attachment/components/attachment-preview-dialog";
import { SAMPLE_PURPOSE } from "@/features/qc/components/qc-labels";
import { QCStatusBadge } from "@/features/qc/components/qc-ui";
import { formatAuditTime, formatBusinessDate, qty } from "@/features/qc/qc-format";
import { activeBaFiles, type IncomingLot } from "../incoming-decision-forms";
import { DefectPhotoButtons } from "./decision-defect-lines";
import { IncomingDefectPhotoDialog, type ShownDefectPhoto } from "./defect-photo-dialog";
import { IncomingHistoryRow, type IncomingHistoryActions } from "./incoming-history-row";
import { SamplingDecisionSummary } from "./incoming-sampling-plan";

type Decision = IncomingLot["decisions"][number];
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
  const canOpen = has(poPermission(incoming.po.category, "read"));
  return (
    <>
      {lot.decisions.map((decision) => (
        <IncomingHistoryRow key={decision.slug} {...actions} corrected={decision.reversed}
          target={{ kind: "DECISION", sourceSlug: decision.slug, label: `keputusan lot ${lot.lot_code} ${formatAuditTime(decision.created_at)}` }}>
          <DecisionFacts decision={decision} uom={uom} />
          <DecisionDefects decision={decision} uom={uom} onOpen={canOpen ? (photo) => setOpen({ photo }) : undefined} />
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
  if (decision.result === "RELEASED") return <>Cek kualitas {day}: Release</>;
  if (decision.result === "DECIDED") return <>Keputusan {day}: GOOD {qty(decision.good_qty, uom)} · ISSUE {qty(decision.reject_qty, uom)}</>;
  return (
    <>
      HOLD {day}: {qty(decision.held_qty, uom)} · {decision.ba_number}
      {decision.reversed && <> <QCStatusBadge label="Dibatalkan" tone="destructive" /></>}
    </>
  );
}

function DecisionFacts({ decision, uom }: DecisionFactsProps) {
  const { sampling_plan: plan, recommendation, deviation_reason: typed } = decision;
  const defects = decision.sample_defect_qty;
  return (
    <>
      <DecisionResult decision={decision} uom={uom} />
      {defects !== null && <> · {plan ? `${formatNumber(defects)} issue dari ${formatNumber(plan.sample_size)} unit` : `${qty(defects, uom)} issue`}</>}
      {recommendation && <> · Rekomendasi {recommendation === "HOLD" ? "HOLD" : "Terima"}</>}
      {typed && <> · Alasan: {typed}</>}
      {decision.reason && decision.reason !== typed && <> · {decision.reason}</>}
      {decision.notes && <> · {decision.notes}</>} · {decision.created_by}
      {plan && <SamplingDecisionSummary plan={plan} />}
    </>
  );
}

type DecisionDefectsProps = { decision: Decision; uom: string | null; onOpen?: (photo: ShownDefectPhoto) => void };

export function DecisionDefects({ decision, uom, onOpen }: DecisionDefectsProps) {
  return decision.defects.map((defect) => (
    <Line key={defect.position}>
      {defect.source === "SORTING" ? "Issue sortir" : decision.sampling_plan ? "Issue sampel" : "Issue"} {qty(defect.defect_qty, decision.sampling_plan ? null : uom)} · {defect.reason}
      {onOpen ? <DefectPhotoButtons photos={defect.photos} reason={defect.reason} onOpen={onOpen} /> : <> · {defect.photos.length} foto</>}
    </Line>
  ));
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

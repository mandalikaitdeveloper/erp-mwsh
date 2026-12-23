import { Fragment, useState } from "react";
import { ChevronDown, ClipboardCheck, FileCheck, FilePenLine, FileText, Tag, Upload } from "lucide-react";
import { QC_BA_MAX_ACTIVE } from "@erp/shared/qc/attachment/attachment.schema";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { usePermissions } from "@/features/auth/use.permissions";
import { PERMISSIONS } from "@/shared/permissions";
import { poPermission } from "@/features/purchase/po/po-permissions";
import { qcCategoryRead } from "@/features/qc/qc-category-permissions";
import { isReceiptCorrected, openCountHold } from "../incoming-count-forms";
import { activeBaFiles, baCountHoldOf, baHoldOf, decisionContext, type BaHold } from "../incoming-decision-forms";
import { renderCountPrint } from "../prints/count-report-print";
import type { LotPrint } from "../prints/lot-document";
import { renderQualityReportPrint } from "../prints/quality-report-print";
import { useActionBaPrint, useActionInspectionFormPrint } from "../use.ba-hold-print";
import { useCanChangeHoldAction } from "../use.incoming-hold-action";
import { useActionLotPrint, useCanPrintLot } from "../use.lot-print";
import { useBaUpload } from "./ba-upload-provider";
import { useHoldAction } from "./hold-action-provider";
import { LotLabelDialog } from "./lot-label-dialog";

type LotDocumentsMenuProps = LotPrint & { locked?: boolean };

/**
 * "Dokumen" of one lot (D14): only what its status allows. A HOLD keeps its Berita Acara after it ended (BR51), and each
 * released count keeps its Laporan Kuantitas (final-decision BR6). A lot without a document has no menu (final-decision BR25).
 * A lot whose receipt was corrected keeps only the BA of its Holds (form-templates BR8).
 * `locked`: a save of the Incoming has an unknown result, so no other write starts (ui.md → Uncertain save).
 */
export function LotDocumentsMenu({ incoming, item, lot, locked = false }: LotDocumentsMenuProps) {
  const { has } = usePermissions();
  const canPrint = useCanPrintLot(incoming);
  const { print, isPending: reportPending } = useActionLotPrint();
  const { printBa, isPending: baPending } = useActionBaPrint();
  const { printInspectionForm, isPending: formPending } = useActionInspectionFormPrint();
  const isPending = reportPending || baPending || formPending;
  const upload = useBaUpload();
  const holdAction = useHoldAction();
  const canChange = useCanChangeHoldAction(incoming.po.category);
  const [labels, setLabels] = useState(false);
  if (!canPrint) return null;

  const source = { incoming, item, lot };
  const corrected = isReceiptCorrected(lot);
  const hold = corrected ? undefined : decisionContext(lot, item.unit.name, lot.sampling_plan).hold;
  const countHold = corrected ? undefined : openCountHold(lot);
  // form-templates BR6 to BR8: an ended Hold can still change its texts; a signed file or a correction ends that.
  const changesTexts = (owner: BaHold["owner"], held: Parameters<typeof activeBaFiles>[0] & { reversed: boolean }) =>
    !locked && !corrected && !held.reversed && activeBaFiles(held).length === 0 && canChange(owner);
  const cancelled = (held: { reversed: boolean }) => (held.reversed || corrected) && " (Dibatalkan)";
  const canUpload = !locked && has(PERMISSIONS.qc.incomingDecide) && activeBaFiles(hold).length < QC_BA_MAX_ACTIVE;
  const canUploadCount = !locked && [PERMISSIONS.qc.incomingCount, qcCategoryRead(incoming.po.category), poPermission(incoming.po.category, "receive")].every(has) && activeBaFiles(countHold).length < QC_BA_MAX_ACTIVE;
  const uploadWaits = upload.awaitsRead({ lot_code: lot.lot_code, lot_version: lot.version });
  const released = !corrected && lot.quality_status === "RELEASE";
  const counted = corrected ? undefined : lot.counts.filter((count) => count.outcome === "RELEASED" && !count.reversed).at(-1);
  const countHolds = lot.counts.filter((count) => count.outcome === "HOLD");
  const holds = lot.decisions.filter((decision) => decision.result === "HOLD");
  // form-templates BR13: the server gives the form once a check has a result, and none for a corrected receipt.
  const hasForm = !!lot.inspection_form;
  if (!counted && !released && !hasForm && countHolds.length + holds.length === 0) return null;
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button type="button" variant="outline" size="sm" className="h-8 max-sm:h-11" aria-label={`Dokumen ${lot.lot_code}`}>
            Dokumen <ChevronDown className="size-3.5" aria-hidden />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          {counted && <DropdownMenuItem disabled={isPending} onSelect={() => void print(() => renderCountPrint({ ...source, count: counted }))}><FileCheck aria-hidden /> Unduh Laporan Kuantitas</DropdownMenuItem>}
          {countHolds.map((count) => (
            <Fragment key={count.slug}>
              <DropdownMenuItem disabled={isPending || holdAction.isUnsettled(count.slug)} onSelect={() => void printBa(incoming.slug, lot.slug, count.slug)}>
                <FileText aria-hidden /> Unduh BA Kuantitas {count.ba_number}{cancelled(count)}
              </DropdownMenuItem>
              {changesTexts("COUNT", count) && <DropdownMenuItem onSelect={() => holdAction.open(baCountHoldOf({ item, lot }, count), count.hold_action)}><FilePenLine aria-hidden /> Isi {count.ba_number}</DropdownMenuItem>}
            </Fragment>
          ))}
          {countHold && canUploadCount && <DropdownMenuItem disabled={uploadWaits} onSelect={() => upload.open(baCountHoldOf({ item, lot }, countHold))}><Upload aria-hidden /> Unggah BA Kuantitas</DropdownMenuItem>}
          {holds.map((decision) => (
            <Fragment key={decision.slug}>
              <DropdownMenuItem disabled={isPending || holdAction.isUnsettled(decision.slug)} onSelect={() => void printBa(incoming.slug, lot.slug, decision.slug)}>
                <FileText aria-hidden /> Unduh BA {decision.ba_number}{cancelled(decision)}
              </DropdownMenuItem>
              {changesTexts("DECISION", decision) && <DropdownMenuItem onSelect={() => holdAction.open(baHoldOf({ item, lot }, decision), decision.hold_action)}><FilePenLine aria-hidden /> Isi {decision.ba_number}</DropdownMenuItem>}
            </Fragment>
          ))}
          {hold && canUpload && <DropdownMenuItem disabled={uploadWaits} onSelect={() => upload.open(baHoldOf({ item, lot }, hold))}><Upload aria-hidden /> Unggah BA</DropdownMenuItem>}
          {(released || hold) && <DropdownMenuItem disabled={isPending} onSelect={() => void print(() => renderQualityReportPrint(source))}><FileCheck aria-hidden /> Unduh Laporan Kualitas</DropdownMenuItem>}
          {hasForm && <DropdownMenuItem disabled={isPending} onSelect={() => void printInspectionForm(incoming.slug, lot.slug)}><ClipboardCheck aria-hidden /> Unduh Pemeriksaan Barang Datang</DropdownMenuItem>}
          {released && <DropdownMenuItem onSelect={() => setLabels(true)}><Tag aria-hidden /> Cetak Label QC</DropdownMenuItem>}
        </DropdownMenuContent>
      </DropdownMenu>
      {/* A lot that is no longer RELEASE gets no label, also while the dialog is open (BR10). */}
      {labels && released && <LotLabelDialog item={item} lot={lot} onClose={() => setLabels(false)} />}
    </>
  );
}

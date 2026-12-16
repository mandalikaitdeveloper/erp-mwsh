import { useState } from "react";
import { ChevronDown, ClipboardList, FileCheck, FileText, Tag, Upload } from "lucide-react";
import { QC_BA_MAX_ACTIVE } from "@erp/shared/qc/attachment/attachment.schema";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { usePermissions } from "@/features/auth/use.permissions";
import { PERMISSIONS } from "@/shared/permissions";
import { isCountableLot } from "../incoming-count-forms";
import { activeBaFiles, baHoldOf, decisionContext } from "../incoming-decision-forms";
import { renderBaHoldPrint } from "../prints/ba-hold-print";
import type { LotPrint } from "../prints/lot-document";
import { renderQualityReportPrint } from "../prints/quality-report-print";
import { renderSpkPrint } from "../prints/spk-print";
import { useActionLotPrint, useCanPrintLot } from "../use.lot-print";
import { useBaUpload } from "./ba-upload-provider";
import { LotLabelDialog } from "./lot-label-dialog";

type LotDocumentsMenuProps = LotPrint & { locked?: boolean };

/**
 * "Dokumen" of one lot (D14): only what its status allows. A HOLD keeps its Berita Acara after it ended (BR51).
 * `locked`: a save of the Incoming has an unknown result, so no other write starts (ui.md → Uncertain save).
 */
export function LotDocumentsMenu({ incoming, item, lot, locked = false }: LotDocumentsMenuProps) {
  const { has } = usePermissions();
  const canPrint = useCanPrintLot(incoming);
  const { print, isPending } = useActionLotPrint();
  const upload = useBaUpload();
  const [labels, setLabels] = useState(false);
  // A corrected receive leaves nothing to check or to print.
  const received = lot.counted_at !== null || isCountableLot(lot);
  if (!received || !canPrint) return null;

  const source = { incoming, item, lot };
  const { hold } = decisionContext(lot, item.rm.uom, lot.sampling_plan);
  const canUpload = !locked && has(PERMISSIONS.qc.incomingDecide) && activeBaFiles(hold).length < QC_BA_MAX_ACTIVE;
  const released = lot.quality_status === "RELEASE";
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button type="button" variant="outline" size="sm" className="h-8 max-sm:h-11" aria-label={`Dokumen ${lot.lot_code}`}>
            Dokumen <ChevronDown className="size-3.5" aria-hidden />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem disabled={isPending} onSelect={() => void print(() => renderSpkPrint(source))}><ClipboardList aria-hidden /> Unduh SPK</DropdownMenuItem>
          {lot.decisions.filter((decision) => decision.result === "HOLD").map((decision) => (
            <DropdownMenuItem key={decision.slug} disabled={isPending} onSelect={() => void print(() => renderBaHoldPrint({ ...source, hold: decision }))}>
              <FileText aria-hidden /> Unduh BA {decision.ba_number}{decision.reversed && " (Dibatalkan)"}
            </DropdownMenuItem>
          ))}
          {hold && canUpload && <DropdownMenuItem onSelect={() => upload.open(baHoldOf({ item, lot }, hold))}><Upload aria-hidden /> Unggah BA</DropdownMenuItem>}
          {released && (
            <>
              <DropdownMenuItem disabled={isPending} onSelect={() => void print(() => renderQualityReportPrint(source))}><FileCheck aria-hidden /> Unduh Laporan Kualitas</DropdownMenuItem>
              <DropdownMenuItem onSelect={() => setLabels(true)}><Tag aria-hidden /> Cetak Label QC</DropdownMenuItem>
            </>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
      {/* A lot that is no longer RELEASE gets no label, also while the dialog is open (BR10). */}
      {labels && released && <LotLabelDialog item={item} lot={lot} onClose={() => setLabels(false)} />}
    </>
  );
}

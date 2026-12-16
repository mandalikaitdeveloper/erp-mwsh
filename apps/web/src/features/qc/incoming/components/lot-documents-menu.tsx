import { useState } from "react";
import { ChevronDown, FileText, Upload } from "lucide-react";
import { QC_BA_MAX_ACTIVE } from "@erp/shared/qc/attachment/attachment.schema";
import type { ResponseQCIncomingDTO } from "@erp/shared/qc/incoming/incoming.schema";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { usePermissions } from "@/features/auth/use.permissions";
import { poPermission } from "@/features/purchase/po/po-permissions";
import { PERMISSIONS } from "@/shared/permissions";
import { activeBaFiles, baHoldOf, decisionContext, type DecisionLotRow } from "../incoming-decision-forms";
import { renderBaHoldPrint } from "../prints/ba-hold-print";
import { useActionLotPrint } from "../use.lot-print";
import { DecisionBaUploadDialog } from "./decision-ba-upload-dialog";

/**
 * "Dokumen" of one lot (D14): only what its status allows. A HOLD keeps its Berita Acara after it ended (BR51).
 * `locked`: a save of the Incoming has an unknown result, so no other write starts (ui.md → Uncertain save).
 */
export function LotDocumentsMenu({ incoming, item, lot, locked = false }: DecisionLotRow & { incoming: ResponseQCIncomingDTO; locked?: boolean }) {
  const { has } = usePermissions();
  const { print, isPending } = useActionLotPrint();
  const { hold } = decisionContext(lot, item.rm.uom, lot.sampling_plan);
  // The dialog keeps its HOLD through a refresh that ends it, so the refusal still shows.
  const [uploading, setUploading] = useState<typeof hold>();
  const holds = lot.decisions.filter((decision) => decision.result === "HOLD");
  if (holds.length === 0 || !has(PERMISSIONS.qc.incomingRead) || !has(poPermission(incoming.po.category, "read"))) return null;
  const canUpload = hold !== undefined && !locked && has(PERMISSIONS.qc.incomingDecide) && activeBaFiles(hold).length < QC_BA_MAX_ACTIVE;
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button type="button" variant="outline" size="sm" className="h-8 max-sm:h-11" aria-label={`Dokumen ${lot.lot_code}`}>
            Dokumen <ChevronDown className="size-3.5" aria-hidden />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          {holds.map((decision) => (
            <DropdownMenuItem key={decision.slug} disabled={isPending} onSelect={() => void print(() => renderBaHoldPrint({ incoming, item, lot, hold: decision }))}>
              <FileText aria-hidden /> Unduh BA {decision.ba_number}{decision.reversed && " (Dibatalkan)"}
            </DropdownMenuItem>
          ))}
          {canUpload && <DropdownMenuItem onSelect={() => setUploading(hold)}><Upload aria-hidden /> Unggah BA</DropdownMenuItem>}
        </DropdownMenuContent>
      </DropdownMenu>
      {uploading && <DecisionBaUploadDialog hold={baHoldOf({ item, lot }, uploading)} onClose={() => setUploading(undefined)} />}
    </>
  );
}

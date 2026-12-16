import { useState } from "react";
import { Printer, RotateCcw } from "lucide-react";
import type { ResponseQCPenyerahanDTO } from "@erp/shared/qc/penyerahan/penyerahan.schema";
import { Button } from "@/components/ui/button";
import { usePermissions } from "@/features/auth/use.permissions";
import { PERMISSIONS } from "@/shared/permissions";
import { useActionLotPrint } from "@/features/qc/incoming/use.lot-print";
import { renderPenyerahanPrint } from "../penyerahan-print";
import type { PenyerahanReverse } from "../use.penyerahan";
import { ReverseDialog } from "./reverse-dialog";

type PenyerahanActionsProps = { document: ResponseQCPenyerahanDTO; reverse: PenyerahanReverse };

/** "Cetak" for every reader, and "Batalkan Penyerahan" once for Kepala QC (BR18, BR19). */
export function PenyerahanActions({ document, reverse }: PenyerahanActionsProps) {
  const { has } = usePermissions();
  const { print, isPending } = useActionLotPrint();
  const [asking, setAsking] = useState(false);
  // A saved reversal whose refresh still runs or failed cannot start again. An unknown one opens its own attempt.
  const canReverse = has(PERMISSIONS.qc.penyerahanReverse) && (reverse.uncertain || (document.status === "RECEIVED" && reverse.saved === null));
  return (
    <div className="flex flex-wrap gap-2">
      <Button type="button" variant="outline" size="sm" className="max-sm:h-11" disabled={isPending} onClick={() => void print(() => renderPenyerahanPrint(document))}>
        <Printer className="size-3.5" aria-hidden /> Cetak
      </Button>
      {canReverse && (
        <Button type="button" variant="destructive" size="sm" className="max-sm:h-11" onClick={() => setAsking(true)}>
          <RotateCcw className="size-3.5" aria-hidden /> Batalkan Penyerahan
        </Button>
      )}
      {asking && <ReverseDialog document={document} reverse={reverse} onClose={() => setAsking(false)} />}
    </div>
  );
}

import { useState } from "react";
import { PackageCheck, Printer, RotateCcw } from "lucide-react";
import type { ResponseQCPenyerahanDTO } from "@erp/shared/qc/penyerahan/penyerahan.schema";
import { Button } from "@/components/ui/button";
import { usePermissions } from "@/features/auth/use.permissions";
import { PERMISSIONS } from "@/shared/permissions";
import { useActionLotPrint } from "@/features/qc/incoming/use.lot-print";
import { renderPenyerahanPrint } from "../penyerahan-print";
import type { PenyerahanReceive, PenyerahanReverse } from "../use.penyerahan";
import { ReceiveDialog } from "./receive-dialog";
import { ReverseDialog } from "./reverse-dialog";

type PenyerahanActionsProps = { document: ResponseQCPenyerahanDTO; receive: PenyerahanReceive; reverse: PenyerahanReverse };

/** "Cetak" for every reader, "Terima" for the warehouse (final-decision BR39), and "Batalkan Penyerahan" for Kepala QC (BR18, BR19). */
export function PenyerahanActions({ document, receive, reverse }: PenyerahanActionsProps) {
  const { has } = usePermissions();
  const { print, isPending } = useActionLotPrint();
  const [asking, setAsking] = useState<"receive" | "reverse" | null>(null);
  const idle = receive.saved === null && reverse.saved === null;
  // The server says who can receive: it knows the sender and the warehouse of the reader.
  const canReceive = has(PERMISSIONS.qc.penyerahanReceive) && (receive.uncertain || (document.can_receive === true && idle && !reverse.uncertain));
  // A saved reversal whose refresh still runs or failed cannot start again. An unknown one opens its own attempt.
  const canReverse = has(PERMISSIONS.qc.penyerahanReverse) && (reverse.uncertain || ((document.status === "SENT" || document.status === "RECEIVED") && idle && !receive.uncertain));
  return (
    <div className="flex flex-wrap gap-2">
      {canReceive && (
        <Button type="button" variant="success" size="sm" className="max-sm:h-11" onClick={() => setAsking("receive")}>
          <PackageCheck className="size-3.5" aria-hidden /> Terima
        </Button>
      )}
      <Button type="button" variant="outline" size="sm" className="max-sm:h-11" disabled={isPending} onClick={() => void print(() => renderPenyerahanPrint(document))}>
        <Printer className="size-3.5" aria-hidden /> Cetak
      </Button>
      {canReverse && (
        <Button type="button" variant="destructive" size="sm" className="max-sm:h-11" onClick={() => setAsking("reverse")}>
          <RotateCcw className="size-3.5" aria-hidden /> Batalkan Penyerahan
        </Button>
      )}
      {asking === "receive" && <ReceiveDialog document={document} receive={receive} onClose={() => setAsking(null)} />}
      {asking === "reverse" && <ReverseDialog document={document} reverse={reverse} onClose={() => setAsking(null)} />}
    </div>
  );
}

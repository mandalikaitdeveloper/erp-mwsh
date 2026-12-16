import { useState } from "react";
import { Printer, RotateCcw } from "lucide-react";
import type { ResponseQCPenyerahanDTO } from "@erp/shared/qc/penyerahan/penyerahan.schema";
import { Button } from "@/components/ui/button";
import { usePermissions } from "@/features/auth/use.permissions";
import { PERMISSIONS } from "@/shared/permissions";
import { QCReasonDialog } from "../../components/qc-reason-dialog";
import { useActionLotPrint } from "../../incoming/use.lot-print";
import { renderPenyerahanPrint, returnedText } from "../penyerahan-print";
import { useActionPenyerahanReverse } from "../use.penyerahan";

/** "Cetak" for every reader, and "Batalkan Penyerahan" once for Kepala QC (BR18, BR19). */
export function PenyerahanActions({ document }: { document: ResponseQCPenyerahanDTO }) {
  const { has } = usePermissions();
  const { print, isPending } = useActionLotPrint();
  const reverse = useActionPenyerahanReverse(document.slug);
  const [asking, setAsking] = useState(false);
  const canReverse = document.status === "RECEIVED" && has(PERMISSIONS.qc.penyerahanReverse);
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
      <QCReasonDialog open={asking} onOpenChange={setAsking} icon={RotateCcw} title={`Batalkan Penyerahan ${document.handover_number}?`}
        description={`${returnedText(document)} kembali ke Gudang QC.`} confirmLabel="Batalkan Penyerahan" destructive
        onSubmit={(reason) => reverse({ expected_version: document.version, reason })} />
    </div>
  );
}

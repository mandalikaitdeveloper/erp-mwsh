import { Printer } from "lucide-react";
import type { ResponseQCIncomingDTO } from "@erp/shared/qc/incoming/incoming.schema";
import { Button } from "@/components/ui/button";
import { renderArrivalPrint } from "../prints/arrival-print";
import { useActionLotPrint, useCanPrintLot } from "../use.lot-print";

/** "Cetak Penerimaan Barang" (form FRM-QC-01): shown once Terima Fisik recorded a lot, with the lot print keys. */
export function ArrivalPrintButton({ incoming }: { incoming: ResponseQCIncomingDTO }) {
  const canPrint = useCanPrintLot(incoming);
  const { print, isPending } = useActionLotPrint();
  const arrived = (incoming.items ?? []).some((item) => item.lots.length > 0);
  if (!canPrint || !arrived) return null;
  return (
    <Button type="button" size="sm" variant="outline" className="max-sm:h-11" disabled={isPending} onClick={() => void print(() => renderArrivalPrint(incoming))}>
      <Printer className="mr-1.5 size-3.5" aria-hidden /> Cetak Penerimaan Barang
    </Button>
  );
}

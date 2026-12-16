import { ClipboardList } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { ResponseQCIncomingDTO } from "@erp/shared/qc/incoming/incoming.schema";
import { renderSpkPrint } from "../prints/spk-print";
import { useActionLotPrint, useCanPrintLot } from "../use.lot-print";

type LotSpkButtonProps = { incoming: ResponseQCIncomingDTO; lotSlug: string };

/** "Unduh SPK" beside the lot select of the count and decision dialogs (lot-release BR7). It only reads, so a running save does not lock it. */
export function LotSpkButton({ incoming, lotSlug }: LotSpkButtonProps) {
  const canPrint = useCanPrintLot(incoming);
  const { print, isPending } = useActionLotPrint();
  const source = (incoming.items ?? []).flatMap((item) => item.lots.map((lot) => ({ incoming, item, lot }))).find(({ lot }) => lot.slug === lotSlug);
  if (!canPrint || !source) return null;
  return (
    <Button type="button" variant="outline" size="sm" className="shrink-0 max-sm:h-11" disabled={isPending} onClick={() => void print(() => renderSpkPrint(source))}>
      <ClipboardList aria-hidden /> Unduh SPK
    </Button>
  );
}

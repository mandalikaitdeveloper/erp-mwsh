import { Download } from "lucide-react";
import { Button } from "@/components/ui/button";
import { openCountHold } from "../incoming-count-forms";
import { decisionContext } from "../incoming-decision-forms";
import { renderCountPrint } from "../prints/count-report-print";
import type { LotPrint } from "../prints/lot-document";
import { useBaHoldRender } from "../use.ba-hold-print";
import { useActionLotPrint, useCanPrintLot } from "../use.lot-print";
import { useHoldAction } from "./hold-action-provider";

/** "Unduh BA" beside the held step of a lot: the Berita Acara is the output of a Hold (final-decision BR7, BR13). */
export function HoldBaButton({ check, ...source }: LotPrint & { check: "count" | "quality" }) {
  const canPrint = useCanPrintLot(source.incoming);
  const { print, isPending } = useActionLotPrint();
  const renderBaHold = useBaHoldRender();
  const holdAction = useHoldAction();
  const count = check === "count" ? openCountHold(source.lot) : undefined;
  const hold = check === "quality" ? decisionContext(source.lot, source.item.rm.uom, source.lot.sampling_plan).hold : undefined;
  const held = count ?? hold;
  if (!canPrint || !held?.ba_number) return null;
  return (
    <Button type="button" variant="ghost" size="sm" className="max-sm:h-11" aria-label={`Unduh BA ${held.ba_number}`} disabled={isPending || holdAction.awaitsRead(held.slug, source.lot.version)}
      onClick={() => void print(() => count ? renderCountPrint({ ...source, count }) : renderBaHold({ ...source, hold: hold! }))}>
      <Download className="size-3.5" aria-hidden /> Unduh BA
    </Button>
  );
}

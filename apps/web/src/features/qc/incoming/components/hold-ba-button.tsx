import { Download } from "lucide-react";
import { Button } from "@/components/ui/button";
import { openCountHold } from "../incoming-count-forms";
import { decisionContext } from "../incoming-decision-forms";
import type { LotPrint } from "../prints/lot-document";
import { useActionBaPrint } from "../use.ba-hold-print";
import { useCanPrintLot } from "../use.lot-print";
import { useHoldAction } from "./hold-action-provider";

/** "Unduh BA" beside the held step of a lot: the Berita Acara is the output of a Hold (final-decision BR7, BR13). */
export function HoldBaButton({ check, ...source }: LotPrint & { check: "count" | "quality" }) {
  const canPrint = useCanPrintLot(source.incoming);
  const { printBa, isPending } = useActionBaPrint();
  const holdAction = useHoldAction();
  const count = check === "count" ? openCountHold(source.lot) : undefined;
  const hold = check === "quality" ? decisionContext(source.lot, source.item.unit.name, source.lot.sampling_plan).hold : undefined;
  const held = count ?? hold;
  if (!canPrint || !held?.ba_number) return null;
  return (
    <Button type="button" variant="ghost" size="sm" className="max-sm:h-11" aria-label={`Unduh BA ${held.ba_number}`} disabled={isPending || holdAction.isUnsettled(held.slug)}
      onClick={() => void printBa(source.incoming.slug, source.lot.slug, held.slug)}>
      <Download className="size-3.5" aria-hidden /> Unduh BA
    </Button>
  );
}

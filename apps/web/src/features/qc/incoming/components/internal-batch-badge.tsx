import { Badge } from "@/components/ui/badge";
import { INTERNAL_BATCH_MARK } from "../prints/lot-document";
import { INTERNAL_SJ_MARK } from "../../qc-format";

/** The muted mark beside an internal batch number: "Tanpa batch supplier" (final-decision BR60). */
export function InternalBatchBadge() {
  return <Badge variant="outline" className="text-muted-foreground">{INTERNAL_BATCH_MARK}</Badge>;
}

/** The muted mark beside an internal SJ number: "Nomor internal" (final-decision BR67). */
export function InternalSjBadge() {
  return <Badge variant="outline" className="text-muted-foreground">{INTERNAL_SJ_MARK}</Badge>;
}

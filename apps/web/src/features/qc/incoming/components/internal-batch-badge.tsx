import { Badge } from "@/components/ui/badge";
import { QCInternalSjBadge } from "@/features/qc/components/qc-ui";
import { INTERNAL_BATCH_MARK } from "../prints/lot-document";

/** The muted mark beside an internal batch number: "Tanpa batch supplier" (final-decision BR60). */
export function InternalBatchBadge() {
  return <Badge variant="outline" className="text-muted-foreground">{INTERNAL_BATCH_MARK}</Badge>;
}

/** The muted mark beside an internal SJ number: "Nomor internal" (final-decision BR67). */
export const InternalSjBadge = QCInternalSjBadge;

import type { RecommendationStageDTO } from "@erp/shared/forecast/sign-off/sign-off.schema";
import { StatusPill } from "@/components/ui/status-pill";
import { cn } from "@/lib/utils";
import { STAGE_LABELS } from "./unit-stage";

// DS-C08: neutral for the draft, information for the submitted unit, positive for the released unit.
const STAGE_CLASS: Record<RecommendationStageDTO, string> = {
    DRAFT: "border-border bg-muted text-muted-foreground",
    DIAJUKAN: "border-info/25 bg-info/10 text-info",
    DIRILIS: "border-success/25 bg-success/10 text-success",
};

/** The stage of a Recommendation unit: Draf, Diajukan, or Dirilis. */
export function StagePill({ stage, className }: { stage: RecommendationStageDTO; className?: string }) {
    return <StatusPill className={cn(STAGE_CLASS[stage], className)}>{STAGE_LABELS[stage]}</StatusPill>;
}

import type { RecommendationApprovalStageDTO } from "@erp/shared/forecast/recommendation/recommendation.schema";
import { APPROVAL_STAGE_LABELS } from "@/components/signature/unit-stage";
import { StatusPill } from "@/components/ui/status-pill";
import { cn } from "@/lib/utils";

// DS-C08: neutral for the draft, information while it waits, warning when it needs a revision, positive when it is approved.
const STAGE_CLASS: Record<RecommendationApprovalStageDTO, string> = {
    DRAFT: "border-border bg-muted text-muted-foreground",
    WAITING_APPROVAL: "border-info/25 bg-info/10 text-info",
    REVISION_REQUIRED: "border-warning/25 bg-warning/10 text-warning",
    APPROVED: "border-success/25 bg-success/10 text-success",
    CONFIRMED_EMPTY: "border-border bg-muted text-foreground",
};

/** The stage of a unit of the new flow (BR4). */
export function RecommendationStagePill({ stage, responsive }: { responsive?: boolean; stage: RecommendationApprovalStageDTO }) {
    return <StatusPill className={cn(STAGE_CLASS[stage])}>{responsive && stage === "WAITING_APPROVAL" ? "Menunggu Persetujuan" : APPROVAL_STAGE_LABELS[stage]}</StatusPill>;
}

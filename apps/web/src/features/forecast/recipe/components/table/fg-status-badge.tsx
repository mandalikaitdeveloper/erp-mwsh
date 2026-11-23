import { StatusPill } from "@/components/ui/status-pill";
import { FG_STATUS_LABEL } from "@/features/inventory/fg/fg.labels";
import type { ResponseFGRecipeDTO } from "@erp/shared/forecast/recipe/recipe.schema";

/** Marks a discontinued FG in the Nama FG cell. An absent status shows nothing. */
export function FgDiscontinueBadge({ status }: { status: ResponseFGRecipeDTO["fg_status"] }) {
    if (status !== "DISCONTINUE") return null;
    return (
        <StatusPill className="border-destructive/25 bg-destructive/10 text-destructive">
            {FG_STATUS_LABEL.DISCONTINUE}
        </StatusPill>
    );
}

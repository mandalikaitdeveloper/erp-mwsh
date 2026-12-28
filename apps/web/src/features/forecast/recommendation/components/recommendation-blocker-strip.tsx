import type { RecommendationBlockerDTO } from "@erp/shared/forecast/recommendation/recommendation.schema";
import { BlockerStrip } from "@/components/ui/blocker-strip";
import { BLOCKER_ACTION_TEXT, blockerLines, itemRowLine, ownersText } from "./blocker-text";

interface RecommendationBlockerStripProps {
    blockers: readonly RecommendationBlockerDTO[];
    /** The reason of the latest reject while the unit is REVISION_REQUIRED (`reject_note` of the unit read). */
    rejectNote: string | null;
}

/**
 * The one Alert of the unit panel for its blocking state (ui.md:34, BR24): every cause with its owners and its action,
 * the item rows of a list cause, and the POs of a PO cause. A unit with no blocker shows nothing. The strip itself is the
 * shared `BlockerStrip`; this wrapper maps the Recommendation codes to text.
 */
export function RecommendationBlockerStrip({ blockers, rejectNote }: RecommendationBlockerStripProps) {
    return (
        <BlockerStrip
            items={blockers.map((blocker, index) => ({
                key: `${blocker.cause}-${index}`,
                lines: blockerLines(blocker, rejectNote),
                details: (blocker.rows ?? []).map(itemRowLine),
                owners: ownersText(blocker.owners),
                action: BLOCKER_ACTION_TEXT[blocker.action],
            }))}
        />
    );
}

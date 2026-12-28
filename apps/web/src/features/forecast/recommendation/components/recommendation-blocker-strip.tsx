import { Info } from "lucide-react";
import type { RecommendationBlockerDTO } from "@erp/shared/forecast/recommendation/recommendation.schema";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { BLOCKER_ACTION_TEXT, blockerLines, itemRowLine, ownersText } from "./blocker-text";

interface RecommendationBlockerStripProps {
    blockers: readonly RecommendationBlockerDTO[];
    /** The reason of the latest reject while the unit is REVISION_REQUIRED (`reject_note` of the unit read). */
    rejectNote: string | null;
}

/**
 * The one Alert of the unit panel for its blocking state (ui.md:34, BR24): every cause with its owners and its action,
 * the item rows of a list cause, and the POs of a PO cause. A unit with no blocker shows nothing.
 */
export function RecommendationBlockerStrip({ blockers, rejectNote }: RecommendationBlockerStripProps) {
    if (blockers.length === 0) return null;
    return (
        <Alert>
            <Info aria-hidden />
            <AlertDescription>
                <ul className="flex flex-col gap-2">
                    {blockers.map((blocker, index) => (
                        <li key={`${blocker.cause}-${index}`} className="flex flex-col gap-0.5">
                            {blockerLines(blocker, rejectNote).map((line, lineIndex) => (
                                <span key={`${lineIndex}-${line}`} className="font-medium text-foreground">{line}</span>
                            ))}
                            {(blocker.rows ?? []).map((row) => (
                                <span key={row.item_id} className="text-muted-foreground">{itemRowLine(row)}</span>
                            ))}
                            <span className="text-muted-foreground">
                                Pemilik: {ownersText(blocker.owners)}. Aksi: {BLOCKER_ACTION_TEXT[blocker.action]}.
                            </span>
                        </li>
                    ))}
                </ul>
            </AlertDescription>
        </Alert>
    );
}

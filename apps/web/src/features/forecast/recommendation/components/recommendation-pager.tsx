import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";

/**
 * The page of a panel sub-table can pass its last page when rows leave (a deleted Draft PO on page 2 of 21 rows). The page then
 * goes back to the last valid one, and `pastEnd` tells the tab to wait instead of drawing "no rows" (FU04, T61 r1 R1-R1-F14).
 */
export function useLastValidPage(page: number, total: number | undefined, take: number, setPage: (page: number) => void): { pastEnd: boolean } {
    const lastPage = Math.max(1, Math.ceil((total ?? 0) / take));
    const pastEnd = total !== undefined && page > lastPage;
    // The state of this component moves during the render, not through an effect (FT05, R1-R2-F6): React renders again at once.
    if (pastEnd) setPage(lastPage);
    return { pastEnd };
}

interface RecommendationPagerProps {
    page: number;
    take: number;
    total: number;
    compact?: boolean;
    onPageChange: (page: number) => void;
}

/** Previous and next page of a panel sub-table. The page lives in component state, not in the URL (ui.md:39). */
export function RecommendationPager({ page, take, total, onPageChange, compact }: RecommendationPagerProps) {
    const pages = Math.max(1, Math.ceil(total / take));
    if (pages <= 1) return null;
    return (
        <div className="flex items-center justify-end gap-2 pt-2">
            <span className="text-xs text-muted-foreground">Halaman {page} dari {pages}</span>
            <Button type="button" variant="outline" size="sm" aria-label="Sebelumnya" className={compact ? "max-sm:size-11" : undefined}
                disabled={page <= 1} onClick={() => onPageChange(page - 1)}>
                {compact && <ChevronLeft className="sm:hidden" />}<span className={compact ? "max-sm:hidden" : undefined}>Sebelumnya</span>
            </Button>
            <Button type="button" variant="outline" size="sm" aria-label="Berikutnya" className={compact ? "max-sm:size-11" : undefined}
                disabled={page >= pages} onClick={() => onPageChange(page + 1)}>
                {compact && <ChevronRight className="sm:hidden" />}<span className={compact ? "max-sm:hidden" : undefined}>Berikutnya</span>
            </Button>
        </div>
    );
}

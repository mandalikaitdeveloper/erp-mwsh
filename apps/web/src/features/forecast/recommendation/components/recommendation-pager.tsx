import { Button } from "@/components/ui/button";

interface RecommendationPagerProps {
    page: number;
    take: number;
    total: number;
    onPageChange: (page: number) => void;
}

/** Previous and next page of a panel sub-table. The page lives in component state, not in the URL (ui.md:39). */
export function RecommendationPager({ page, take, total, onPageChange }: RecommendationPagerProps) {
    const pages = Math.max(1, Math.ceil(total / take));
    if (pages <= 1) return null;
    return (
        <div className="flex items-center justify-end gap-2 pt-2">
            <span className="text-xs text-muted-foreground">Halaman {page} dari {pages}</span>
            <Button type="button" variant="outline" size="sm" disabled={page <= 1} onClick={() => onPageChange(page - 1)}>Sebelumnya</Button>
            <Button type="button" variant="outline" size="sm" disabled={page >= pages} onClick={() => onPageChange(page + 1)}>Berikutnya</Button>
        </div>
    );
}

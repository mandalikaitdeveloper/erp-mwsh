import { ChevronLeft, ChevronRight } from "lucide-react";
import { TrackingIconButton } from "./tracking-icon-button";

export type TrackingPagerProps = {
    page: number;
    totalPages: number;
    onPageChange: (page: number) => void;
    /** Accessible names. Each pager says which list it pages. */
    previousLabel: string;
    nextLabel: string;
};

export function TrackingPager({ page, totalPages, onPageChange, previousLabel, nextLabel }: TrackingPagerProps) {
    return (
        <div className="flex items-center justify-between gap-3">
            <span className="text-xs text-muted-foreground tabular-nums">Halaman {page} dari {totalPages}</span>
            <div className="flex items-center gap-1.5">
                <TrackingIconButton label={previousLabel} size="sm" disabled={page <= 1} onClick={() => onPageChange(page - 1)}><ChevronLeft className="size-4" /></TrackingIconButton>
                <TrackingIconButton label={nextLabel} size="sm" disabled={page >= totalPages} onClick={() => onPageChange(page + 1)}><ChevronRight className="size-4" /></TrackingIconButton>
            </div>
        </div>
    );
}

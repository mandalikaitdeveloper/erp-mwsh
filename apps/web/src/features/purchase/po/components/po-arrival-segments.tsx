import { useId, useState } from "react";
import { ChevronDown } from "lucide-react";
import type { PurchaseOrderArrivalSegmentsDTO } from "@erp/shared/purchase/po/po.schema";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { ArrivalEstimate } from "../po-arrival-estimate";
import { ARRIVAL_BASIS_LABELS, arrivalBasisText, arrivalSegmentRows, arrivalTotalText } from "../po-arrival-segment-text";
import { poDetailDate } from "../po-detail-date";

const arrivalDate = (date: ArrivalEstimate["date"]): string => date ? poDetailDate(date) : "—";
const itemStripName = (itemName: string): string => `Tahapan estimasi tiba ${itemName}`;

/** BR12: the strip of each item is closed at first and opens per item. The state belongs to one table. */
export function useArrivalStrips() {
    const baseId = useId();
    const [openSlugs, setOpenSlugs] = useState<ReadonlySet<string>>(() => new Set());
    return {
        isOpen: (slug: string): boolean => openSlugs.has(slug),
        /** One id per rendered copy of a strip. */
        idOf: (slug: string, copy: "card" | "row"): string => `${baseId}${slug}-${copy}`,
        toggle: (slug: string): void => setOpenSlugs((current) => {
            const next = new Set(current);
            if (!next.delete(slug)) next.add(slug);
            return next;
        }),
    };
}

/** The `Estimasi Tiba` date of one item line and its basis (BR11). */
export function PurchaseOrderArrivalDate({ estimate }: { estimate: ArrivalEstimate }) {
    const basis = arrivalBasisText(estimate.basis, estimate.days);
    return <>
        <span className="whitespace-nowrap">{arrivalDate(estimate.date)}</span>
        {basis !== null && <span className="block whitespace-nowrap text-xs font-normal text-muted-foreground">{basis}</span>}
    </>;
}

export function PurchaseOrderArrivalToggle({ itemName, open, controls, onToggle }: { itemName: string; open: boolean; controls: string; onToggle: () => void }) {
    return (
        <Button type="button" variant="ghost" size="sm" aria-label={itemStripName(itemName)} aria-expanded={open} aria-controls={open ? controls : undefined}
            className="h-9 gap-1 px-0 font-sans text-xs text-primary hover:bg-transparent hover:underline" onClick={onToggle}>
            Tahapan <ChevronDown aria-hidden className={open ? "rotate-180" : ""} />
        </Button>
    );
}

/** The segment strip of one item line (ui.md → PO detail): a list of five rows below `md`, one band with the total at the end from `md` up. */
export function PurchaseOrderArrivalSegments({ id, segments, estimate, itemName }: {
    id: string; segments: PurchaseOrderArrivalSegmentsDTO; estimate: ArrivalEstimate; itemName: string;
}) {
    const { basis, comparison } = estimate;
    return (
        <div id={id} role="group" aria-label={itemStripName(itemName)}
            className="rounded-md bg-muted/30 text-left font-sans text-sm font-normal tabular-nums">
            <div className="divide-y divide-border md:flex md:items-stretch md:divide-x md:divide-y-0">
                {arrivalSegmentRows(segments).map((row) => (
                    <div key={row.key} className="flex min-w-0 items-start justify-between gap-2 p-2 [overflow-wrap:anywhere] md:block md:flex-1">
                        <div className="text-xs text-muted-foreground">{row.label}</div>
                        <div className="min-w-0 max-md:text-right">
                            <div className={cn("font-bold text-foreground", row.source !== null && "max-md:inline")}>{row.days}</div>
                            {row.source !== null && <div className="text-xs text-muted-foreground max-md:inline max-md:before:content-['_·_']">{row.source}</div>}
                            {row.note !== null && <div className="text-xs text-muted-foreground">{row.note}</div>}
                        </div>
                    </div>
                ))}
                <div className="flex min-w-0 flex-wrap items-baseline justify-between gap-x-2 p-2 md:block md:flex-1">
                    <div className="font-bold text-foreground">{arrivalTotalText(estimate.days)}</div>
                    {basis !== null && <div className="text-xs text-muted-foreground">{`${ARRIVAL_BASIS_LABELS[basis]} · ${arrivalDate(estimate.date)}`}</div>}
                </div>
            </div>
            {comparison !== null && (
                <p className="border-t border-border px-2 py-1 text-xs text-muted-foreground">
                    {`Pembanding LT global: ${comparison.days} hari · ${arrivalDate(comparison.date)}`}
                </p>
            )}
        </div>
    );
}

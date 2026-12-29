import { CalendarDays, ChevronDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { formatSignOffPeriod } from "@/lib/utils/print-signature";
import type { ApproveMonth } from "./recommendation-approve-dialog";
import { recommendationKeys, type RecommendationUnitsSheetQuery } from "../recommendation.queries";
import type { QueryKey } from "@tanstack/react-query";

export const monthKey = ({ month, year }: ApproveMonth): string => `${year}-${month}`;

/** The month keys of a cached Sheet read, or an empty list when the key is not a Sheet read. */
export function readMonthKeys(queryKey: QueryKey): string[] {
    const query = queryKey[2];
    if (typeof query !== "object" || query === null || !("months" in query) || !Array.isArray(query.months)) return [];
    return query.months.flatMap((month: unknown) =>
        typeof month === "object" && month !== null && "month" in month && "year" in month && typeof month.month === "number" && typeof month.year === "number"
            ? [monthKey({ month: month.month, year: month.year })]
            : []);
}
/** The text of the key of one Sheet read: two reads are the same when it is the same. */
export const unitsKeyText = (read: RecommendationUnitsSheetQuery): string => JSON.stringify(recommendationKeys.units(read));

/** The filter "Bulan": up to 12 months, never fewer than one. The selection of rows stays when the months change (ui.md → Screen design decisions). */
export function MonthFilter({ compact, options, months, onChange }: { compact?: boolean; options: ApproveMonth[]; months: ApproveMonth[]; onChange: (months: ApproveMonth[]) => void }) {
    const label = months.map(({ month, year }) => formatSignOffPeriod(month, year)).join(", ");
    const chosen = new Set(months.map(monthKey));
    const toggle = (option: ApproveMonth, checked: boolean) => {
        const next = options.filter((candidate) => (monthKey(candidate) === monthKey(option) ? checked : chosen.has(monthKey(candidate))));
        if (next.length > 0) onChange(next);
    };
    return (
        <Popover>
            <PopoverTrigger asChild>
                <Button type="button" variant="outline" size="sm" className={compact ? "h-11 self-start text-xs text-primary sm:h-9" : "self-start"} aria-label={compact ? `Bulan: ${label}` : undefined}>
                    {compact ? <><CalendarDays/>{months.length > 1 ? `${months.length} bulan dipilih` : label}<ChevronDown/></> : `Bulan: ${label}`}
                </Button>
            </PopoverTrigger>
            <PopoverContent align="start" aria-label="Pilih bulan" className={compact ? "grid max-h-[var(--radix-popover-content-available-height)] w-64 gap-2 overflow-auto" : "grid w-64 gap-2"}>
                {options.map((option) => {
                    const id = `sheet-month-${monthKey(option)}`;
                    return (
                        <div key={id} className="flex items-center gap-2">
                            <Checkbox id={id} checked={chosen.has(monthKey(option))} disabled={chosen.has(monthKey(option)) && chosen.size === 1} onCheckedChange={(next) => toggle(option, next === true)} />
                            <Label htmlFor={id} className={compact ? "min-h-11 flex-1 text-sm font-normal" : "text-sm font-normal"}>{formatSignOffPeriod(option.month, option.year)}</Label>
                        </div>
                    );
                })}
            </PopoverContent>
        </Popover>
    );
}

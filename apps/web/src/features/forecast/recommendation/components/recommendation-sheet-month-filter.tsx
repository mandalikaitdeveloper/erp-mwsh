import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { formatSignOffPeriod } from "@/lib/utils/print-signature";
import type { ApproveMonth } from "./recommendation-approve-dialog";

export const monthKey = ({ month, year }: ApproveMonth): string => `${year}-${month}`;

/** The filter "Bulan": up to 12 months, never fewer than one. The selection of rows stays when the months change (ui.md → Screen design decisions). */
export function MonthFilter({ options, months, onChange }: { options: ApproveMonth[]; months: ApproveMonth[]; onChange: (months: ApproveMonth[]) => void }) {
    const chosen = new Set(months.map(monthKey));
    const toggle = (option: ApproveMonth, checked: boolean) => {
        const next = options.filter((candidate) => (monthKey(candidate) === monthKey(option) ? checked : chosen.has(monthKey(candidate))));
        if (next.length > 0) onChange(next);
    };
    return (
        <Popover>
            <PopoverTrigger asChild>
                <Button type="button" variant="outline" size="sm" className="self-start">
                    Bulan: {months.map(({ month, year }) => formatSignOffPeriod(month, year)).join(", ")}
                </Button>
            </PopoverTrigger>
            <PopoverContent align="start" aria-label="Pilih bulan" className="grid w-64 gap-2">
                {options.map((option) => {
                    const id = `sheet-month-${monthKey(option)}`;
                    return (
                        <div key={id} className="flex items-center gap-2">
                            <Checkbox id={id} checked={chosen.has(monthKey(option))} disabled={chosen.has(monthKey(option)) && chosen.size === 1} onCheckedChange={(next) => toggle(option, next === true)} />
                            <Label htmlFor={id} className="text-sm font-normal">{formatSignOffPeriod(option.month, option.year)}</Label>
                        </div>
                    );
                })}
            </PopoverContent>
        </Popover>
    );
}

import type {
    ResponseRecommendationPurchaseEstimateOptionDTO,
} from "@erp/shared/forecast/recommendation/recommendation.schema";
import { MonthPicker } from "@/components/ui/form/month-picker";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { PurchaseEstimateSearch } from "../purchase-estimate.search";

// The filter row of the report (ui.md U2, U4, U5): Bulan and Unit. A change applies at once; both always hold a value.

type UnitOption = ResponseRecommendationPurchaseEstimateOptionDTO;

const GROUPS: readonly { kind: UnitOption["kind_group"]; label: string }[] = [
    { kind: "RM_GROUP", label: "Rekomendasi RM" },
    { kind: "PRODEV", label: "Prodev" },
    { kind: "DISCONTINUE", label: "Discontinue" },
];

const optionValue = (unit: Pick<PurchaseEstimateSearch, "kind" | "key">): string => `${unit.kind}::${unit.key}`;

/**
 * The options when no read answered yet (a 404 of a deep link, a failed first read): the fixed units, so the user can still
 * pick another unit. A Prodev Projection has no fixed option; the next successful read brings the real list.
 */
const FIXED_RM_GROUPS: readonly (readonly [key: string, label: string])[] = [
    ["FFO", "FFO"], ["FP_IMPORT", "FP Import"], ["FP_LOCAL", "FP Local"], ["TESTER", "Kertas Tester"],
];

export const fallbackUnitOptions = ({ month, year }: Pick<PurchaseEstimateSearch, "month" | "year">): UnitOption[] => [
    ...FIXED_RM_GROUPS.map(([key, label]): UnitOption => ({ unit: { kind: "RM_GROUP", key, month, year }, label, kind_group: "RM_GROUP" })),
    { unit: { kind: "DISCONTINUE", key: "DISCONTINUE", month, year }, label: "Discontinue", kind_group: "DISCONTINUE" },
];

export function PurchaseEstimateFilters({ search, options, onChange }: {
    search: PurchaseEstimateSearch;
    options: readonly UnitOption[];
    onChange: (next: PurchaseEstimateSearch) => void;
}) {
    const selected = optionValue(search);
    // The trigger shows this label only: Radix would otherwise join the text of every item (placeholder when none matches).
    const selectedLabel = options.find((item) => optionValue(item.unit) === selected)?.label ?? "Pilih Unit";
    return (
        <div className="flex flex-col gap-3 rounded-md border border-border bg-muted/50 p-4 md:flex-row md:items-end">
            <div className="flex flex-col gap-1.5">
                <Label className="text-[10px] font-extrabold uppercase text-muted-foreground">Bulan</Label>
                <MonthPicker
                    className="md:w-48"
                    value={{ month: search.month, year: search.year }}
                    onChange={({ month, year }) => onChange({ ...search, month, year })}
                />
            </div>
            <div className="flex flex-col gap-1.5">
                <Label className="text-[10px] font-extrabold uppercase text-muted-foreground">Unit</Label>
                <Select
                    value={selected}
                    onValueChange={(value) => {
                        const option = options.find((item) => optionValue(item.unit) === value);
                        if (option && value !== selected) onChange({ ...search, kind: option.unit.kind, key: option.unit.key });
                    }}
                >
                    <SelectTrigger aria-label="Unit" className="h-9 w-full bg-card text-xs md:w-64"><SelectValue placeholder="Pilih Unit">{selectedLabel}</SelectValue></SelectTrigger>
                    <SelectContent>
                        {GROUPS.map((group) => {
                            const inGroup = options.filter((item) => item.kind_group === group.kind);
                            if (inGroup.length === 0) return null;
                            return (
                                <SelectGroup key={group.kind}>
                                    <SelectLabel>{group.label}</SelectLabel>
                                    {inGroup.map((item) => <SelectItem key={optionValue(item.unit)} value={optionValue(item.unit)}>{item.label}</SelectItem>)}
                                </SelectGroup>
                            );
                        })}
                    </SelectContent>
                </Select>
            </div>
        </div>
    );
}

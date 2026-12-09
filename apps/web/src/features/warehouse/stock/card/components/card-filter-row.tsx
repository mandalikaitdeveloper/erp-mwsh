import type { ReactNode } from "react";
import { MonthRangePicker } from "@/components/ui/form/month-range-picker";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { currentPeriodMonth } from "@erp/shared/lib/period-month";
import { ItemFGStockCondition, StockCondition, StockConditionEnumSchema, type StockConditionDTO } from "@erp/shared/enums";
import type { ResponseItemStockCardDTO } from "@erp/shared/warehouse/stock/stock/stock.schema";
import { useMonthRangeDraft } from "@/features/warehouse/stock/stock/use.month-range";
import type { ItemStockCardSearch } from "../card-state";

type Location = ResponseItemStockCardDTO["locations"][number];

// Every stock condition is offered, for FG and RM items. The FG item conditions come first (GOOD, REJECT, Return), then the rest (HOLD).
// A condition with no movement shows the empty state of the card.
const CONDITION_OPTIONS = [...ItemFGStockCondition, ...StockCondition.filter((condition) => !ItemFGStockCondition.some((fg) => fg === condition))];
// Return shows as "Return" (ui.md, S7e field terms). The other options keep their code.
const conditionLabel = (condition: StockConditionDTO) => condition === "RETURN" ? "Return" : condition;

function FilterField({ label, children }: { label: string; children: ReactNode }) {
    return (
        <div className="flex flex-col gap-1.5">
            <span className="text-xs font-semibold text-muted-foreground">{label}</span>
            {children}
        </div>
    );
}

interface CardFilterRowProps {
    search: ItemStockCardSearch;
    /** The live Warehouses with a balance row of the item, by name. Empty while they load. */
    locations: readonly Location[];
    /** The Warehouse of the read. Undefined while it loads, or when the URL names a Warehouse that answered 404. */
    location: Location | null | undefined;
    /** True while the first read waits: the Warehouse choice stays closed. */
    loading?: boolean;
    /** Writes a patch of the URL. A change returns the page to 1 (`applyCardSearchPatch`). */
    onPatch: (patch: Partial<ItemStockCardSearch>) => void;
}

/**
 * The filter row of the Kartu Stok (ui.md → Kartu Stok filter row): "Gudang", "Kondisi", and the month range. Every
 * control applies at once and lives in the URL (DS-G01). Each control keeps its own width, so none leaves the card (L388).
 */
export function CardFilterRow({ search, locations, location, loading = false, onPatch }: CardFilterRowProps) {
    const { range: shown, error: rangeError, pick: pickRange } = useMonthRangeDraft(search, onPatch);

    const pickCondition = (value: string) => {
        const parsed = StockConditionEnumSchema.safeParse(value);
        if (parsed.success) onPatch({ stock_condition: parsed.data });
    };

    return (
        <div role="group" aria-label="Filter Kartu Stok" className="flex flex-wrap items-end gap-2">
            <FilterField label="Gudang">
                <Select value={location?.slug ?? ""} disabled={loading || locations.length === 0} onValueChange={(value) => onPatch({ location_slug: value })}>
                    <SelectTrigger aria-label="Gudang" className="h-9 w-full bg-card sm:w-56">
                        <SelectValue placeholder={loading ? "Memuat..." : "Pilih Gudang"} />
                    </SelectTrigger>
                    <SelectContent>
                        {locations.map((item) => (
                            <SelectItem key={item.slug} value={item.slug}>{item.name}</SelectItem>
                        ))}
                    </SelectContent>
                </Select>
            </FilterField>
            <FilterField label="Kondisi">
                <Select value={search.stock_condition} onValueChange={pickCondition}>
                    <SelectTrigger aria-label="Kondisi" className="h-9 w-full bg-card sm:w-36">
                        <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                        {CONDITION_OPTIONS.map((condition) => (
                            <SelectItem key={condition} value={condition}>{conditionLabel(condition)}</SelectItem>
                        ))}
                    </SelectContent>
                </Select>
            </FilterField>
            {/* The picker has its own fixed width and shows the range. It offers no year after the current one: a later month holds no movement. */}
            <MonthRangePicker from={shown.from} to={shown.to} maxYear={Number(currentPeriodMonth().slice(0, 4))} onChange={pickRange} />
            {rangeError && <p role="alert" className="w-full text-xs text-destructive">{rangeError}</p>}
        </div>
    );
}

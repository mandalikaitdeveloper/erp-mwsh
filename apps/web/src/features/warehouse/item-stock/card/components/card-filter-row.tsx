import { useState, type ReactNode } from "react";
import { MonthRangePicker } from "@/components/ui/form/month-range-picker";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { currentPeriodMonth } from "@erp/shared/lib/period-month";
import { StockConditionEnumSchema } from "@erp/shared/enums";
import type { ResponseItemStockCardDTO } from "@erp/shared/warehouse/item-stock/stock/stock.schema";
import { monthRangeOf, rangeLimitMessageOf } from "../../stock/stock-state";
import type { ItemStockCardSearch } from "../card-state";

type Location = ResponseItemStockCardDTO["locations"][number];
type Condition = ItemStockCardSearch["stock_condition"];
type MonthRange = { from: string; to: string };

// HOLD is a stock condition, but the card offers it only when the URL already holds it (ui.md → Kartu Stok filter row).
const BASE_CONDITIONS: readonly Condition[] = ["GOOD", "REJECT"];

function conditionOptionsOf(current: Condition): readonly Condition[] {
    return current === "HOLD" ? ["GOOD", "HOLD", "REJECT"] : BASE_CONDITIONS;
}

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
    // A pick that makes the range longer than the maximum is refused at its field. The URL keeps the last valid range;
    // the picker shows the pick, so the next click can fix it (DS-M02). A reset returns to the default month.
    const [draft, setDraft] = useState<MonthRange>();
    const [rangeError, setRangeError] = useState<string>();
    const applied = monthRangeOf(search);
    const shown = draft ?? { from: applied.period_month, to: applied.period_month_to };
    const pickRange = (value: { from?: string; to?: string }) => {
        const { from, to } = value;
        if (!from || !to) {
            setDraft(undefined);
            setRangeError(undefined);
            onPatch({ period_month: undefined, period_month_to: undefined });
            return;
        }
        const message = rangeLimitMessageOf(from, to);
        setRangeError(message);
        setDraft(message ? { from, to } : undefined);
        if (!message) onPatch({ period_month: from, period_month_to: to });
    };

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
                        {conditionOptionsOf(search.stock_condition).map((condition) => (
                            <SelectItem key={condition} value={condition}>{condition}</SelectItem>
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

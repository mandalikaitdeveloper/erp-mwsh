import { useState, type ReactNode } from "react";
import { Search, SlidersHorizontal, X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from "@/components/ui/input-group";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import type { ResponseItemStockLocationsDTO } from "@erp/shared/warehouse/item-stock/stock/stock.schema";
import type { ItemStockType } from "../stock.service";
import { countStockFilters, stockFilterResetPatch, type ItemStockSearch } from "../stock-state";

const ALL = "ALL";
const CONDITION_OPTIONS = [{ value: "GOOD", label: "GOOD" }, { value: "REJECT", label: "REJECT" }, { value: "RETURN", label: "RETURN" }] as const;

type Location = ResponseItemStockLocationsDTO["locations"][number];
type DraftFilter = Pick<ItemStockSearch, "location_slug" | "stock_condition">;

const SEARCH_LABEL = "Cari SKU atau nama";

interface StockFilterRowProps {
    /** The text of the search box. It applies at once (DS-G01). */
    search: string;
    onSearchChange: (value: string) => void;
    /** The controls after the search box: the Filter button (Daftar) or the month range (Ringkasan). */
    children?: ReactNode;
}

/**
 * The filter row of Daftar and Ringkasan (ui.md → Screen design decisions, BR21), as the item list row
 * (`item-filter-row.tsx`): one wrapping row, the search box first at full width on a phone and `max-w-md` from `sm`,
 * then the controls, which keep their own width. A control never fills the row (L388).
 */
export function StockFilterRow({ search, onSearchChange, children }: StockFilterRowProps) {
    return (
        <div role="group" aria-label="Cari dan Filter Stok" className="flex flex-wrap items-center gap-2">
            <InputGroup className="w-full min-w-0 rounded-md bg-card shadow-none sm:max-w-md">
                <InputGroupAddon>
                    <Search aria-hidden="true" className="size-4 text-muted-foreground" />
                </InputGroupAddon>
                <InputGroupInput
                    placeholder={SEARCH_LABEL}
                    aria-label={SEARCH_LABEL}
                    value={search}
                    className="h-9 text-sm"
                    onChange={(event) => onSearchChange(event.target.value)}
                />
                {search && (
                    <InputGroupAddon align="inline-end">
                        <Tooltip>
                            <TooltipTrigger asChild>
                                <InputGroupButton size="icon-xs" aria-label="Kosongkan Pencarian" onClick={() => onSearchChange("")}>
                                    <X aria-hidden="true" className="size-4" />
                                </InputGroupButton>
                            </TooltipTrigger>
                            <TooltipContent>Kosongkan pencarian</TooltipContent>
                        </Tooltip>
                    </InputGroupAddon>
                )}
            </InputGroup>
            {children}
        </div>
    );
}

interface FilterFieldProps {
    label: string;
    children: ReactNode;
}

interface StockFilterDialogProps {
    type: ItemStockType;
    search: ItemStockSearch;
    locations: readonly Location[];
    onApply: (patch: Partial<ItemStockSearch>) => void;
}

function FilterField({ label, children }: FilterFieldProps) {
    return (
        <div className="flex flex-col gap-1.5">
            <span className="text-xs font-semibold text-muted-foreground">{label}</span>
            {children}
        </div>
    );
}

/** The Filter button of the stock list and its dialog. The draft changes only on Terapkan (BR1, AC63). */
export function StockFilterDialog({ type, search, locations, onApply }: StockFilterDialogProps) {
    const [open, setOpen] = useState(false);
    const [draft, setDraft] = useState<DraftFilter>({ location_slug: search.location_slug, stock_condition: search.stock_condition });
    const activeCount = countStockFilters(search);

    const handleOpenChange = (next: boolean) => {
        if (next) setDraft({ location_slug: search.location_slug, stock_condition: search.stock_condition });
        setOpen(next);
    };
    const apply = () => {
        onApply({ location_slug: draft.location_slug, stock_condition: draft.stock_condition, page: 1 });
        setOpen(false);
    };
    const reset = () => {
        onApply(stockFilterResetPatch());
        setOpen(false);
    };

    return (
        <Dialog open={open} onOpenChange={handleOpenChange}>
            <DialogTrigger asChild>
                <Button type="button" variant={activeCount > 0 ? "default" : "outline"} size="sm" className="h-9 font-bold">
                    <SlidersHorizontal aria-hidden="true" className="size-4" />
                    Filter
                    {activeCount > 0 && (
                        <>
                            {" "}
                            <Badge variant="secondary" className="h-5 min-w-5 px-1.5 text-[10px] font-black">{activeCount}</Badge>
                        </>
                    )}
                </Button>
            </DialogTrigger>
            <DialogContent className="sm:max-w-md">
                <DialogHeader>
                    <DialogTitle>Filter {type === "fg" ? "Stok Finish Goods" : "Stok Raw Material"}</DialogTitle>
                </DialogHeader>
                <div className="grid grid-cols-1 gap-4 py-4">
                    <FilterField label="Lokasi">
                        <Select
                            value={draft.location_slug ?? ALL}
                            onValueChange={(value) => setDraft((prev) => ({ ...prev, location_slug: value === ALL ? undefined : value }))}
                        >
                            <SelectTrigger aria-label="Lokasi" className="h-9 w-full bg-card">
                                <SelectValue placeholder="Semua Lokasi" />
                            </SelectTrigger>
                            <SelectContent>
                                <SelectItem value={ALL}>Semua Lokasi</SelectItem>
                                {locations.map((location) => (
                                    <SelectItem key={location.slug} value={location.slug}>{location.name}</SelectItem>
                                ))}
                            </SelectContent>
                        </Select>
                    </FilterField>
                    <FilterField label="Kondisi">
                        <Select
                            value={draft.stock_condition ?? ALL}
                            onValueChange={(value) => setDraft((prev) => ({
                                ...prev,
                                stock_condition: CONDITION_OPTIONS.find((option) => option.value === value)?.value,
                            }))}
                        >
                            <SelectTrigger aria-label="Kondisi" className="h-9 w-full bg-card">
                                <SelectValue placeholder="Semua Kondisi" />
                            </SelectTrigger>
                            <SelectContent>
                                <SelectItem value={ALL}>Semua Kondisi</SelectItem>
                                {CONDITION_OPTIONS.map((option) => (
                                    <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>
                                ))}
                            </SelectContent>
                        </Select>
                    </FilterField>
                </div>
                <DialogFooter className="flex flex-row items-center justify-between gap-2 border-t pt-4 sm:justify-between">
                    {activeCount > 0 ? (
                        <Button variant="ghost" size="sm" onClick={reset}>Reset Semua</Button>
                    ) : <span />}
                    <div className="flex items-center gap-2">
                        <Button variant="ghost" size="sm" onClick={() => setOpen(false)}>Batal</Button>
                        <Button size="sm" onClick={apply}>Terapkan</Button>
                    </div>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}

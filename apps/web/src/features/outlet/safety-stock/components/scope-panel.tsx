import { useDebouncedUrlInput } from "@/shared/hooks";
import { Search, SlidersHorizontal, FilterX, ChevronDown } from "lucide-react";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Badge } from "@/components/ui/badge";
import { StatusPill } from "@/components/ui/status-pill";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { MonthPicker } from "@/components/ui/form/month-picker";
import { SelectFilter } from "@/components/ui/form/select";
import { useFGCategorySelector } from "@/features/master/fg-category/use.fg-category-picker";
import { useOutletSelector } from "@/features/outlet/use.outlet-picker";
import { cn } from "@/lib/utils";
import type { QueryOutletSafetyStockDTO } from "@erp/shared/outlet/safety-stock/safety-stock.schema";
import type { FGStatusEnumDTO } from "@erp/shared/enums";
import { STATUS_LABEL, STATUS_OPTIONS, serviceLevelOptions } from "../format";
import { DEFAULT_SAFETY_STOCK_PREFS } from "../safety-stock-preferences";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";

type Props = {
    query: QueryOutletSafetyStockDTO;
    onChange: (patch: Partial<QueryOutletSafetyStockDTO>) => void;
    onReset: () => void;
    summary: boolean;
};

function TextFilter({
    id,
    label,
    value,
    placeholder,
    onCommit,
    disabled,
    max,
}: {
    id: string;
    label: string;
    value: string;
    placeholder?: string;
    onCommit: (next: string) => void;
    disabled?: boolean;
    max: number;
}) {
    const { value: draft, setValue: setDraft } = useDebouncedUrlInput(value, next => { if (next.trim() !== value) onCommit(next.trim()); });
    const commit = () => {
        if (draft.trim() !== value) onCommit(draft.trim());
    };
    return (
        <div>
            <Label htmlFor={id} className="text-[10px] font-extrabold uppercase text-muted-foreground">
                {label}
            </Label>
            <Input
                id={id}
                value={draft}
                placeholder={placeholder}
                maxLength={max}
                disabled={disabled}
                className="mt-1 h-9 bg-card text-xs font-medium shadow-none"
                onChange={(event) => setDraft(event.target.value)}
                onBlur={commit}
                onKeyDown={(event) => {
                    if (event.key === "Enter") commit();
                }}
            />
        </div>
    );
}

function SearchFilter({
    value,
    onCommit,
    summary,
}: {
    value: string;
    onCommit: (next: string) => void;
    summary: boolean;
}) {
    const { value: draft, setValue: setDraft } = useDebouncedUrlInput(value, next => { if (next.trim() !== value) onCommit(next.trim()); });
    const commit = () => {
        if (draft.trim() !== value) onCommit(draft.trim());
    };
    return (
        <div>
            <Label htmlFor="ss-search" className="text-[10px] font-extrabold uppercase text-muted-foreground">
                {summary ? "Cari produk FG" : "Cari outlet atau produk FG"}
            </Label>
            <InputGroup className="mt-1 bg-card shadow-none">
                <InputGroupAddon>
                    <Search className="size-4 text-muted-foreground" aria-hidden />
                </InputGroupAddon>
                <InputGroupInput
                    id="ss-search"
                    className="h-9 text-xs font-medium"
                    placeholder={summary ? "Nama atau kode FG..." : "Nama atau kode outlet / FG..."}
                    value={draft}
                    maxLength={100}
                    onChange={(event) => setDraft(event.target.value)}
                    onBlur={commit}
                    onKeyDown={(event) => {
                        if (event.key === "Enter") commit();
                    }}
                />
            </InputGroup>
        </div>
    );
}

export function SafetyStockScopePanel({ query, onChange, onReset, summary }: Props) {
    const categories = useFGCategorySelector({ take: 500 });
    const outlets = useOutletSelector({ take: 500, sortBy: "name", sortOrder: "asc" });
    const selectedCategories = query.category_slug ?? [];

    const hasActiveFilters = Boolean(
        query.search ||
        (!summary && query.outlet_code) ||
        query.product_code ||
        selectedCategories.length > 0 ||
        query.service_level !== DEFAULT_SAFETY_STOCK_PREFS.service_level ||
        !query.include_others ||
        query.status.length !== DEFAULT_SAFETY_STOCK_PREFS.status.length ||
        !DEFAULT_SAFETY_STOCK_PREFS.status.every((s) => query.status.includes(s)),
    );



    const toggleCategory = (slug: string, checked: boolean) => {
        const next = checked ? [...selectedCategories, slug] : selectedCategories.filter((item) => item !== slug);
        onChange({ category_slug: next.length ? next : undefined });
    };

    return (
        <section aria-label="Filter Safety Stock" className="flex flex-col gap-4 rounded-md border border-border bg-muted/50 p-4 shadow-none">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-center gap-2">
                    <SlidersHorizontal className="size-4 text-primary" aria-hidden />
                    <span className="text-xs font-bold uppercase tracking-wider text-foreground">
                        Filter & Parameter Simulasi
                    </span>
                    {hasActiveFilters && (
                        <Badge
                            variant="secondary"
                            className="rounded-full bg-primary/10 px-2 py-0.5 text-[9px] font-black uppercase tracking-widest text-primary border-transparent"
                        >
                            Filter Aktif
                        </Badge>
                    )}
                </div>
                {hasActiveFilters && (
                    <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="h-8 self-start px-2.5 text-xs font-medium text-muted-foreground hover:text-foreground sm:self-auto"
                        onClick={onReset}
                    >
                        <FilterX className="mr-1.5 size-3.5" aria-hidden />
                        Reset ke Default
                    </Button>
                )}
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                <SearchFilter
                    value={query.search ?? ""}
                    summary={summary}
                    onCommit={(next) => onChange({ search: next || undefined })}
                />

                <div>
                    <Label className="text-[10px] font-extrabold uppercase text-muted-foreground">
                        Periode
                    </Label>
                    <div className="mt-1">
                        <MonthPicker
                            value={{ month: query.month, year: query.year }}
                            onChange={({ month, year }) => {
                                if (year >= 2000 && year <= 2100) onChange({ year, month });
                            }}
                            className="h-9 bg-card text-xs font-medium shadow-none"
                        />
                    </div>
                </div>

                <div>
                    <Label htmlFor="ss-level" className="text-[10px] font-extrabold uppercase text-muted-foreground">
                        Target Layanan
                    </Label>
                    <div className="mt-1">
                        <Select
                            value={String(query.service_level)}
                            onValueChange={(value) => onChange({ service_level: Number(value) })}
                        >
                            <SelectTrigger id="ss-level" className="h-9 bg-card text-xs font-medium border-border shadow-none">
                                <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                                {serviceLevelOptions.map((option) => (
                                    <SelectItem key={option.value} value={option.value} className="text-xs">
                                        {option.label}
                                    </SelectItem>
                                ))}
                            </SelectContent>
                        </Select>
                    </div>
                </div>

                <div>
                    <Label className="text-[10px] font-extrabold uppercase text-muted-foreground">
                        Status FG
                    </Label>
                    <div className="mt-1">
                        <Select
                            value={query.status.length === STATUS_OPTIONS.length ? "all" : (query.status.length === 1 ? query.status[0] : "custom")}
                            onValueChange={(value) => {
                                if (value === "all") onChange({ status: STATUS_OPTIONS });
                                else if (value !== "custom") onChange({ status: [value as FGStatusEnumDTO] });
                            }}
                        >
                            <SelectTrigger className="h-9 w-full bg-card text-xs font-medium border-border shadow-none">
                                <SelectValue placeholder="Pilih status" />
                            </SelectTrigger>
                            <SelectContent>
                                <SelectItem value="all" className="text-xs font-medium">Semua Status</SelectItem>
                                {STATUS_OPTIONS.map((status) => (
                                    <SelectItem key={status} value={status} className="text-xs">
                                        <div className="flex items-center gap-2">
                                            <StatusPill
                                                className={cn(
                                                    "py-0 px-1.5 text-[10px]",
                                                    status === "ACTIVE" && "border-success/25 bg-success/10 text-success",
                                                    status === "FAVOURITE" && "border-info/25 bg-info/10 text-info",
                                                    status === "NEW_LAUNCHING" && "border-primary/25 bg-primary/10 text-primary",
                                                    status === "DISCONTINUE" && "border-destructive/25 bg-destructive/10 text-destructive",
                                                    status === "PENDING" && "border-warning/25 bg-warning/10 text-warning",
                                                )}
                                            >
                                                {STATUS_LABEL[status]}
                                            </StatusPill>
                                        </div>
                                    </SelectItem>
                                ))}
                                {query.status.length > 1 && query.status.length < STATUS_OPTIONS.length && (
                                    <SelectItem value="custom" className="text-xs" disabled>
                                        Beberapa Status ({query.status.length})
                                    </SelectItem>
                                )}
                            </SelectContent>
                        </Select>
                    </div>
                </div>

            </div>
            <Collapsible className="border-t border-border pt-3">
                <CollapsibleTrigger asChild>
                    <Button type="button" variant="ghost" size="sm" className="h-8 gap-2 px-0 text-xs font-bold">Filter lanjutan <ChevronDown className="size-3.5" aria-hidden /></Button>
                </CollapsibleTrigger>
                <CollapsibleContent className="pt-3">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
                <div>
                    <Label className="text-[10px] font-extrabold uppercase text-muted-foreground">
                        Kategori FG
                    </Label>
                    <div className="mt-1">
                        <Popover>
                            <PopoverTrigger asChild>
                                <Button
                                    variant="outline"
                                    className="h-9 w-full justify-between bg-card text-xs font-medium border-border shadow-none"
                                >
                                    <span className="truncate">
                                        {selectedCategories.length === 0
                                            ? "Semua Kategori"
                                            : (categories.data?.items ?? []).filter(category => selectedCategories.includes(category.slug)).map(category => category.name).join(", ") || `${selectedCategories.length} kategori`}
                                    </span>
                                    <ChevronDown className="size-4 opacity-50 shrink-0" />
                                </Button>
                            </PopoverTrigger>
                            <PopoverContent className="w-64 p-0 bg-popover" align="start">
                                <Command>
                                    <CommandInput placeholder="Cari kategori..." className="h-9 text-xs" />
                                    <CommandList className="max-h-60 overflow-y-auto">
                                        <CommandEmpty className="py-3 text-center text-xs text-muted-foreground">
                                            Tidak ada kategori
                                        </CommandEmpty>
                                        <CommandGroup>
                                            {selectedCategories.length > 0 && (
                                                <CommandItem
                                                    onSelect={() => onChange({ category_slug: undefined })}
                                                    className="text-xs text-muted-foreground italic border-b mb-1 cursor-pointer"
                                                >
                                                    Hapus Pilihan ({selectedCategories.length})
                                                </CommandItem>
                                            )}
                                            {(categories.data?.items ?? []).map((category) => {
                                                const isChecked = selectedCategories.includes(category.slug);
                                                return (
                                                    <CommandItem
                                                        key={category.slug}
                                                        value={category.name}
                                                        onSelect={() => toggleCategory(category.slug, !isChecked)}
                                                        className="flex items-center gap-2 text-xs cursor-pointer"
                                                    >
                                                        <Checkbox
                                                            checked={isChecked}
                                                            tabIndex={-1}
                                                            aria-hidden
                                                            className="pointer-events-none"
                                                        />
                                                        <span className="truncate">{category.name}</span>
                                                    </CommandItem>
                                                );
                                            })}
                                        </CommandGroup>
                                    </CommandList>
                                </Command>
                            </PopoverContent>
                        </Popover>
                    </div>
                </div>

                {!summary && (
                    <div>
                        <Label
                            htmlFor="ss-outlet"
                            className="text-[10px] font-extrabold uppercase text-muted-foreground"
                        >
                            Kode Outlet
                        </Label>
                        <SelectFilter
                            id="ss-outlet"
                            aria-label="Filter outlet"
                            className="mt-1 bg-card shadow-none"
                            canSearching
                            value={query.outlet_code}
                            placeholder="Semua outlet"
                            options={outlets.options}
                            onChange={(value) => onChange({ outlet_code: String(value) })}
                            onReset={() => onChange({ outlet_code: undefined })}
                            disabled={summary}
                        />
                    </div>
                )}

                <TextFilter
                    id="ss-product"
                    label="Kode FG"
                    value={query.product_code ?? ""}
                    placeholder="Filter kode FG..."
                    max={100}
                    onCommit={(next) => onChange({ product_code: next || undefined })}
                />

                <div className="flex items-end pb-1.5">
                    <div className="flex h-9 items-center gap-2">
                        <Checkbox
                            id="ss-include-others"
                            checked={query.include_others}
                            onCheckedChange={(checked) => onChange({ include_others: checked === true })}
                        />
                        <Label
                            htmlFor="ss-include-others"
                            className="text-xs font-medium cursor-pointer text-foreground"
                        >
                            Sertakan FG Others
                        </Label>
                    </div>
                </div>
                </div>
                </CollapsibleContent>
            </Collapsible>
        </section>
    );
}

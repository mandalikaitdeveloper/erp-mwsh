import { Search, SlidersHorizontal, FilterX, ChevronDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { SelectFilter } from "@/components/ui/form/select";
import { MonthPicker } from "@/components/ui/form/month-picker";
import type { QueryOutletViewDTO, ResponseOutletViewDTO } from "@erp/shared/outlet/view/view.schema";
import { viewFilterOptions } from "../view-state";

export function ViewFilters({
    query,
    data,
    search,
    setSearch,
    patch,
    reset,
}: {
    query: QueryOutletViewDTO;
    data?: ResponseOutletViewDTO;
    search: string;
    setSearch: (value: string) => void;
    patch: (next: Partial<QueryOutletViewDTO>) => void;
    reset: () => void;
}) {
    const hasActiveFilters = Boolean(
        search.trim() ||
        query.outlet_code ||
        query.product_code ||
        query.date,
    );

    return (
        <div className="flex flex-col gap-4 rounded-md border border-border bg-muted/50 p-4 shadow-none">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-center gap-2">
                    <SlidersHorizontal className="size-4 text-primary" aria-hidden />
                    <span className="text-xs font-bold uppercase tracking-wider text-foreground">
                        Filter & Pencarian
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
                        onClick={reset}
                    >
                        <FilterX className="mr-1.5 size-3.5" aria-hidden />
                        Reset filter
                    </Button>
                )}
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
                <div>
                    <Label
                        htmlFor="outlet-view-search"
                        className="text-[10px] font-extrabold uppercase text-muted-foreground"
                    >
                        Cari Outlet / FG
                    </Label>
                    <InputGroup className="mt-1 bg-card shadow-none">
                        <InputGroupAddon>
                            <Search className="size-4 text-muted-foreground" aria-hidden />
                        </InputGroupAddon>
                        <InputGroupInput
                            id="outlet-view-search"
                            className="h-9 text-xs font-medium"
                            value={search}
                            maxLength={100}
                            placeholder="Kode atau nama..."
                            onChange={(event) => setSearch(event.target.value)}
                        />
                    </InputGroup>
                </div>

                <div>
                    <Label
                        className="text-[10px] font-extrabold uppercase text-muted-foreground"
                    >
                        Bulan / Tahun
                    </Label>
                    <div className="mt-1">
                        <MonthPicker
                            value={{ month: query.month, year: query.year }}
                            onChange={({ month, year }) => {
                                if (year >= 2000 && year <= 2100) patch({ year, month });
                            }}
                            className="h-9 bg-card text-xs font-medium shadow-none"
                        />
                    </div>
                </div>

            </div>
            <Collapsible className="border-t border-border pt-3 mt-3">
                <CollapsibleTrigger asChild>
                    <Button type="button" variant="ghost" size="sm" className="h-8 gap-2 px-0 text-xs font-bold">Filter lanjutan <ChevronDown className="size-3.5" aria-hidden /></Button>
                </CollapsibleTrigger>
                <CollapsibleContent className="pt-3">
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                        <div>
                            <Label
                                htmlFor="outlet-view-date"
                                className="text-[10px] font-extrabold uppercase text-muted-foreground"
                            >
                                Tanggal (Opsional)
                            </Label>
                            <div className="mt-1 flex items-center gap-1.5">
                                <Input
                                    id="outlet-view-date"
                                    type="date"
                                    min={`${query.year}-${String(query.month).padStart(2, "0")}-01`}
                                    max={`${query.year}-${String(query.month).padStart(2, "0")}-${new Date(Date.UTC(query.year, query.month, 0)).getUTCDate()}`}
                                    className="h-9 flex-1 bg-card font-mono text-xs font-medium shadow-none"
                                    value={query.date ?? ""}
                                    onChange={(event) => {
                                        const date = event.target.value;
                                        if (!date || date.slice(0, 7) === `${query.year}-${String(query.month).padStart(2, "0")}`) {
                                            patch({ date: date || undefined });
                                        }
                                    }}
                                />
                                {query.date && (
                                    <Button
                                        type="button"
                                        variant="outline"
                                        size="sm"
                                        className="h-9 shrink-0 border-border px-2.5 text-xs font-medium shadow-none"
                                        onClick={() => patch({ date: undefined })}
                                        title="Tampilkan seluruh bulan"
                                    >
                                        Semua
                                    </Button>
                                )}
                            </div>
                        </div>

                        <div>
                            <Label
                                htmlFor="outlet-view-outlet"
                                className="text-[10px] font-extrabold uppercase text-muted-foreground"
                            >
                                Filter Outlet
                            </Label>
                            <SelectFilter
                                id="outlet-view-outlet"
                                aria-label="Filter outlet"
                                className="mt-1 bg-card shadow-none"
                                canSearching
                                value={query.outlet_code}
                                placeholder="Semua outlet"
                                options={viewFilterOptions(data?.outlet_options ?? [], query.outlet_code)}
                                onChange={(value) => patch({ outlet_code: String(value) })}
                                onReset={() => patch({ outlet_code: undefined })}
                            />
                        </div>

                        <div>
                            <Label
                                htmlFor="outlet-view-fg"
                                className="text-[10px] font-extrabold uppercase text-muted-foreground"
                            >
                                Filter FG
                            </Label>
                            <SelectFilter
                                id="outlet-view-fg"
                                aria-label="Filter FG"
                                className="mt-1 bg-card shadow-none"
                                canSearching
                                value={query.product_code}
                                placeholder="Semua FG"
                                options={viewFilterOptions(data?.product_options ?? [], query.product_code)}
                                onChange={(value) => patch({ product_code: String(value) })}
                                onReset={() => patch({ product_code: undefined })}
                            />
                        </div>
                    </div>
                </CollapsibleContent>
            </Collapsible>
        </div>
    );
}

import { useState } from "react";
import { skipToken, useQuery, type UseQueryOptions } from "@tanstack/react-query";
import { ChevronsUpDown, Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
    Command,
    CommandEmpty,
    CommandGroup,
    CommandInput,
    CommandItem,
    CommandList,
} from "@/components/ui/command";
import { useDebounce } from "@/shared/hooks";
import { inventoryRmQueries } from "@/features/inventory/rm/rm.queries";
import type { PaginatedResponse } from "@erp/shared";
import type { ResponseRMDTO } from "@erp/shared/inventory/rm/rm.schema";

// The forecast material lists still send `barcode` until the forecast contract moves to `sku`.
type PickerMaterial = Pick<ResponseRMDTO, "slug" | "name"> &
    Partial<Pick<ResponseRMDTO, "unit" | "sku">> & { barcode?: string | null };
type PickerResult = Pick<PaginatedResponse<PickerMaterial>, "items" | "total">;
type PickerQueryKey = readonly [string, object];
export type RmPickerQueryParams = {
    search?: string;
    take: number;
    page: number;
    sortBy: "name";
    sortOrder: "asc";
    is_others?: boolean;
    paired?: boolean;
};
export type RmPickerQueryOptions = (
    params: RmPickerQueryParams,
) => Pick<UseQueryOptions<PickerResult, Error, PickerResult, PickerQueryKey>, "queryKey" | "queryFn">;

interface Props {
    value: string;
    /** The second argument is the picked RM, for a caller that shows its name. */
    onChange: (slug: string, rm?: PickerMaterial) => void;
    placeholder?: string;
    disabled?: boolean;
    /** `false` (default) = exclude is_others rows. `true` = only is_others rows. */
    isOthers?: boolean;
    excludeSlugs?: string[];
    /** `false` = only RM without a paired FG (FG paired RM link). Omitted = no pair filter. */
    paired?: boolean;
    /** Show the RM unit under each option. */
    showUnit?: boolean;
    /** Label for `value` when it is not in the currently loaded page (e.g. an existing record). */
    selectedLabel?: string;
    queryOptions?: RmPickerQueryOptions;
}

interface PickedRm {
    slug: string;
    label: string;
}

function formatRmLabel(rm: { sku?: string; barcode?: string | null; name: string }): string {
    const code = rm.sku ?? rm.barcode;
    return code ? `${code} — ${rm.name}` : rm.name;
}

export function RmPicker({
    value, onChange, placeholder = "Pilih material RM", disabled,
    isOthers = false, excludeSlugs = [], paired, showUnit = false, selectedLabel, queryOptions,
}: Props) {
    const [open, setOpen] = useState(false);
    const [searchInput, setSearchInput] = useState("");
    const [picked, setPicked] = useState<PickedRm | null>(null);
    const debounced = useDebounce(searchInput, 400);

    const params = {
            search: debounced || undefined, take: 50, sortBy: "name", sortOrder: "asc", page: 1,
            is_others: isOthers,
            ...(paired === undefined ? {} : { paired }),
        } as const;
    const inventoryOptions = inventoryRmQueries.list(params);
    const inventoryQuery = useQuery({
        ...inventoryOptions,
        queryFn: disabled || queryOptions ? skipToken : inventoryOptions.queryFn,
    });
    const injectedOptions = queryOptions?.(params);
    const injectedQuery = useQuery<PickerResult, Error, PickerResult, PickerQueryKey>({
        queryKey: injectedOptions?.queryKey ?? ["rm-picker-inactive", {}],
        queryFn: disabled || !injectedOptions ? skipToken : injectedOptions.queryFn,
    });
    const { data, isLoading, isError } = queryOptions ? injectedQuery : inventoryQuery;

    const pageItems = data?.items ?? [];
    const items = pageItems.filter((f) => !excludeSlugs.includes(f.slug));
    const inPage = value ? pageItems.find((f) => f.slug === value) : undefined;
    const display = !value
        ? undefined
        : inPage
            ? formatRmLabel(inPage)
            : picked?.slug === value
                ? picked.label
                : selectedLabel || value;
    const hasMore = data !== undefined && data.total > data.items.length;

    const handleOpenChange = (next: boolean) => {
        setOpen(next);
        if (!next) setSearchInput("");
    };

    return (
        <Popover open={open} onOpenChange={handleOpenChange} modal>
            <PopoverTrigger asChild>
                <Button
                    variant="outline"
                    type="button"
                    disabled={disabled}
                    className="w-full justify-start text-left font-medium h-9 px-3 text-xs border-border bg-card hover:bg-muted shadow-none"
                >
                    <ChevronsUpDown className="mr-2 h-3.5 w-3.5 text-muted-foreground shrink-0" />
                    <span className={cn("truncate", !display && "text-muted-foreground")}>
                        {display ?? placeholder}
                    </span>
                </Button>
            </PopoverTrigger>
            <PopoverContent className="w-80 p-0" align="start">
                <Command shouldFilter={false}>
                    <CommandInput
                        placeholder="Cari SKU atau nama..."
                        value={searchInput}
                        onValueChange={setSearchInput}
                    />
                    <CommandList className="max-h-64">
                        {isLoading && (
                            <div className="flex items-center justify-center py-6">
                                <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />
                            </div>
                        )}
                        {!isLoading && isError && (
                            <p className="py-6 text-center text-xs text-destructive">Gagal memuat data RM.</p>
                        )}
                        {!isLoading && !isError && items.length === 0 && (
                            <CommandEmpty className="py-6 text-center text-xs text-muted-foreground">
                                RM tidak ditemukan.
                            </CommandEmpty>
                        )}
                        {!isLoading && !isError && items.length > 0 && (
                            <CommandGroup>
                                {items.map((f) => (
                                    <CommandItem
                                        key={f.slug}
                                        value={f.slug}
                                        onSelect={() => {
                                            setPicked({ slug: f.slug, label: formatRmLabel(f) });
                                            onChange(f.slug, f);
                                            handleOpenChange(false);
                                        }}
                                    >
                                        <div className="flex flex-col">
                                            <span className="text-xs font-bold text-foreground">{formatRmLabel(f)}</span>
                                            <span className="text-[9px] text-muted-foreground font-mono">{f.slug}</span>
                                            {showUnit && <span className="text-[10px] text-muted-foreground">Unit: {f.unit ?? "-"}</span>}
                                        </div>
                                    </CommandItem>
                                ))}
                            </CommandGroup>
                        )}
                    </CommandList>
                    {!isLoading && !isError && hasMore && (
                        <p className="border-t border-border px-3 py-2 text-[10px] text-muted-foreground">
                            Menampilkan {data.items.length} dari {data.total} — ketik untuk mencari
                        </p>
                    )}
                </Command>
            </PopoverContent>
        </Popover>
    );
}

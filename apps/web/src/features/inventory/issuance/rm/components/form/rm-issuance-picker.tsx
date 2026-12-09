import { useState } from "react";
import { skipToken, useQuery } from "@tanstack/react-query";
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
import { rmIssuanceQueries } from "@/features/inventory/issuance/rm/issuance.queries";
import type { ResponseRMIssuanceDTO } from "@erp/shared/inventory/issuance/rm/issuance.schema";

type PickerRow = Pick<ResponseRMIssuanceDTO, "rm_slug" | "rm_barcode" | "rm_name" | "rm_unit">;

interface Props {
    value: string;
    onChange: (slug: string) => void;
    placeholder?: string;
    disabled?: boolean;
}

interface PickedRm {
    slug: string;
    label: string;
}

function formatRmLabel(rm: Pick<PickerRow, "rm_barcode" | "rm_name">): string {
    return `${rm.rm_barcode} — ${rm.rm_name}`;
}

/**
 * RM picker of the RM Issuance dialogs (BR1, AC29). It reads the RM Issuance list: every non-deleted RM, found by name or
 * barcode (`is_others` never filters). It never reads the master RM list, which a user with only RM Issuance keys cannot read.
 */
export function RmIssuancePicker({ value, onChange, placeholder = "Pilih material RM", disabled }: Props) {
    const [open, setOpen] = useState(false);
    const [searchInput, setSearchInput] = useState("");
    const [picked, setPicked] = useState<PickedRm | null>(null);
    const debounced = useDebounce(searchInput, 400);

    const options = rmIssuanceQueries.list({
        search: debounced || undefined,
        take: 50,
        sortBy: "rm_name",
        sortOrder: "asc",
    });
    const { data, isLoading, isError } = useQuery({
        ...options,
        queryFn: disabled ? skipToken : options.queryFn,
    });

    const items = data?.items ?? [];
    const inPage = value ? items.find((row) => row.rm_slug === value) : undefined;
    // A selected RM outside the 50 hits keeps the label of the pick; a preset RM that was never searched shows its slug.
    const display = !value ? undefined : inPage ? formatRmLabel(inPage) : picked?.slug === value ? picked.label : value;
    const hasMore = data !== undefined && data.total > items.length;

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
                    <span className={cn("truncate", !display && "text-muted-foreground")}>{display ?? placeholder}</span>
                </Button>
            </PopoverTrigger>
            <PopoverContent className="w-80 p-0" align="start">
                <Command shouldFilter={false}>
                    <CommandInput
                        placeholder="Cari barcode atau nama..."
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
                            <CommandEmpty className="py-6 text-center text-xs text-muted-foreground">Tidak ada RM</CommandEmpty>
                        )}
                        {!isLoading && !isError && items.length > 0 && (
                            <CommandGroup>
                                {items.map((row) => (
                                    <CommandItem
                                        key={row.rm_slug}
                                        value={row.rm_slug}
                                        onSelect={() => {
                                            setPicked({ slug: row.rm_slug, label: formatRmLabel(row) });
                                            onChange(row.rm_slug);
                                            handleOpenChange(false);
                                        }}
                                    >
                                        <div className="flex flex-col">
                                            <span className="text-xs font-bold text-foreground">{formatRmLabel(row)}</span>
                                            <span className="text-[9px] text-muted-foreground font-mono">{row.rm_slug}</span>
                                            <span className="text-[10px] text-muted-foreground">Unit: {row.rm_unit ?? "-"}</span>
                                        </div>
                                    </CommandItem>
                                ))}
                            </CommandGroup>
                        )}
                    </CommandList>
                    {!isLoading && !isError && hasMore && (
                        <p className="border-t border-border px-3 py-2 text-[10px] text-muted-foreground">
                            Menampilkan {items.length} dari {data.total} — ketik untuk mencari
                        </p>
                    )}
                </Command>
            </PopoverContent>
        </Popover>
    );
}

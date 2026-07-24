import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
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
import { inventoryFgQueries } from "@/features/inventory/fg/fg.queries";
import type { ResponseFGDTO } from "@erp/shared/inventory/fg/fg.schema";

interface Props {
    value: string;
    onChange: (slug: string) => void;
    placeholder?: string;
    disabled?: boolean;
}

export function FgPicker({ value, onChange, placeholder = "Pilih produk FG", disabled }: Props) {
    const [open, setOpen] = useState(false);
    const [searchInput, setSearchInput] = useState("");
    const debounced = useDebounce(searchInput, 400);

    const { data, isLoading } = useQuery(
        inventoryFgQueries.list({ search: debounced || undefined, take: 50, sortBy: "name", sortOrder: "asc", page: 1 }),
    );

    const items = data?.items ?? [];
    const selected = items.find((f) => f.slug === value) as ResponseFGDTO | undefined;
    const display = selected ? `${selected.code} — ${selected.name}` : value || undefined;

    return (
        <Popover open={open} onOpenChange={setOpen}>
            <PopoverTrigger asChild>
                <Button
                    variant="outline"
                    type="button"
                    disabled={disabled}
                    className="w-full justify-start text-left font-medium h-9 px-3 text-xs border-slate-200 bg-white hover:bg-slate-50 shadow-none"
                >
                    <ChevronsUpDown className="mr-2 h-3.5 w-3.5 text-slate-400 shrink-0" />
                    <span className={cn("truncate", !display && "text-slate-400")}>
                        {display ?? placeholder}
                    </span>
                </Button>
            </PopoverTrigger>
            <PopoverContent className="w-80 p-0" align="start">
                <Command shouldFilter={false}>
                    <CommandInput
                        placeholder="Cari kode atau nama..."
                        value={searchInput}
                        onValueChange={setSearchInput}
                    />
                    <CommandList className="max-h-64">
                        {isLoading && (
                            <div className="flex items-center justify-center py-6">
                                <Loader2 className="h-4 w-4 animate-spin text-slate-400" />
                            </div>
                        )}
                        {!isLoading && items.length === 0 && <CommandEmpty />}
                        {!isLoading && items.length > 0 && (
                            <CommandGroup>
                                {items.map((f) => (
                                    <CommandItem
                                        key={f.slug}
                                        value={f.slug}
                                        onSelect={() => {
                                            onChange(f.slug);
                                            setOpen(false);
                                        }}
                                    >
                                        <div className="flex flex-col">
                                            <span className="text-xs font-bold text-foreground">{f.code} — {f.name}</span>
                                            <span className="text-[9px] text-slate-400 font-mono">{f.slug}</span>
                                        </div>
                                    </CommandItem>
                                ))}
                            </CommandGroup>
                        )}
                    </CommandList>
                </Command>
            </PopoverContent>
        </Popover>
    );
}

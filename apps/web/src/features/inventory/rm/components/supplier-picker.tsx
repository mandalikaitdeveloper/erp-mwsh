import { useState } from "react";
import { Check, ChevronsUpDown, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
    Command,
    CommandEmpty,
    CommandGroup,
    CommandInput,
    CommandItem,
    CommandList,
} from "@/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import type { ResponseSupplierDTO } from "@/features/suppliers/supplier.schema";

interface Props {
    value?: string | null;
    onChange: (supplier_slug: string | null) => void;
    suppliers: ResponseSupplierDTO[];
    onInlineCreate?: () => void;
    disabled?: boolean;
}

function CurrencyBadge({ currency }: { currency: string }) {
    return (
        <span className="text-[9px] font-black uppercase px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 border border-slate-200">
            {currency}
        </span>
    );
}

// RM embeds suppliers by slug; the option list is the top-level supplier master
// (`features/suppliers`). Currency is always present on the flamboyan supplier
// (BE enum, non-nullable), so no "missing currency" state exists anymore.
export function SupplierPicker({ value, onChange, suppliers, onInlineCreate, disabled }: Props) {
    const [open, setOpen] = useState(false);
    const selected = suppliers.find((s) => s.slug === value);

    return (
        <Popover open={open} onOpenChange={setOpen}>
            <PopoverTrigger asChild>
                <Button
                    variant="outline"
                    role="combobox"
                    aria-expanded={open}
                    disabled={disabled}
                    className="w-full justify-between h-8 text-xs"
                >
                    <span className="flex items-center gap-1.5 truncate">
                        {selected ? (
                            <>
                                <CurrencyBadge currency={selected.currency} />
                                <span className="truncate">{selected.name}</span>
                            </>
                        ) : (
                            <span className="text-muted-foreground">Pilih supplier...</span>
                        )}
                    </span>
                    <ChevronsUpDown className="h-3.5 w-3.5 opacity-50 shrink-0" />
                </Button>
            </PopoverTrigger>
            <PopoverContent className="w-[--radix-popover-trigger-width] p-0">
                <Command>
                    <CommandInput placeholder="Cari supplier..." className="h-9" />
                    <CommandList>
                        <CommandEmpty>Tidak ditemukan.</CommandEmpty>
                        <CommandGroup>
                            {suppliers.map((s) => (
                                <CommandItem
                                    key={s.slug}
                                    value={s.name}
                                    onSelect={() => {
                                        onChange(s.slug);
                                        setOpen(false);
                                    }}
                                >
                                    <Check
                                        className={cn(
                                            "h-3.5 w-3.5 mr-2 shrink-0",
                                            value === s.slug ? "opacity-100" : "opacity-0",
                                        )}
                                    />
                                    <CurrencyBadge currency={s.currency} />
                                    <span className="ml-1.5 truncate">{s.name}</span>
                                    <span className="ml-auto text-[10px] text-muted-foreground shrink-0">
                                        {s.country ?? "—"}
                                    </span>
                                </CommandItem>
                            ))}
                            {onInlineCreate && (
                                <CommandItem
                                    onSelect={() => {
                                        setOpen(false);
                                        onInlineCreate();
                                    }}
                                    className="text-primary"
                                >
                                    <Plus className="h-3.5 w-3.5 mr-2" /> Tambah supplier baru
                                </CommandItem>
                            )}
                        </CommandGroup>
                    </CommandList>
                </Command>
            </PopoverContent>
        </Popover>
    );
}

import { useState } from "react";
import type { AriaAttributes } from "react";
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
import type { SupplierCurrencyDTO } from "@erp/shared/enums";

/** Minimal display option; the master list may not include an RM's linked (or trashed) supplier. */
export interface SupplierOption {
    slug: string;
    name: string;
    currency: SupplierCurrencyDTO;
    country: string | null;
}

/**
 * Merge the master supplier list with fallback options (e.g. a supplier linked to
 * the RM that is outside the list's page or has been trashed). Master entries win,
 * fallbacks fill the gaps — mirroring the Purchase PO supplier-select handling.
 */
export function mergeSupplierOptions(
    master: readonly SupplierOption[],
    fallbacks: readonly SupplierOption[] = [],
): SupplierOption[] {
    const bySlug = new Map(master.map((supplier) => [supplier.slug, supplier]));
    for (const fallback of fallbacks) {
        if (!bySlug.has(fallback.slug)) bySlug.set(fallback.slug, fallback);
    }
    return [...bySlug.values()];
}

interface Props extends Pick<AriaAttributes, "aria-describedby" | "aria-invalid" | "aria-label"> {
    value?: string | null;
    onChange: (supplier_slug: string | null) => void;
    suppliers: readonly SupplierOption[];
    onInlineCreate?: () => void;
    // The label of the inline-create option; the RM form keeps its own wording.
    createLabel?: string;
    disabled?: boolean;
}

function CurrencyBadge({ currency }: { currency: string }) {
    return (
        <span className="text-[9px] font-black uppercase px-1.5 py-0.5 rounded bg-muted text-foreground border border-border">
            {currency}
        </span>
    );
}

// RM embeds suppliers by slug; the option list is the top-level supplier master
// (`features/suppliers`). Currency is always present on the flamboyan supplier
// (BE enum, non-nullable), so no "missing currency" state exists anymore.
export function SupplierPicker({
    value,
    onChange,
    suppliers,
    onInlineCreate,
    createLabel = "Tambah supplier baru",
    disabled,
    "aria-describedby": ariaDescribedBy,
    "aria-invalid": ariaInvalid,
    "aria-label": ariaLabel,
}: Props) {
    const [open, setOpen] = useState(false);
    const selected = suppliers.find((s) => s.slug === value);

    return (
        <Popover open={open} onOpenChange={setOpen}>
            <PopoverTrigger asChild>
                <Button
                    variant="outline"
                    role="combobox"
                    aria-label={ariaLabel}
                    aria-describedby={ariaDescribedBy}
                    aria-invalid={ariaInvalid}
                    aria-expanded={open}
                    disabled={disabled}
                    className="w-full justify-between h-8 text-xs aria-invalid:border-destructive aria-invalid:ring-destructive/20"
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
            <PopoverContent className="p-0" style={{ width: "var(--radix-popover-trigger-width)" }}>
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
                                    <Plus className="h-3.5 w-3.5 mr-2" /> {createLabel}
                                </CommandItem>
                            )}
                        </CommandGroup>
                    </CommandList>
                </Command>
            </PopoverContent>
        </Popover>
    );
}

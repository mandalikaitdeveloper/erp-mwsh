import { ChevronsUpDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useItemCategories } from "@/features/item/category/use-item-categories";

/** The endpoint maximum of the item category lookup (rm-category-filter AC6). `useItemCategories` asks for it. */
const CATEGORY_LOOKUP_TAKE = 100;

type RmCategoryFilterProps = {
    /** Selected RM category slugs, from the URL (`category_slugs`). */
    value: readonly string[];
    /** Adds or removes one slug against the latest URL, so quick ticks do not overwrite each other. */
    onToggle: (slug: string) => void;
    onClear: () => void;
};

/** "Kategori RM" multi-select of the Forecast RM filter row (rm-category-filter ui.md). A change applies at once. */
export function RmCategoryFilter({ value, onToggle, onClear }: RmCategoryFilterProps) {
    const lookup = useItemCategories();
    // The Forecast RM API filters by item category slug, so the option value is the slug.
    const options = (lookup.data ?? [])
        .map((category) => ({ value: category.slug, label: category.name }))
        .sort((left, right) => left.label.localeCompare(right.label, "id"));
    const selected = new Set(value);
    const triggerLabel = lookup.isLoading ? "Memuat kategori…" : value.length === 0 ? "Semua kategori" : `${value.length} kategori`;

    return (
        <Popover>
            <PopoverTrigger asChild>
                <Button variant="outline" role="combobox" aria-label="Filter kategori RM" disabled={lookup.isLoading}
                    className="h-9 w-full justify-between bg-card text-xs font-bold shadow-none">
                    <span className="truncate">{triggerLabel}</span>
                    <ChevronsUpDown className="size-4 shrink-0 opacity-50" aria-hidden />
                </Button>
            </PopoverTrigger>
            <PopoverContent className="p-0" align="start" style={{ width: "var(--radix-popover-trigger-width)" }}>
                {lookup.isError ? (
                    <p role="alert" className="p-3 text-xs text-destructive">Kategori gagal dimuat</p>
                ) : (
                    <Command>
                        <CommandInput placeholder="Cari kategori..." className="text-xs" />
                        <CommandList>
                            <CommandEmpty className="py-4 text-center text-xs text-muted-foreground">Kategori tidak ditemukan</CommandEmpty>
                            <CommandGroup>
                                {options.map((option) => (
                                    <CommandItem key={option.value} value={option.label} onSelect={() => onToggle(option.value)} className="text-xs">
                                        <Checkbox checked={selected.has(option.value)} aria-hidden tabIndex={-1} className="pointer-events-none" />
                                        {option.label}
                                    </CommandItem>
                                ))}
                            </CommandGroup>
                        </CommandList>
                    </Command>
                )}
                {options.length >= CATEGORY_LOOKUP_TAKE && (
                    <p className="border-t border-border px-3 py-2 text-[10px] text-muted-foreground">Hanya {CATEGORY_LOOKUP_TAKE} kategori pertama yang tampil</p>
                )}
                {value.length > 0 && (
                    <div className="border-t border-border p-1 text-right">
                        <Button type="button" size="sm" variant="ghost" className="h-7 text-xs" onClick={onClear}>Hapus pilihan</Button>
                    </div>
                )}
            </PopoverContent>
        </Popover>
    );
}

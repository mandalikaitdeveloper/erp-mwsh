import { useState } from "react";
import { ChevronsUpDown } from "lucide-react";
import type { SupplierCurrencyDTO } from "@erp/shared";
import { Button } from "@/components/ui/button";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { formatPoNumberLabel } from "@/features/purchase/po/po-number-label";
import { MERGE_DRAFTS_MAX } from "../merge-limits";
import { useMergeDraftCandidates } from "./use-merge-drafts";

interface MergeDraftPickerProps {
    /** The supplier of the main draft: the picker lists the drafts of this supplier only (BR7). */
    supplierSlug: string;
    currency: SupplierCurrencyDTO;
    /** Slugs that are rows already. */
    selected: readonly string[];
    onAdd: (slug: string) => void;
}

function PickerOptions({ supplierSlug, currency, selected, onAdd }: MergeDraftPickerProps) {
    const [search, setSearch] = useState("");
    const { candidates, isLoading, isError, refetch } = useMergeDraftCandidates({ supplierSlug, search });
    const options = candidates.filter((candidate) => !selected.includes(candidate.slug));
    return (
        <Command shouldFilter={false} label="Draft yang dapat digabung">
            <CommandInput value={search} onValueChange={setSearch} placeholder="Cari draft" />
            <CommandList>
                {isLoading && <p role="status" className="p-3 text-sm text-muted-foreground">Memuat draft...</p>}
                {isError && (
                    <div className="flex flex-col items-start gap-2 p-3 text-sm">
                        <span>Daftar draft gagal dimuat</span>
                        <Button type="button" size="sm" variant="outline" onClick={() => void refetch()}>Coba Lagi</Button>
                    </div>
                )}
                {!isLoading && !isError && options.length === 0 && <CommandEmpty>Tidak ada draft lain dari supplier ini</CommandEmpty>}
                <CommandGroup>
                    {options.map((candidate) => {
                        const otherCurrency = candidate.currency !== currency;
                        return (
                            <CommandItem key={candidate.slug} value={candidate.slug} disabled={otherCurrency} onSelect={() => onAdd(candidate.slug)} className="justify-between gap-3">
                                <span>{formatPoNumberLabel(candidate)}</span>
                                <span className="text-xs text-muted-foreground">{otherCurrency ? "Currency berbeda" : candidate.currency}</span>
                            </CommandItem>
                        );
                    })}
                </CommandGroup>
            </CommandList>
        </Command>
    );
}

/** "Tambah draft" (ui.md U13): a combobox over the existing PO list read. It stops at 10 rows (README BR7, contract cap). */
export function MergeDraftPicker(props: MergeDraftPickerProps) {
    const [open, setOpen] = useState(false);
    const full = props.selected.length >= MERGE_DRAFTS_MAX;
    return (
        <div className="flex flex-wrap items-center gap-3">
            <Popover open={open && !full} onOpenChange={setOpen}>
                <PopoverTrigger asChild>
                    <Button type="button" variant="outline" role="combobox" aria-label="Tambah draft" aria-expanded={open && !full} disabled={full} className="w-64 justify-between">
                        <span className="truncate">Tambah draft</span>
                        <ChevronsUpDown aria-hidden className="size-4 opacity-50" />
                    </Button>
                </PopoverTrigger>
                <PopoverContent align="start" className="w-80 p-0">
                    <PickerOptions {...props} onAdd={(slug) => { setOpen(false); props.onAdd(slug); }} />
                </PopoverContent>
            </Popover>
            {full && <span className="text-sm text-muted-foreground">Maksimal {MERGE_DRAFTS_MAX} draft</span>}
        </div>
    );
}

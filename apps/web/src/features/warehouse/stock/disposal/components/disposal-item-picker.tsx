import { useState } from "react";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { formatQuantity } from "@/lib/utils";
import { useDebounce } from "@/shared/hooks";
import type { ItemLinePick } from "./item-lines-table";
import type { ItemStockType } from "../disposal.service";
import { useDisposalItemOptions } from "../use.disposal";

interface Props {
    /** The chosen Gudang. No Gudang, no items: the control is disabled. */
    locationSlug: string;
    /** Items already on a line: a disposal has one line per item. */
    taken: ReadonlySet<string>;
    disabled: boolean;
    onPick: (item: ItemLinePick) => void;
    type?: ItemStockType;
}

/** "Tambah barang": the items of the type (FG or RM) with REJECT Sisa above 0 at the chosen Gudang, searched on the server (AC134, AC139, AC61). */
export function DisposalItemPicker({ locationSlug, taken, disabled, onPick, type = "fg" }: Props) {
    const [open, setOpen] = useState(false);
    const [text, setText] = useState("");
    const search = useDebounce(text.trim(), 300);
    const list = useDisposalItemOptions(locationSlug, search, type);
    const withSisa = (list.data ?? []).filter((item) => item.reject_available_qty > 0);
    const options = withSisa.filter((item) => !taken.has(item.item_id));
    return (
        <Popover open={open} onOpenChange={(next) => { setOpen(next); if (!next) setText(""); }}>
            <PopoverTrigger asChild>
                <Button type="button" variant="outline" size="sm" disabled={disabled || !locationSlug}>Tambah barang</Button>
            </PopoverTrigger>
            <PopoverContent align="start" className="w-96 p-0">
                <Command shouldFilter={false} label="Barang">
                    <CommandInput placeholder="Cari SKU atau nama" value={text} onValueChange={setText} />
                    <CommandList label="Daftar barang">
                        {list.isLoading && <div className="flex justify-center p-3"><Loader2 className="h-4 w-4 animate-spin" aria-label="Memuat barang" /></div>}
                        {list.isError && <p role="alert" className="p-3 text-sm text-destructive">Daftar barang gagal dimuat. Coba lagi.</p>}
                        {!list.isLoading && !list.isError && <CommandEmpty>{withSisa.length === 0 && !search ? "Tidak ada stok Gudang Reject di gudang ini." : "Barang tidak ditemukan."}</CommandEmpty>}
                        <CommandGroup>
                            {options.map((item) => (
                                <CommandItem key={item.item_id} value={item.item_id} onSelect={() => { onPick({ item_id: item.item_id, sku: item.sku, name: item.name, sisa: item.reject_available_qty }); setOpen(false); }}>
                                    {item.sku} — {item.name} (Sisa: {formatQuantity(item.reject_available_qty)})
                                </CommandItem>
                            ))}
                        </CommandGroup>
                    </CommandList>
                </Command>
            </PopoverContent>
        </Popover>
    );
}

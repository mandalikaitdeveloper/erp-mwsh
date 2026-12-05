import { useMemo, useState } from "react";
import { Loader2 } from "lucide-react";
import { QueryItemStockSchema } from "@erp/shared/warehouse/item-stock/stock/stock.schema";
import { Button } from "@/components/ui/button";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useDebounce } from "@/shared/hooks";
import { useItemStockList } from "../../stock/use.stock";

interface PickedItem { item_id: string; sku: string; name: string }
interface Props {
    /** Items already on a line: a receipt has one line per item. */
    taken: ReadonlySet<string>;
    disabled: boolean;
    onPick: (item: PickedItem) => void;
}

/** "Tambah barang": the live FG items by SKU or name, searched on the server. The Daftar of Stok FG Item is the lookup. */
export function OutletReturnItemPicker({ taken, disabled, onPick }: Props) {
    const [open, setOpen] = useState(false);
    const [text, setText] = useState("");
    const search = useDebounce(text.trim(), 300);
    const query = useMemo(() => QueryItemStockSchema.parse({ search: search || undefined, take: 25 }), [search]);
    const list = useItemStockList("fg", query);
    const options = (list.data?.items ?? []).filter((item) => !taken.has(item.item_id));
    return (
        <Popover open={open} onOpenChange={(next) => { setOpen(next); if (!next) setText(""); }}>
            <PopoverTrigger asChild>
                <Button type="button" variant="outline" size="sm" disabled={disabled}>Tambah barang</Button>
            </PopoverTrigger>
            <PopoverContent align="start" className="w-80 p-0">
                <Command shouldFilter={false} label="Barang">
                    <CommandInput placeholder="Cari SKU atau nama" value={text} onValueChange={setText} />
                    <CommandList label="Daftar barang">
                        {list.isLoading && <div className="flex justify-center p-3"><Loader2 className="h-4 w-4 animate-spin" aria-label="Memuat barang" /></div>}
                        {list.isError && <p role="alert" className="p-3 text-sm text-destructive">Daftar barang gagal dimuat. Coba lagi.</p>}
                        {!list.isLoading && !list.isError && <CommandEmpty>Barang tidak ditemukan.</CommandEmpty>}
                        <CommandGroup>
                            {options.map((item) => (
                                <CommandItem key={item.item_id} value={item.item_id} onSelect={() => { onPick({ item_id: item.item_id, sku: item.sku, name: item.name }); setOpen(false); }}>
                                    {item.sku} — {item.name}
                                </CommandItem>
                            ))}
                        </CommandGroup>
                    </CommandList>
                </Command>
            </PopoverContent>
        </Popover>
    );
}

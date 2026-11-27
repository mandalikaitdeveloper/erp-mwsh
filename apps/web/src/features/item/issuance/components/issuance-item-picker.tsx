import { useState } from "react";
import { ChevronsUpDown } from "lucide-react";
import type { ResponseItemIssuanceLookupDTO } from "@erp/shared/item/issuance/issuance.schema";
import { Button } from "@/components/ui/button";
import { Command, CommandEmpty, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useDebounce } from "@/shared/hooks";
import { useItemIssuanceEligibleItems } from "../use.issuance";
import type { ItemIssuanceType } from "../issuance.service";

export interface IssuanceItemChoice {
  item_id: string;
  sku: string;
  name: string;
}

interface IssuanceItemPickerProps {
  type: ItemIssuanceType;
  value: IssuanceItemChoice | null;
  onChange: (item: IssuanceItemChoice) => void;
  disabled?: boolean;
}

/** Server-search combobox of the eligible items (`GET …/items`, `:write`). The Catat page and the lock panel share it. */
export function IssuanceItemPicker({ type, value, onChange, disabled }: IssuanceItemPickerProps) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const search = useDebounce(text, 300);
  const lookup = useItemIssuanceEligibleItems(type, open ? { search: search || undefined, take: 25 } : undefined);
  const choose = (item: ResponseItemIssuanceLookupDTO) => {
    onChange({ item_id: item.item_id, sku: item.sku, name: item.name });
    setOpen(false);
  };
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button type="button" variant="outline" role="combobox" aria-label="Item" aria-expanded={open} disabled={disabled}
          className="w-full justify-between bg-card font-normal">
          <span className="truncate">{value ? `${value.sku} — ${value.name}` : "Cari SKU atau nama"}</span>
          <ChevronsUpDown aria-hidden="true" className="size-4 text-muted-foreground" />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-(--radix-popover-trigger-width) p-0">
        <Command shouldFilter={false}>
          <CommandInput placeholder="Cari SKU atau nama" value={text} onValueChange={setText} />
          <CommandList>
            <CommandEmpty>{lookup.isLoading ? "Memuat..." : "Item tidak ditemukan"}</CommandEmpty>
            {(lookup.data ?? []).map((item) => (
              <CommandItem key={item.item_id} value={item.item_id} onSelect={() => choose(item)}>
                <span className="font-semibold">{item.sku}</span> <span className="truncate text-muted-foreground">{item.name}</span>
              </CommandItem>
            ))}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}

import { useState } from "react";
import { Check, ChevronsUpDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import { useItemSupplierOptions } from "../use-item-supplier-options";

const ALL_SUPPLIERS = "Semua Supplier";

interface ItemSupplierFilterProps {
  value: string | undefined;
  onChange: (supplierSlug: string | undefined) => void;
}

/** The Supplier filter of both item lists: a searchable select of the readable suppliers (BR12, DS-B02). */
export function ItemSupplierFilter({ value, onChange }: ItemSupplierFilterProps) {
  const [open, setOpen] = useState(false);
  const suppliers = useItemSupplierOptions();
  const selected = suppliers.find((supplier) => supplier.slug === value);

  const choose = (supplierSlug: string | undefined) => {
    setOpen(false);
    onChange(supplierSlug);
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button type="button" variant="outline" role="combobox" aria-label="Supplier" aria-expanded={open}
          className="h-9 w-full justify-between bg-card font-normal">
          <span className="truncate">{selected?.name ?? ALL_SUPPLIERS}</span>
          <ChevronsUpDown aria-hidden="true" className="size-3.5 shrink-0 opacity-50" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="p-0" style={{ width: "var(--radix-popover-trigger-width)" }}>
        {/* cmdk names the search box by its label (aria-labelledby wins over aria-label, FU05). */}
        <Command label="Cari Supplier">
          <CommandInput placeholder="Cari supplier..." className="h-9" />
          <CommandList>
            <CommandEmpty>Tidak ditemukan.</CommandEmpty>
            <CommandGroup>
              <CommandItem value={ALL_SUPPLIERS} onSelect={() => choose(undefined)}>
                <Check aria-hidden="true" className={cn("mr-2 size-3.5 shrink-0", value ? "opacity-0" : "opacity-100")} />
                {ALL_SUPPLIERS}
              </CommandItem>
              {suppliers.map((supplier) => (
                <CommandItem key={supplier.slug} value={supplier.name} onSelect={() => choose(supplier.slug)}>
                  <Check aria-hidden="true" className={cn("mr-2 size-3.5 shrink-0", value === supplier.slug ? "opacity-100" : "opacity-0")} />
                  <span className="truncate">{supplier.name}</span>
                  <span className="ml-auto shrink-0 text-[10px] text-muted-foreground">{supplier.country ?? "—"}</span>
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}

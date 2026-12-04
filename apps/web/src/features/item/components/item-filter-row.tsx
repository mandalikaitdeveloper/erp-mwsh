import { Search, X } from "lucide-react";
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from "@/components/ui/input-group";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import type { ItemListType } from "./item-labels";
import type { ItemListState } from "./item-list-state";
import { ItemFilterDialog } from "./item-filter-dialog";

/** The search box (live, DS-G01) and the Filter button of the item list. Other filters sit in the dialog (BR1). */
export function ItemFilterRow({ state, type }: { state: ItemListState; type: ItemListType }) {
  return (
    <div role="group" aria-label="Cari dan Filter Item"
      className="flex flex-wrap items-center gap-2 border-b border-border p-3 sm:p-4">
      <InputGroup className="min-w-0 w-full rounded-md bg-card shadow-none sm:max-w-md">
        <InputGroupAddon><Search aria-hidden="true" className="size-4 text-muted-foreground" /></InputGroupAddon>
        <InputGroupInput placeholder="Cari SKU, nama, satuan, kategori, atau supplier"
          aria-label="Cari SKU, nama, satuan, kategori, atau supplier"
          value={state.search} className="h-9 text-sm" onChange={(event) => state.setSearch(event.target.value)} />
        {state.search && (
          <InputGroupAddon align="inline-end">
            <Tooltip>
              <TooltipTrigger asChild>
                <InputGroupButton size="icon-xs" aria-label="Kosongkan Pencarian" onClick={() => state.setSearch("")}>
                  <X aria-hidden="true" className="size-4" />
                </InputGroupButton>
              </TooltipTrigger>
              <TooltipContent>Kosongkan pencarian</TooltipContent>
            </Tooltip>
          </InputGroupAddon>
        )}
      </InputGroup>
      <ItemFilterDialog state={state} type={type} />
    </div>
  );
}

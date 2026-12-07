import { useState } from "react";
import { ChevronDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { StatusPill } from "@/components/ui/status-pill";
import { useDebounce } from "@/shared/hooks";
import type { ResponseProductionRecipeLookupItemDTO } from "@erp/shared/production/recipe/recipe.schema";
import { useRecipeComponentLookup } from "../use.recipe";

type Props = {
  selectedLabel: string | null;
  /** The FG item being edited; the lookup leaves it out (BR6). A create has no item yet, so the lookup sends no id. */
  recipeItemId?: string;
  disabled: boolean;
  onSelect: (item: ResponseProductionRecipeLookupItemDTO) => void;
};

/** The options. Mounted only while the popover is open, so a closed line sends no lookup request. */
function RecipeComponentOptions({ recipeItemId, onSelect }: { recipeItemId?: string; onSelect: (item: ResponseProductionRecipeLookupItemDTO) => void }) {
  const [search, setSearch] = useState("");
  const debounced = useDebounce(search, 300);
  const lookup = useRecipeComponentLookup({
    search: debounced || undefined,
    ...(recipeItemId === undefined ? {} : { recipe_item_id: recipeItemId }),
    take: 20,
  });
  const items = lookup.data?.items ?? [];

  return (
    <div className="flex flex-col gap-2">
      <Input
        aria-label="Cari bahan"
        placeholder="Cari SKU atau nama bahan"
        value={search}
        onChange={(event) => setSearch(event.target.value)}
      />
      {lookup.isError && <p className="text-xs text-destructive">Bahan tidak dapat dimuat.</p>}
      {!lookup.isError && !lookup.isLoading && items.length === 0 && <p className="text-xs text-muted-foreground">Bahan tidak ditemukan.</p>}
      <div className="flex max-h-64 flex-col gap-1 overflow-y-auto">
        {items.map((item) => (
          <Button key={item.item_id} type="button" variant="ghost" className="h-auto justify-start gap-2 py-2 text-left" onClick={() => onSelect(item)}>
            <span className="font-mono text-xs font-bold">{item.sku}</span>
            <span className="truncate text-sm">{item.name}</span>
            <StatusPill className="border-border bg-card text-muted-foreground">{item.type}</StatusPill>
          </Button>
        ))}
      </div>
    </div>
  );
}

/** The component combobox of one line (ui.md, Edit sheet): RM items and bought FG items, with server search. */
export function RecipeComponentPicker({ selectedLabel, recipeItemId, disabled, onSelect }: Props) {
  const [open, setOpen] = useState(false);

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button type="button" variant="outline" role="combobox" aria-expanded={open} aria-label="Pilih bahan" disabled={disabled}
          className="h-9 w-full justify-between px-3 font-normal">
          <span className="truncate text-sm">{selectedLabel ?? "Pilih bahan"}</span>
          <ChevronDown aria-hidden="true" className="size-4 opacity-50" />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-96 p-2">
        {open && (
          <RecipeComponentOptions
            recipeItemId={recipeItemId}
            onSelect={(item) => {
              onSelect(item);
              setOpen(false);
            }}
          />
        )}
      </PopoverContent>
    </Popover>
  );
}

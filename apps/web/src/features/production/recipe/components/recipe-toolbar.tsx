import { Search } from "lucide-react";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import type { RecipeFilterValues } from "../recipe-search";
import { RecipeFilterDialog } from "./recipe-filter-dialog";

/** The search box (live, debounced) and the Filter button of a recipe tab (DS-G01). */
export function RecipeToolbar({ title, search, filters, onApplyFilters, onResetFilters }: {
  title: string;
  search: { value: string; setValue: (value: string) => void };
  filters: RecipeFilterValues;
  onApplyFilters: (next: RecipeFilterValues) => void;
  onResetFilters: () => void;
}) {
  return (
    <div role="group" aria-label={`Cari dan Filter ${title}`} className="flex flex-wrap items-center gap-2 border-b border-border p-3 sm:p-4">
      <InputGroup className="min-w-0 w-full rounded-md bg-card shadow-none sm:max-w-md">
        <InputGroupAddon><Search aria-hidden="true" className="size-4 text-muted-foreground" /></InputGroupAddon>
        <InputGroupInput
          placeholder="Cari SKU atau nama FG, SKU atau nama bahan"
          aria-label={`Cari ${title}`}
          value={search.value}
          className="h-9 text-sm"
          onChange={(event) => search.setValue(event.target.value)}
        />
      </InputGroup>
      <RecipeFilterDialog values={filters} onApply={onApplyFilters} onReset={onResetFilters} />
    </div>
  );
}

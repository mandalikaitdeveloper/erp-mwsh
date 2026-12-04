import { useState } from "react";
import { SlidersHorizontal } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useItemCategories } from "@/features/item/category/use-item-categories";
import { useSizeSelector } from "@/features/master/size/use.size-picker";
import { countRecipeFilters, type RecipeFilterValues } from "../recipe-search";

const ALL = "ALL";

// BR5: the status filter offers ACTIVE and DISCONTINUE only (ui.md, List). NEW_LAUNCHING is never offered.
const STATUS_OPTIONS = [
  { value: "ACTIVE", label: "Active" },
  { value: "DISCONTINUE", label: "Discontinue" },
] as const;

interface SelectOption { value: string; label: string }

function FilterSelect({ label, allLabel, value, options, onChange }: {
  label: string;
  allLabel: string;
  value: string;
  options: readonly SelectOption[];
  onChange: (value: string) => void;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-xs font-semibold text-muted-foreground">{label}</span>
      <Select value={value} onValueChange={onChange}>
        <SelectTrigger aria-label={label} className="h-9 w-full bg-card">
          <SelectValue placeholder={allLabel} />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={ALL}>{allLabel}</SelectItem>
          {options.map((option) => (
            <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

function FilterFields({ draft, onChange }: { draft: RecipeFilterValues; onChange: (next: Partial<RecipeFilterValues>) => void }) {
  const categories = useItemCategories();
  const sizes = useSizeSelector({ take: 500 });
  const categoryOptions: SelectOption[] = (categories.data ?? []).map((category) => ({ value: String(category.id), label: category.name }));
  return (
    <>
      <FilterSelect label="Kategori" allLabel="Semua Kategori"
        value={draft.category_id === undefined ? ALL : String(draft.category_id)} options={categoryOptions}
        onChange={(value) => onChange({ category_id: value === ALL ? undefined : Number(value) })} />
      <FilterSelect label="Ukuran" allLabel="Semua Ukuran"
        value={draft.size === undefined ? ALL : String(draft.size)} options={sizes.options}
        onChange={(value) => onChange({ size: value === ALL ? undefined : Number(value) })} />
      <FilterSelect label="Status FG" allLabel="Semua status"
        value={draft.status ?? ALL} options={STATUS_OPTIONS}
        onChange={(value) => onChange({ status: STATUS_OPTIONS.find((option) => option.value === value)?.value })} />
    </>
  );
}

/**
 * The Filter button of a recipe tab and its dialog "Filter Produk" (ui.md, List). The dialog edits a draft;
 * Terapkan writes it to the URL (DS-G01).
 */
export function RecipeFilterDialog({ values, onApply, onReset }: {
  values: RecipeFilterValues;
  onApply: (filters: RecipeFilterValues) => void;
  onReset: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<RecipeFilterValues>(values);
  const activeCount = countRecipeFilters(values);

  const handleOpenChange = (next: boolean) => {
    if (next) setDraft(values);
    setOpen(next);
  };
  const changeDraft = (next: Partial<RecipeFilterValues>) => setDraft((prev) => ({ ...prev, ...next }));
  const apply = () => {
    onApply(draft);
    setOpen(false);
  };
  const reset = () => {
    setDraft({});
    onReset();
    setOpen(false);
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogTrigger asChild>
        <Button type="button" variant={activeCount > 0 ? "default" : "outline"} size="sm" className="h-9 font-bold">
          <SlidersHorizontal aria-hidden="true" className="size-4" />
          Filter
          {activeCount > 0 && (
            <>
              {" "}
              <Badge variant="secondary" className="h-5 min-w-5 px-1.5 text-[10px] font-black">{activeCount}</Badge>
            </>
          )}
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Filter Produk</DialogTitle>
        </DialogHeader>
        <div className="@container py-4">
          <div className="grid grid-cols-1 gap-4 @md:grid-cols-2">
            <FilterFields draft={draft} onChange={changeDraft} />
          </div>
        </div>
        <DialogFooter className="flex flex-row items-center justify-between gap-2 border-t pt-4 sm:justify-between">
          <Button variant="ghost" size="sm" disabled={countRecipeFilters(draft) === 0} onClick={reset}>Reset Semua</Button>
          <div className="flex items-center gap-2">
            <Button variant="ghost" size="sm" onClick={() => setOpen(false)}>Batal</Button>
            <Button size="sm" onClick={apply}>Terapkan</Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

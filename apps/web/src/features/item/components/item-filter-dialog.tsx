import { useState, type ReactNode } from "react";
import { SlidersHorizontal } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Can } from "@/components/auth/can";
import { PERMISSIONS } from "@/shared/permissions";
import { useSizeSelector } from "@/features/master/size/use.size-picker";
import { useUnitSelector } from "@/features/master/unit/use.unit-picker";
import { useItemCategories } from "../category/use-item-categories";
import {
  ITEM_ENTITY_LABEL, ITEM_GENDER_OPTIONS, ITEM_STATUS_OPTIONS, type ItemListType,
} from "./item-labels";
import { countItemFilters, type ItemFilterValues, type ItemListState } from "./item-list-state";
import { ItemForecastGroupPicker } from "./item-forecast-group-picker";
import { ItemSupplierFilter } from "./item-supplier-filter";

const ALL = "ALL";
const YES_NO_OPTIONS = [{ value: "true", label: "Ya" }, { value: "false", label: "Tidak" }];

interface SelectOption { value: string; label: string }

function FilterField({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-xs font-semibold text-muted-foreground">{label}</span>
      {children}
    </div>
  );
}

/** One draft select. The value ALL clears its filter. The change stays in the draft until Terapkan. */
function FilterSelect({ label, allLabel, value, options, onChange }: {
  label: string;
  allLabel: string;
  value: string;
  options: readonly SelectOption[];
  onChange: (value: string) => void;
}) {
  return (
    <FilterField label={label}>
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
    </FilterField>
  );
}

type DraftChange = (next: Partial<ItemFilterValues>) => void;

const NO_GROUP = "none";

/** Grup Forecast (BR12): the groups, and Tanpa grup for the items without one. The group list needs `forecast:read`. */
function ForecastGroupFilter({ draft, onChange }: { draft: ItemFilterValues; onChange: DraftChange }) {
  const [pickedName, setPickedName] = useState<{ id: string; name: string }>();
  const value = draft.forecast_group_id ?? ALL;
  const pickedLabel = pickedName?.id === value ? pickedName.name : "Grup terpilih";
  return (
    <FilterField label="Grup Forecast">
      <ItemForecastGroupPicker ariaLabel="Grup Forecast" placeholder="Semua Grup Forecast"
        value={value}
        leadingOptions={[{ value: ALL, label: "Semua Grup Forecast" }, { value: NO_GROUP, label: "Tanpa grup" }]}
        selectedLabel={value === ALL || value === NO_GROUP ? undefined : pickedLabel}
        onChange={(key, group) => {
          if (group) setPickedName({ id: group.id, name: group.name });
          if (key === ALL || key === NO_GROUP || group) onChange({ forecast_group_id: key === ALL ? undefined : key });
        }} />
    </FilterField>
  );
}

/** The FG-only filters: Rencanakan Pembelian, Ukuran, Gender (BR27), and Grup Forecast (BR12). */
function FgFilterFields({ draft, onChange }: { draft: ItemFilterValues; onChange: DraftChange }) {
  const sizes = useSizeSelector();
  return (
    <>
      <FilterSelect label="Rencanakan Pembelian" allLabel="Semua Rencanakan Pembelian"
        value={draft.plan_purchase === undefined ? ALL : String(draft.plan_purchase)} options={YES_NO_OPTIONS}
        onChange={(value) => onChange({ plan_purchase: value === ALL ? undefined : value === "true" })} />
      <FilterSelect label="Ukuran" allLabel="Semua Ukuran"
        value={draft.size === undefined ? ALL : String(draft.size)} options={sizes.options}
        onChange={(value) => onChange({ size: value === ALL ? undefined : Number(value) })} />
      <FilterSelect label="Gender" allLabel="Semua Gender"
        value={draft.gender ?? ALL} options={ITEM_GENDER_OPTIONS}
        onChange={(value) => onChange({ gender: ITEM_GENDER_OPTIONS.find((option) => option.value === value)?.value })} />
      <Can perm={PERMISSIONS.forecast.read}>
        <ForecastGroupFilter draft={draft} onChange={onChange} />
      </Can>
    </>
  );
}

/** The filter fields in the old row order: Kategori, Status, Satuan, Others, Supplier, then the FG fields. */
function ItemFilterFields({ type, draft, onChange }: { type: ItemListType; draft: ItemFilterValues; onChange: DraftChange }) {
  const categories = useItemCategories();
  const units = useUnitSelector({ take: 100 });
  return (
    <>
      <FilterSelect label="Kategori" allLabel="Semua Kategori"
        value={draft.category_id === undefined ? ALL : String(draft.category_id)}
        options={(categories.data ?? []).map((category) => ({ value: String(category.id), label: category.name }))}
        onChange={(value) => onChange({ category_id: value === ALL ? undefined : Number(value) })} />
      <FilterSelect label="Status" allLabel="Semua Status"
        value={draft.status ?? ALL} options={ITEM_STATUS_OPTIONS}
        onChange={(value) => onChange({ status: ITEM_STATUS_OPTIONS.find((option) => option.value === value)?.value })} />
      <FilterSelect label="Satuan" allLabel="Semua Satuan"
        value={draft.unit_id === undefined ? ALL : String(draft.unit_id)}
        options={(units.data?.items ?? []).map((unit) => ({ value: String(unit.id), label: unit.name }))}
        onChange={(value) => onChange({ unit_id: value === ALL ? undefined : Number(value) })} />
      <FilterSelect label="Others" allLabel="Semua Others"
        value={draft.is_others === undefined ? ALL : String(draft.is_others)} options={YES_NO_OPTIONS}
        onChange={(value) => onChange({ is_others: value === ALL ? undefined : value === "true" })} />
      <FilterField label="Supplier">
        <ItemSupplierFilter value={draft.supplier_slug} onChange={(supplier_slug) => onChange({ supplier_slug })} />
      </FilterField>
      {type === "fg" && <FgFilterFields draft={draft} onChange={onChange} />}
    </>
  );
}

/** The Filter button of the item list and its dialog. The dialog edits a draft; Terapkan writes it to the URL (BR1). */
export function ItemFilterDialog({ state, type }: { state: ItemListState; type: ItemListType }) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<ItemFilterValues>(state.filters);
  const activeCount = state.filterCount;

  const handleOpenChange = (next: boolean) => {
    if (next) setDraft(state.filters);
    setOpen(next);
  };
  const changeDraft: DraftChange = (next) => setDraft((prev) => ({ ...prev, ...next }));
  const apply = () => {
    state.applyFilters(draft);
    setOpen(false);
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogTrigger asChild>
        <Button type="button" variant={activeCount > 0 ? "default" : "outline"} size="sm"
          className="h-9 font-bold">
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
          <DialogTitle>Filter {ITEM_ENTITY_LABEL[type]}</DialogTitle>
        </DialogHeader>
        <div className="@container py-4">
          <div className="grid grid-cols-1 gap-4 @md:grid-cols-2">
            <ItemFilterFields type={type} draft={draft} onChange={changeDraft} />
          </div>
        </div>
        <DialogFooter className="flex flex-row items-center justify-between gap-2 border-t pt-4 sm:justify-between">
          <Button variant="ghost" size="sm" disabled={countItemFilters(draft) === 0} onClick={() => setDraft({})}>
            Reset Semua
          </Button>
          <div className="flex items-center gap-2">
            <Button variant="ghost" size="sm" onClick={() => setOpen(false)}>Batal</Button>
            <Button size="sm" onClick={apply}>Terapkan</Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

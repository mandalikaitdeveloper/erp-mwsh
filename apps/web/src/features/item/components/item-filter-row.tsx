import { Search, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from "@/components/ui/input-group";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useUnitSelector } from "@/features/master/unit/use.unit-picker";
import { ITEM_GENDER_OPTIONS, ITEM_STATUS_OPTIONS, type ItemListType } from "./item-labels";
import type { ItemListState } from "./item-list-state";
import { useItemCategories } from "../category/use-item-categories";

const ALL = "ALL";

// Five filter columns for FG (category, status, unit, Others, gender); four for RM (no gender).
const FILTER_GRID: Record<ItemListType, string> = {
  fg: "xl:grid-cols-[minmax(12rem,2fr)_repeat(5,minmax(8rem,1fr))_auto]",
  rm: "xl:grid-cols-[minmax(12rem,2fr)_repeat(4,minmax(8rem,1fr))_auto]",
};

/** Search and filters (BR27). Each change goes to the URL at once (no apply button). Gender is FG only. */
export function ItemFilterRow({ state, type }: { state: ItemListState; type: ItemListType }) {
  const categories = useItemCategories();
  const units = useUnitSelector({ take: 100 });

  return (
    <div role="group" aria-label="Cari dan Filter Item"
      className={`grid grid-cols-2 items-start gap-2 border-b border-border p-3 sm:p-4 ${FILTER_GRID[type]}`}>
      <InputGroup className="col-span-2 min-w-0 rounded-md bg-card shadow-none xl:col-span-1">
        <InputGroupAddon><Search aria-hidden="true" className="size-4 text-muted-foreground" /></InputGroupAddon>
        <InputGroupInput placeholder="Cari SKU atau nama" aria-label="Cari SKU atau nama"
          value={state.search} className="h-9 text-sm" onChange={(event) => state.setSearch(event.target.value)} />
        {state.search && (
          <InputGroupAddon align="inline-end">
            <InputGroupButton size="icon-xs" aria-label="Hapus Kata Kunci" onClick={() => state.setSearch("")}>
              <X aria-hidden="true" className="size-4" />
            </InputGroupButton>
          </InputGroupAddon>
        )}
      </InputGroup>
      <Select value={state.categoryId ? String(state.categoryId) : ALL}
        onValueChange={(value) => state.setCategoryId(value === ALL ? undefined : Number(value))}>
        <SelectTrigger aria-label="Kategori" className="h-9 w-full bg-card">
          <SelectValue placeholder="Semua Kategori" />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={ALL}>Semua Kategori</SelectItem>
          {(categories.data ?? []).map((category) => (
            <SelectItem key={category.id} value={String(category.id)}>{category.name}</SelectItem>
          ))}
        </SelectContent>
      </Select>
      <Select value={state.status ?? ALL}
        onValueChange={(value) => state.setStatus(ITEM_STATUS_OPTIONS.find((option) => option.value === value)?.value)}>
        <SelectTrigger aria-label="Status" className="h-9 w-full bg-card">
          <SelectValue placeholder="Semua Status" />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={ALL}>Semua Status</SelectItem>
          {ITEM_STATUS_OPTIONS.map((option) => (
            <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>
          ))}
        </SelectContent>
      </Select>
      <Select value={state.unitId ? String(state.unitId) : ALL}
        onValueChange={(value) => state.setUnitId(value === ALL ? undefined : Number(value))}>
        <SelectTrigger aria-label="Satuan" className="h-9 w-full bg-card">
          <SelectValue placeholder="Semua Satuan" />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={ALL}>Semua Satuan</SelectItem>
          {(units.data?.items ?? []).map((unit) => (
            <SelectItem key={unit.id} value={String(unit.id)}>{unit.name}</SelectItem>
          ))}
        </SelectContent>
      </Select>
      <Select value={state.isOthers === undefined ? ALL : String(state.isOthers)}
        onValueChange={(value) => state.setIsOthers(value === ALL ? undefined : value === "true")}>
        <SelectTrigger aria-label="Others" className="h-9 w-full bg-card">
          <SelectValue placeholder="Semua Others" />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={ALL}>Semua Others</SelectItem>
          <SelectItem value="true">Ya</SelectItem>
          <SelectItem value="false">Tidak</SelectItem>
        </SelectContent>
      </Select>
      {type === "fg" && (
        <Select value={state.gender ?? ALL}
          onValueChange={(value) => state.setGender(ITEM_GENDER_OPTIONS.find((option) => option.value === value)?.value)}>
          <SelectTrigger aria-label="Gender" className="h-9 w-full bg-card">
            <SelectValue placeholder="Semua Gender" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>Semua Gender</SelectItem>
            {ITEM_GENDER_OPTIONS.map((option) => (
              <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      )}
      {state.hasFilters && (
        <Button type="button" variant="ghost" size="sm" className="h-9 justify-self-start" onClick={state.resetFilters}>
          Atur Ulang
        </Button>
      )}
    </div>
  );
}

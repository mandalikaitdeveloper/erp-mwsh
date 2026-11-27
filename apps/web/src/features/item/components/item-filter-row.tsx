import { Search, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from "@/components/ui/input-group";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ITEM_STATUS_OPTIONS } from "./item-labels";
import type { ItemListState } from "./item-list-state";
import { useItemCategories } from "../category/use-item-categories";

const ALL = "ALL";

/** Search, category, and status filters. Each change goes to the URL at once (no apply button). */
export function ItemFilterRow({ state }: { state: ItemListState }) {
  const categories = useItemCategories();

  return (
    <div role="group" aria-label="Cari dan Filter Item"
      className="grid grid-cols-2 items-start gap-2 border-b border-border p-3 sm:p-4 xl:grid-cols-[minmax(12rem,2fr)_repeat(2,minmax(8rem,1fr))_auto]">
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
      {state.hasFilters && (
        <Button type="button" variant="ghost" size="sm" className="h-9 justify-self-start" onClick={state.resetFilters}>
          Atur Ulang
        </Button>
      )}
    </div>
  );
}

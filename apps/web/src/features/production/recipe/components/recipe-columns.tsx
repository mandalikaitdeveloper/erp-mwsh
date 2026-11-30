import type { ColumnDef, Row } from "@tanstack/react-table";
import { ChevronRight, Ellipsis } from "lucide-react";
import { Can } from "@/components/auth/can";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { StatusPill } from "@/components/ui/status-pill";
import { SortableHeader } from "@/components/ui/table/sortable";
import { PERMISSIONS } from "@/shared/permissions";
import { cn, formatWib } from "@/lib/utils";
import type { QueryProductionRecipeDTO, ResponseProductionRecipeListItemDTO } from "@erp/shared/production/recipe/recipe.schema";
import type { RecipeTableScope } from "../recipe-search";
import { recipeBomColumns } from "./recipe-bom-columns";

type RecipeItem = ResponseProductionRecipeListItemDTO;
export type RecipeSortKey = NonNullable<QueryProductionRecipeDTO["sortBy"]>;

export type RecipeSort = {
  sortBy: RecipeSortKey;
  sortOrder: "asc" | "desc";
  onSort: (key: RecipeSortKey) => void;
};

/** Row actions. `onEdit` and `onDelete` come with the edit sheet (T21); without them the menu omits the item. */
export type RecipeRowActions = {
  onPrintOne: (itemId: string) => void;
  printDisabled: boolean;
  onEdit?: (row: RecipeItem) => void;
  onDelete?: (row: RecipeItem) => void;
};

export type RecipeColumnContext = {
  sort: RecipeSort;
  actions: RecipeRowActions;
  horizon: number;
};

function DiscontinuePill() {
  return <StatusPill className="border-destructive/25 bg-destructive/10 text-destructive">Discontinue</StatusPill>;
}

/** The menu "Pilih aksi" of one row (DS-G04). Its name holds the SKU. */
function RecipeRowMenu({ row, scope, actions }: { row: Row<RecipeItem>; scope: RecipeTableScope; actions: RecipeRowActions }) {
  const item = row.original;
  const editLabel = scope === "missing" ? "Buat Resep" : "Ubah Resep";
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button type="button" variant="ghost" size="icon" className="size-8" aria-label={`Pilih aksi ${item.sku}`}>
          <Ellipsis aria-hidden="true" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {actions.onEdit && (
          <Can perm={PERMISSIONS.production.recipeWrite}>
            <DropdownMenuItem onSelect={() => actions.onEdit?.(item)}>{editLabel}</DropdownMenuItem>
          </Can>
        )}
        {scope === "recipes" && (
          <DropdownMenuItem disabled={actions.printDisabled} onSelect={() => actions.onPrintOne(item.item_id)}>Print PDF</DropdownMenuItem>
        )}
        {scope === "recipes" && actions.onDelete && (
          <Can perm={PERMISSIONS.production.recipeWrite}>
            <DropdownMenuSeparator />
            <DropdownMenuItem className="text-destructive focus:text-destructive" onSelect={() => actions.onDelete?.(item)}>Hapus Resep</DropdownMenuItem>
          </Can>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function recipeProductionColumn(sort: RecipeSort): ColumnDef<RecipeItem> {
  return {
    id: "product",
    meta: { label: "Produk" },
    header: () => (
      <SortableHeader label="Produk" sortKey="name" activeSortBy={sort.sortBy} activeSortOrder={sort.sortOrder} onSort={() => sort.onSort("name")} />
    ),
    // ui.md: the legacy combined cell "Produk" (DS-G02 deviation, user decision Q2).
    cell: ({ row }) => (
      <div className="min-w-44 space-y-2 py-2">
        <p className="text-sm font-bold uppercase text-foreground">{row.original.name}</p>
        <div className="flex flex-wrap gap-1">
          <StatusPill className="border-border bg-muted font-mono text-muted-foreground">{row.original.sku}</StatusPill>
          {row.original.status === "DISCONTINUE" && <DiscontinuePill />}
          <StatusPill className="border-info/25 bg-info/10 text-info">{row.original.unit}</StatusPill>
        </div>
      </div>
    ),
  };
}

function materialsColumn(): ColumnDef<RecipeItem> {
  return {
    id: "materials",
    meta: { label: "Materials" },
    enableSorting: false,
    header: "Materials",
    cell: ({ row }) => (
      <Button type="button" variant="outline" size="sm" className="gap-1.5 text-xs font-bold" aria-expanded={row.getIsExpanded()}
        onClick={row.getToggleExpandedHandler()}>
        {`${row.original.line_count} bahan`}
        <ChevronRight aria-hidden="true" className={cn("size-3 transition-transform", row.getIsExpanded() && "rotate-90")} />
      </Button>
    ),
  };
}

function recipeTabColumns(context: RecipeColumnContext): ColumnDef<RecipeItem>[] {
  return [
    recipeProductionColumn(context.sort),
    materialsColumn(),
    ...recipeBomColumns(context.horizon),
    {
      id: "actions",
      meta: { label: "Aksi" },
      enableSorting: false,
      header: "Aksi",
      cell: ({ row }) => <div className="flex justify-end"><RecipeRowMenu row={row} scope="recipes" actions={context.actions} /></div>,
    },
  ];
}

/** The tab "Belum Ada Resep": a copy of the legacy list, without the expand column and the BOM columns (ui.md). */
function missingTabColumns(context: RecipeColumnContext): ColumnDef<RecipeItem>[] {
  const { sort } = context;
  return [
    {
      id: "sku",
      meta: { label: "SKU" },
      header: () => <SortableHeader label="SKU" sortKey="sku" activeSortBy={sort.sortBy} activeSortOrder={sort.sortOrder} onSort={() => sort.onSort("sku")} />,
      cell: ({ row }) => <span className="font-mono text-sm font-bold text-foreground">{row.original.sku}</span>,
    },
    {
      id: "name",
      meta: { label: "Nama" },
      enableSorting: false,
      header: "Nama",
      cell: ({ row }) => (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm text-foreground">{row.original.name}</span>
          {row.original.status === "DISCONTINUE" && <DiscontinuePill />}
        </div>
      ),
    },
    { id: "unit", meta: { label: "Satuan" }, enableSorting: false, header: "Satuan", cell: ({ row }) => row.original.unit },
    {
      id: "line_count",
      meta: { label: "Baris Bahan" },
      enableSorting: false,
      header: "Baris Bahan",
      cell: () => <StatusPill className="border-border bg-muted text-muted-foreground">Belum Ada Resep</StatusPill>,
    },
    {
      id: "updated_at",
      meta: { label: "Terakhir Update" },
      header: () => (
        <SortableHeader label="Terakhir Update" sortKey="updated_at" activeSortBy={sort.sortBy} activeSortOrder={sort.sortOrder} onSort={() => sort.onSort("updated_at")} />
      ),
      cell: ({ row }) => <span className="text-xs text-muted-foreground">{formatWib(row.original.updated_at)}</span>,
    },
    {
      id: "actions",
      meta: { label: "Aksi" },
      enableSorting: false,
      header: "Aksi",
      cell: ({ row }) => <div className="flex justify-end"><RecipeRowMenu row={row} scope="missing" actions={context.actions} /></div>,
    },
  ];
}

export function recipeColumns(scope: RecipeTableScope, context: RecipeColumnContext): ColumnDef<RecipeItem>[] {
  return scope === "recipes" ? recipeTabColumns(context) : missingTabColumns(context);
}

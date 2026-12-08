import type { ColumnDef } from "@tanstack/react-table";
import type { ResponseItemDTO } from "@erp/shared/item/item.schema";
import { StatusPill } from "@/components/ui/status-pill";
import { SortableHeader } from "@/components/ui/table/sortable";
import { formatNumber, formatWib } from "@/lib/utils";
import {
  ITEM_EDIT_LABEL, ITEM_GENDER_LABEL, ITEM_STATUS_LABEL, type ItemListType, type ItemStatus,
} from "../item-labels";
import { ItemRowActions, type ItemRowActionsProps } from "./row-actions";
import { ItemSupplierCell } from "./item-supplier-cell";

interface ItemColumnsProps extends Omit<ItemRowActionsProps, "row" | "editLabel"> {
  type: ItemListType;
  sortBy?: string;
  sortOrder?: "asc" | "desc";
  onSort: (key: string) => void;
}

const STATUS_TONE: Record<ItemStatus, string> = {
  ACTIVE: "border-success/25 bg-success/10 text-success",
  NEW_LAUNCHING: "border-primary/25 bg-primary/10 text-primary",
  DISCONTINUE: "border-border bg-muted text-muted-foreground",
};

// Column headers are written in title case; the header style applies the visual casing (W02).
function headerText(label: string) {
  return () => <span className="text-[10px] font-bold uppercase">{label}</span>;
}

function numericHeader(label: string) {
  return () => <span className="ml-auto text-right text-[10px] font-bold uppercase">{label}</span>;
}

// Numbers align right with their header (DS-G03, DS-T02).
const numericCell = () => "text-right tabular-nums";

function numberOrDash(value: number | null) {
  return value === null ? "—" : formatNumber(value);
}

/** Columns of one list. FG shows size and gender; RM shows min stock and others (ui.md). */
export function ItemColumns({ type, sortBy, sortOrder, onSort, ...actions }: ItemColumnsProps): ColumnDef<ResponseItemDTO>[] {
  const sortable = (label: string, sortKey: string) => () => (
    <SortableHeader label={label} sortKey={sortKey} activeSortBy={sortBy} activeSortOrder={sortOrder} onSort={onSort} />
  );
  // BR6: the Others flag is on both lists (ui.md, AC2a, AC9).
  const othersColumn: ColumnDef<ResponseItemDTO> = {
    id: "others",
    meta: { label: "Others" },
    header: headerText("Others"),
    cell: ({ row }) => {
      const { is_others: isOthers } = row.original;
      return <span>{isOthers === null ? "—" : isOthers ? "Ya" : "Tidak"}</span>;
    },
  };
  // BR12: the Utama supplier and the count, with the readable rows on hover. An absent list counts as no rows.
  const supplierColumn: ColumnDef<ResponseItemDTO> = {
    id: "supplier",
    meta: { label: "Supplier" },
    header: headerText("Supplier"),
    cell: ({ row }) => <ItemSupplierCell links={row.original.suppliers ?? []} />,
  };
  // BR11: the FG setting. An absent value counts as Tidak (ui.md, ResponseItemSchema N3).
  const planColumn: ColumnDef<ResponseItemDTO> = {
    id: "plan_purchase",
    meta: { label: "Rencanakan Pembelian" },
    header: headerText("Rencanakan Pembelian"),
    cell: ({ row }) => <span>{row.original.plan_purchase ? "Ya" : "Tidak"}</span>,
  };
  // BR12: the Forecast Group of the FG item. An item without a group, or a response without the block, shows a dash.
  const forecastGroupColumn: ColumnDef<ResponseItemDTO> = {
    id: "forecast_group",
    meta: { label: "Grup Forecast" },
    header: headerText("Grup Forecast"),
    cell: ({ row }) => <span>{row.original.forecast?.group?.name ?? "—"}</span>,
  };
  const typeColumns: ColumnDef<ResponseItemDTO>[] = type === "fg"
    ? [
      {
        id: "size",
        meta: { label: "Ukuran", getCellClassName: numericCell },
        header: numericHeader("Ukuran"),
        cell: ({ row }) => <span className="tabular-nums">{numberOrDash(row.original.size)}</span>,
      },
      {
        id: "gender",
        meta: { label: "Gender" },
        header: headerText("Gender"),
        cell: ({ row }) => <span>{row.original.gender ? ITEM_GENDER_LABEL[row.original.gender] : "—"}</span>,
      },
      othersColumn,
      forecastGroupColumn,
    ]
    : [
      {
        id: "min_stock",
        meta: { label: "Min Stock", getCellClassName: numericCell },
        header: numericHeader("Min Stock"),
        cell: ({ row }) => <span className="tabular-nums">{numberOrDash(row.original.min_stock)}</span>,
      },
      othersColumn,
    ];

  return [
    {
      id: "sku",
      meta: { label: "SKU" },
      // The identifier stays visible in every view (DS-G02).
      enableHiding: false,
      header: sortable("SKU", "sku"),
      cell: ({ row }) => <span className="font-bold text-foreground">{row.original.sku}</span>,
    },
    {
      id: "name",
      meta: { label: "Nama" },
      header: sortable("Nama", "name"),
      cell: ({ row }) => <span>{row.original.name}</span>,
    },
    {
      id: "category",
      meta: { label: "Kategori" },
      header: headerText("Kategori"),
      cell: ({ row }) => <span>{row.original.category.name}</span>,
    },
    {
      id: "unit",
      meta: { label: "Satuan" },
      header: headerText("Satuan"),
      cell: ({ row }) => <span>{row.original.unit}</span>,
    },
    ...typeColumns,
    supplierColumn,
    ...(type === "fg" ? [planColumn] : []),
    {
      id: "status",
      meta: { label: "Status" },
      header: sortable("Status", "status"),
      cell: ({ row }) => (
        <StatusPill className={STATUS_TONE[row.original.status]}>{ITEM_STATUS_LABEL[row.original.status]}</StatusPill>
      ),
    },
    {
      id: "updated_at",
      meta: { label: "Diperbarui" },
      header: sortable("Diperbarui", "updated_at"),
      cell: ({ row }) => <span className="whitespace-nowrap text-xs tabular-nums">{formatWib(row.original.updated_at)}</span>,
    },
    {
      id: "actions",
      meta: { label: "Aksi" },
      header: headerText("Aksi"),
      cell: ({ row }) => (
        <ItemRowActions row={row.original} editLabel={ITEM_EDIT_LABEL[type]} {...actions} />
      ),
    },
  ];
}

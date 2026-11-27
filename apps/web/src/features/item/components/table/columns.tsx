import type { ColumnDef } from "@tanstack/react-table";
import type { ResponseItemDTO } from "@erp/shared/item/item.schema";
import { StatusPill } from "@/components/ui/status-pill";
import { SortableHeader } from "@/components/ui/table/sortable";
import { formatNumber, formatWib } from "@/lib/utils";
import {
  ITEM_GENDER_LABEL, ITEM_STATUS_LABEL, type ItemListType, type ItemStatus,
} from "../item-labels";
import { ItemRowActions, type ItemRowActionsProps } from "./row-actions";

interface ItemColumnsProps extends Omit<ItemRowActionsProps, "row"> {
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

function headerText(label: string) {
  return () => <span className="text-[10px] font-bold uppercase">{label}</span>;
}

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
    meta: { label: "OTHERS" },
    header: headerText("OTHERS"),
    cell: ({ row }) => {
      const { is_others: isOthers } = row.original;
      return <span>{isOthers === null ? "—" : isOthers ? "Ya" : "Tidak"}</span>;
    },
  };
  const typeColumns: ColumnDef<ResponseItemDTO>[] = type === "fg"
    ? [
      {
        id: "size",
        meta: { label: "UKURAN" },
        header: headerText("UKURAN"),
        cell: ({ row }) => <span className="tabular-nums">{numberOrDash(row.original.size)}</span>,
      },
      {
        id: "gender",
        meta: { label: "GENDER" },
        header: headerText("GENDER"),
        cell: ({ row }) => <span>{row.original.gender ? ITEM_GENDER_LABEL[row.original.gender] : "—"}</span>,
      },
      othersColumn,
    ]
    : [
      {
        id: "min_stock",
        meta: { label: "MIN STOCK" },
        header: headerText("MIN STOCK"),
        cell: ({ row }) => <span className="tabular-nums">{numberOrDash(row.original.min_stock)}</span>,
      },
      othersColumn,
    ];

  return [
    {
      id: "sku",
      meta: { label: "SKU" },
      header: sortable("SKU", "sku"),
      cell: ({ row }) => <span className="font-bold text-foreground">{row.original.sku}</span>,
    },
    {
      id: "name",
      meta: { label: "NAMA" },
      header: sortable("NAMA", "name"),
      cell: ({ row }) => <span>{row.original.name}</span>,
    },
    {
      id: "category",
      meta: { label: "KATEGORI" },
      header: headerText("KATEGORI"),
      cell: ({ row }) => <span>{row.original.category.name}</span>,
    },
    {
      id: "unit",
      meta: { label: "SATUAN" },
      header: headerText("SATUAN"),
      cell: ({ row }) => <span>{row.original.unit}</span>,
    },
    ...typeColumns,
    {
      id: "status",
      meta: { label: "STATUS" },
      header: sortable("STATUS", "status"),
      cell: ({ row }) => (
        <StatusPill className={STATUS_TONE[row.original.status]}>{ITEM_STATUS_LABEL[row.original.status]}</StatusPill>
      ),
    },
    {
      id: "updated_at",
      meta: { label: "DIPERBARUI" },
      header: sortable("DIPERBARUI", "updated_at"),
      cell: ({ row }) => <span className="whitespace-nowrap text-xs tabular-nums">{formatWib(row.original.updated_at)}</span>,
    },
    {
      id: "actions",
      meta: { label: "AKSI" },
      header: headerText("AKSI"),
      cell: ({ row }) => (
        <ItemRowActions row={row.original} {...actions} />
      ),
    },
  ];
}

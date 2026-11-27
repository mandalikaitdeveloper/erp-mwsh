import { useRef } from "react";
import type { ColumnDef } from "@tanstack/react-table";
import { Ellipsis, Lock, Pencil } from "lucide-react";
import type { ResponseItemIssuanceItemDTO, ResponseItemIssuanceRekapItemDTO } from "@erp/shared/item/issuance/issuance.schema";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { StatusPill } from "@/components/ui/status-pill";
import { SortableHeader } from "@/components/ui/table/sortable";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { formatNumber, formatWib } from "@/lib/utils";
import { periodShortLabel, type IssuancePeriod } from "./issuance-labels";

export interface IssuanceRowTarget {
  item_id: string;
  sku: string;
  name: string;
}

interface IssuanceColumnsProps<Row> {
  sortBy?: string;
  sortOrder?: "asc" | "desc";
  onSort: (key: string) => void;
  /** Opens the Catat page for the row. Absent without `:write`. */
  onCatat?: (row: Row) => void;
  /** Opens the lock side panel for the row. Absent without `:lock`. */
  onLock?: (row: Row) => void;
}

const headerText = (label: string) => () => <span className="text-[10px] font-bold uppercase">{label}</span>;
const numericHeader = (label: string) => () => <span className="ml-auto text-right text-[10px] font-bold uppercase">{label}</span>;
const numericCell = () => "text-right tabular-nums";

/** The row menu: one "Pilih aksi" menu with the actions the user may run. No destructive action (DS-G04). */
function IssuanceRowActions<Row extends IssuanceRowTarget>({
  row, onCatat, onLock,
}: { row: Row; onCatat?: (row: Row) => void; onLock?: (row: Row) => void }) {
  const afterMenuClose = useRef<(() => void) | null>(null);
  if (!onCatat && !onLock) return null;
  return (
    <DropdownMenu>
      <Tooltip>
        <TooltipTrigger asChild>
          <DropdownMenuTrigger asChild>
            <Button type="button" variant="ghost" size="icon" aria-label={`Pilih aksi untuk ${row.sku}`}>
              <Ellipsis aria-hidden="true" />
            </Button>
          </DropdownMenuTrigger>
        </TooltipTrigger>
        <TooltipContent>Pilih aksi</TooltipContent>
      </Tooltip>
      <DropdownMenuContent align="end" onCloseAutoFocus={(event) => {
        const action = afterMenuClose.current;
        if (!action) return;
        event.preventDefault();
        afterMenuClose.current = null;
        action();
      }}>
        {onCatat && (
          <DropdownMenuItem onSelect={() => { afterMenuClose.current = () => onCatat(row); }}>
            <Pencil aria-hidden="true" /> Catat
          </DropdownMenuItem>
        )}
        {onLock && (
          <DropdownMenuItem onSelect={() => { afterMenuClose.current = () => onLock(row); }}>
            <Lock aria-hidden="true" /> Kunci atau Buka Kunci
          </DropdownMenuItem>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function lockedColumn<Row extends { locked_at: string | Date | null }>(): ColumnDef<Row> {
  return {
    id: "locked",
    meta: { label: "Kunci" },
    header: headerText("Kunci"),
    cell: ({ row }) => (row.original.locked_at
      ? <StatusPill className="border-warning/25 bg-warning/10 text-warning">Terkunci</StatusPill>
      : <span className="text-muted-foreground">—</span>),
  };
}

function actionsColumn<Row extends IssuanceRowTarget>({ onCatat, onLock }: Pick<IssuanceColumnsProps<Row>, "onCatat" | "onLock">): ColumnDef<Row> {
  return {
    id: "actions",
    meta: { label: "Aksi" },
    header: headerText("Aksi"),
    cell: ({ row }) => <IssuanceRowActions row={row.original} onCatat={onCatat} onLock={onLock} />,
  };
}

function leadColumns<Row extends IssuanceRowTarget & { unit: string }>(
  { sortBy, sortOrder, onSort }: Pick<IssuanceColumnsProps<Row>, "sortBy" | "sortOrder" | "onSort">,
): ColumnDef<Row>[] {
  const sortable = (label: string, key: string) => () => (
    <SortableHeader label={label} sortKey={key} activeSortBy={sortBy} activeSortOrder={sortOrder} onSort={onSort} />
  );
  return [
    {
      id: "sku",
      meta: { label: "SKU" },
      // The identifier stays visible in every view (DS-G02).
      enableHiding: false,
      header: sortable("SKU", "sku"),
      cell: ({ row }) => <span className="font-bold text-foreground">{row.original.sku}</span>,
    },
    { id: "name", meta: { label: "Nama" }, header: sortable("Nama", "name"), cell: ({ row }) => <span>{row.original.name}</span> },
    { id: "unit", meta: { label: "Satuan" }, header: headerText("Satuan"), cell: ({ row }) => <span>{row.original.unit}</span> },
  ];
}

const quantityCell = (qty: number | undefined) => <span className="tabular-nums">{formatNumber(qty ?? 0)}</span>;

/** The months of the shown rows, ascending. The server decides the range, so the columns follow the response. */
export function periodsOf(rows: readonly ResponseItemIssuanceItemDTO[]): IssuancePeriod[] {
  const seen = new Map<number, IssuancePeriod>();
  for (const row of rows) {
    for (const { year, month } of row.period_qtys) seen.set(year * 12 + month, { year, month });
  }
  return [...seen.entries()].sort(([a], [b]) => a - b).map(([, period]) => period);
}

/** The channels of the shown rows, in the order the server sends them. */
export function channelsOf(rows: readonly ResponseItemIssuanceRekapItemDTO[]): Array<{ code: string; name: string }> {
  const seen = new Map<string, string>();
  for (const row of rows) {
    for (const channel of row.channels) if (!seen.has(channel.channel_code)) seen.set(channel.channel_code, channel.channel_name);
  }
  return [...seen.entries()].map(([code, name]) => ({ code, name }));
}

/** Columns of the tab "Per Periode": SKU, name, unit, size (FG), one column per month, total, lock, updated (ui.md). */
export function IssuancePeriodColumns(
  { type, periods, ...rest }: IssuanceColumnsProps<ResponseItemIssuanceItemDTO> & { type: "fg" | "rm"; periods: IssuancePeriod[] },
): ColumnDef<ResponseItemIssuanceItemDTO>[] {
  const sortable = (label: string, key: string) => () => (
    <SortableHeader label={label} sortKey={key} activeSortBy={rest.sortBy} activeSortOrder={rest.sortOrder} onSort={rest.onSort} />
  );
  const sizeColumn: ColumnDef<ResponseItemIssuanceItemDTO>[] = type === "fg" ? [{
    id: "size",
    meta: { label: "Ukuran", getCellClassName: numericCell },
    header: numericHeader("Ukuran"),
    cell: ({ row }) => <span className="tabular-nums">{row.original.size === null ? "—" : formatNumber(row.original.size)}</span>,
  }] : [];
  return [
    ...leadColumns<ResponseItemIssuanceItemDTO>(rest),
    ...sizeColumn,
    ...periods.map<ColumnDef<ResponseItemIssuanceItemDTO>>((period) => ({
      id: `period_${period.year}_${period.month}`,
      meta: { label: periodShortLabel(period), getCellClassName: numericCell },
      header: numericHeader(periodShortLabel(period)),
      cell: ({ row }) => quantityCell(
        row.original.period_qtys.find((entry) => entry.year === period.year && entry.month === period.month)?.qty,
      ),
    })),
    {
      id: "total_qty",
      meta: { label: "Total", getCellClassName: numericCell },
      header: () => (
        <span className="ml-auto"><SortableHeader label="Total" sortKey="total_qty" activeSortBy={rest.sortBy}
          activeSortOrder={rest.sortOrder} onSort={rest.onSort} /></span>
      ),
      cell: ({ row }) => <span className="font-semibold tabular-nums">{formatNumber(row.original.total_qty)}</span>,
    },
    lockedColumn<ResponseItemIssuanceItemDTO>(),
    {
      id: "updated_at",
      meta: { label: "Diperbarui" },
      header: sortable("Diperbarui", "updated_at"),
      cell: ({ row }) => <span className="whitespace-nowrap text-xs tabular-nums">{formatWib(row.original.updated_at)}</span>,
    },
    actionsColumn<ResponseItemIssuanceItemDTO>(rest),
  ];
}

/** Columns of the tab "Rekap Bulanan": SKU, name, unit, one column per channel code, total, lock (ui.md). */
export function IssuanceRekapColumns(
  { channels, ...rest }: IssuanceColumnsProps<ResponseItemIssuanceRekapItemDTO> & { channels: Array<{ code: string; name: string }> },
): ColumnDef<ResponseItemIssuanceRekapItemDTO>[] {
  return [
    ...leadColumns<ResponseItemIssuanceRekapItemDTO>(rest),
    ...channels.map<ColumnDef<ResponseItemIssuanceRekapItemDTO>>((channel) => ({
      id: `channel_${channel.code}`,
      meta: { label: channel.code, getCellClassName: numericCell },
      header: () => (
        <Tooltip>
          <TooltipTrigger asChild>
            <span className="ml-auto text-right text-[10px] font-bold uppercase">{channel.code}</span>
          </TooltipTrigger>
          <TooltipContent>{channel.name}</TooltipContent>
        </Tooltip>
      ),
      cell: ({ row }) => quantityCell(row.original.channels.find((entry) => entry.channel_code === channel.code)?.qty),
    })),
    {
      id: "total_qty",
      meta: { label: "Total", getCellClassName: numericCell },
      header: () => (
        <span className="ml-auto"><SortableHeader label="Total" sortKey="total_qty" activeSortBy={rest.sortBy}
          activeSortOrder={rest.sortOrder} onSort={rest.onSort} /></span>
      ),
      cell: ({ row }) => <span className="font-semibold tabular-nums">{formatNumber(row.original.total_qty)}</span>,
    },
    lockedColumn<ResponseItemIssuanceRekapItemDTO>(),
    actionsColumn<ResponseItemIssuanceRekapItemDTO>(rest),
  ];
}

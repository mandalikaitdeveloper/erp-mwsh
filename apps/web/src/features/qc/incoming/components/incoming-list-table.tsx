import { useMemo } from "react";
import type { ColumnDef } from "@tanstack/react-table";
import { Link } from "@tanstack/react-router";
import { DataTable } from "@/components/ui/table/data";
import type { QueryQCIncomingDTO, ResponseQCIncomingDTO } from "@erp/shared/qc/incoming/incoming.schema";
import { QCStatusBadge, formatSjNumber } from "@/features/qc/components/qc-ui";
import { formatShipmentEta, incomingStatusView } from "@/features/qc/incoming/incoming-status";

type Row = ResponseQCIncomingDTO;

export function IncomingListTable({ rows, total, search, onPage, onTake }: {
  rows: Row[];
  total: number;
  search: QueryQCIncomingDTO;
  onPage: (page: number) => void;
  onTake: (take: number) => void;
}) {
  const columns = useMemo<ColumnDef<Row>[]>(() => [
    {
      id: "number",
      header: "Incoming / SJ",
      cell: ({ row }) => (
        <div className="flex flex-col">
          <Link to="/qc/incoming/$slug" params={{ slug: row.original.slug }} search={{ queue: search }} className="font-mono text-sm font-bold text-info hover:underline">
            {row.original.incoming_number}
          </Link>
          <span className="text-xs text-muted-foreground">{formatSjNumber(row.original.sj_number)}</span>
        </div>
      ),
    },
    {
      id: "supplier",
      header: "Pemasok",
      cell: ({ row }) => (
        <div className="flex flex-col">
          <span className="text-sm font-bold text-foreground">{row.original.supplier.name}</span>
          <span className="text-xs text-muted-foreground">{row.original.supplier.code}</span>
        </div>
      ),
    },
    {
      id: "warehouse",
      header: "Gudang QC",
      cell: ({ row }) => (
        <span className="text-xs text-foreground">
          <span className="block text-muted-foreground md:hidden">Gudang QC</span>
          {row.original.qc_warehouse.name}
          {row.original.destination_warehouse && <span className="block text-muted-foreground">Tujuan {row.original.destination_warehouse.name}</span>}
        </span>
      ),
    },
    {
      id: "status",
      header: "Pemeriksaan",
      cell: ({ row }) => {
        const status = incomingStatusView(row.original);
        return (
          <div className="flex flex-col gap-1">
            <QCStatusBadge label={status.label} tone={status.tone} />
            <span className="text-xs text-muted-foreground">
              Lot dihitung {row.original.summary.counted_lot_count}/{row.original.summary.lot_count}
            </span>
          </div>
        );
      },
    },
    {
      id: "eta",
      header: "ETA",
      cell: ({ row }) => (
        <div className="flex flex-col items-start gap-1">
          <span className="block text-xs text-muted-foreground md:hidden">ETA</span>
          <span data-testid="incoming-eta" className="text-sm tabular-nums text-foreground">{formatShipmentEta(row.original.shipment)}</span>
          {typeof row.original.shipment?.overdue_days === "number" && (
            <QCStatusBadge label={`Terlambat ${row.original.shipment.overdue_days} hari`} tone="warning" />
          )}
        </div>
      ),
    },
  ], [search]);

  return (
    <div className="max-md:[&_table]:block max-md:[&_thead]:sr-only max-md:[&_tbody]:block max-md:[&_tbody_tr]:grid max-md:[&_tbody_tr]:grid-cols-2 max-md:[&_tbody_tr]:gap-y-2 max-md:[&_tbody_tr]:border-b max-md:[&_tbody_tr]:p-3 max-md:[&_td]:static max-md:[&_td]:border-0 max-md:[&_td]:p-0 max-md:[&_td]:whitespace-normal">
      <DataTable
        tableId="qc-incoming-list"
        fitContent
        columns={columns}
        data={rows}
        page={search.page}
        pageSize={search.take}
        total={total}
        onPageChange={onPage}
        onPageSizeChange={onTake}
        getRowId={(row) => row.slug}
      />
    </div>
  );
}

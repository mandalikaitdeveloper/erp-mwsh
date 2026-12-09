import { useMemo } from "react";
import type { ColumnDef } from "@tanstack/react-table";
import { Link } from "@tanstack/react-router";
import { DataTable } from "@/components/ui/table/data";
import type { ResponseQCHandoverDTO } from "@erp/shared/qc/handover/handover.schema";
import { HANDOVER_STATUS } from "@/features/qc/components/qc-labels";
import { QCQty, QCStatusBadge, formatBusinessDate } from "@/features/qc/components/qc-ui";

type Row = ResponseQCHandoverDTO;

export function HandoverListTable({ rows, total, page, take, onPage, onTake }: {
  rows: Row[];
  total: number;
  page: number;
  take: number;
  onPage: (page: number) => void;
  onTake: (take: number) => void;
}) {
  const columns = useMemo<ColumnDef<Row>[]>(() => [
    {
      id: "number",
      header: "Nomor",
      cell: ({ row }) => (
        <div className="flex flex-col">
          <Link to="/qc/handover/$slug" params={{ slug: row.original.slug }} className="font-mono text-sm font-bold text-info hover:underline">
            {row.original.handover_number}
          </Link>
          <span className="text-[9px] text-muted-foreground">Revisi {row.original.revision} · {row.original.created_by}</span>
        </div>
      ),
    },
    {
      id: "status",
      header: "Status",
      cell: ({ row }) => {
        const status = HANDOVER_STATUS[row.original.status];
        return <QCStatusBadge label={status.label} tone={status.tone} />;
      },
    },
    { id: "date", header: "Tanggal", cell: ({ row }) => <span className="text-xs">{formatBusinessDate(row.original.occurred_on)}</span> },
    {
      id: "route",
      header: "Gudang QC → RM",
      cell: ({ row }) => <span className="text-xs">{row.original.source_warehouse.name} → {row.original.destination_warehouse.name}</span>,
    },
    { id: "lots", header: "Lot", cell: ({ row }) => <span className="block text-right font-mono text-sm font-bold tabular-nums">{row.original.summary.item_count}</span> },
    { id: "qty", header: "Total", cell: ({ row }) => <QCQty value={row.original.summary.total_qty} className="block text-right text-sm font-bold" /> },
  ], []);

  return (
    <DataTable
      tableId="qc-handover-list"
      columns={columns}
      data={rows}
      page={page}
      pageSize={take}
      total={total}
      onPageChange={onPage}
      onPageSizeChange={onTake}
      getRowId={(row) => row.slug}
    />
  );
}

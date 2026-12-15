import type { ColumnDef } from "@tanstack/react-table";
import { Link } from "@tanstack/react-router";
import type { ResponseQCPenyerahanRowDTO } from "@erp/shared/qc/penyerahan/penyerahan.schema";
import { PENYERAHAN_STATUS } from "@/features/qc/components/qc-labels";
import { QCStatusBadge, formatAuditTime } from "@/features/qc/components/qc-ui";

type Row = ResponseQCPenyerahanRowDTO;

export const NO_MAIN_HOLDER = "Gudang utama belum diatur";

// A DRAFT has no number yet: the list shows "Draf" in its place (ui.md → `Penyerahan` list).
export const PENYERAHAN_COLUMNS: ColumnDef<Row>[] = [
  {
    id: "number",
    header: "Nomor",
    cell: ({ row }) => (
      <Link to="/qc/penyerahan/$slug" params={{ slug: row.original.slug }} className={row.original.penyerahan_number ? "font-mono text-sm font-bold text-info hover:underline" : "text-sm text-muted-foreground hover:underline"}>
        {row.original.penyerahan_number ?? "Draf"}
      </Link>
    ),
  },
  {
    id: "status",
    header: "Status",
    cell: ({ row }) => {
      const status = PENYERAHAN_STATUS[row.original.status];
      return <QCStatusBadge label={status.label} tone={status.tone} />;
    },
  },
  {
    id: "incoming",
    header: "QC Incoming",
    cell: ({ row }) => <span className="font-mono text-xs">{row.original.incoming.incoming_number}</span>,
  },
  {
    id: "po",
    header: "PO",
    cell: ({ row }) => <span className="font-mono text-xs">{row.original.po.po_number ?? "—"}</span>,
  },
  {
    id: "destination",
    header: "Gudang tujuan",
    cell: ({ row }) => (
      <span className="flex items-center gap-2 text-xs text-foreground">
        {row.original.destination_warehouse ? row.original.destination_warehouse.name : <span className="text-muted-foreground">{NO_MAIN_HOLDER}</span>}
        <QCStatusBadge label={row.original.destination_kind} tone="info" />
      </span>
    ),
  },
  {
    id: "lines",
    header: "Baris",
    cell: ({ row }) => <span className="tabular-nums">{row.original.line_count}</span>,
  },
  {
    id: "date",
    header: "Tanggal",
    // The submit time when posted; the creation time of a DRAFT.
    cell: ({ row }) => <span className="text-xs tabular-nums">{formatAuditTime(row.original.submitted_at ?? row.original.created_at)}</span>,
  },
];

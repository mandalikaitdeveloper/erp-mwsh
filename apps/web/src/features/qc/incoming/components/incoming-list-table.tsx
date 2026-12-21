import { useMemo } from "react";
import type { ColumnDef } from "@tanstack/react-table";
import { Link } from "@tanstack/react-router";
import { DataTable } from "@/components/ui/table/data";
import type { ResponseQCIncomingDTO } from "@erp/shared/qc/incoming/incoming.schema";
import { QCQty, QCStatusBadge } from "@/features/qc/components/qc-ui";
import { formatSjDate, formatSjNumber } from "@/features/qc/qc-format";
import { formatShipmentEta, incomingStatusView } from "../incoming-status";

type Row = ResponseQCIncomingDTO;

const num = (value: number, tone = "text-foreground") => <QCQty value={value} className={`block text-right text-sm font-bold ${tone}`} />;

// Condition balances, Goods Issue, and supplier coverage stay in separate columns (spec §12).
export function IncomingListTable({ rows, total, page, take, onPage, onTake }: {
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
          <Link to="/qc/incoming/$slug" params={{ slug: row.original.slug }} className="font-mono text-sm font-bold text-info hover:underline">
            {row.original.incoming_number}
          </Link>
          <span className="text-[9px] text-muted-foreground">{row.original.created_by}</span>
        </div>
      ),
    },
    {
      id: "po_sj",
      header: "PO / SJ",
      cell: ({ row }) => (
        <div className="flex flex-col">
          <span className="font-mono text-sm font-bold text-foreground">{row.original.po.po_number ?? "—"}</span>
          <span className="text-[9px] text-muted-foreground">
            {row.original.delivery_note_number ? `SJ ${formatSjNumber(row.original.delivery_note_number)} · ${formatSjDate(row.original.delivery_note_date)}` : "SJ belum diisi"}
          </span>
        </div>
      ),
    },
    {
      id: "supplier",
      header: "Supplier",
      cell: ({ row }) => (
        <div className="flex flex-col">
          <span className="text-sm font-bold text-foreground">{row.original.supplier.name}</span>
          <span className="text-[9px] text-muted-foreground">{row.original.supplier.code}</span>
        </div>
      ),
    },
    {
      id: "warehouse",
      header: "Gudang QC → Tujuan",
      cell: ({ row }) => (
        <span className="text-xs text-foreground">
          {row.original.qc_warehouse.name} → {row.original.destination_warehouse?.name ?? "Per item"}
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
            <span className="text-[9px] text-muted-foreground">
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
          <span data-testid="incoming-eta" className="text-sm tabular-nums text-foreground">{formatShipmentEta(row.original.shipment)}</span>
          {typeof row.original.shipment?.overdue_days === "number" && (
            <span className="inline-flex w-fit items-center rounded-full border border-warning/25 bg-warning/10 px-2 py-0.5 text-[9px] font-black uppercase tracking-widest text-warning">
              Terlambat {row.original.shipment.overdue_days} hari
            </span>
          )}
        </div>
      ),
    },
    { id: "accepted", header: "Diterima", cell: ({ row }) => num(row.original.summary.accepted_qty) },
    {
      id: "hold",
      // Covers both flows: HOLD stock of an old incoming, or the wait for the QC decision of a DIRECT incoming (QA-B).
      header: "Dalam QC",
      cell: ({ row }) => (
        <div className="flex flex-col gap-0.5">
          {num(row.original.summary.hold_qty, "text-warning")}
          {row.original.coverage_rule === "DIRECT" && row.original.summary.hold_qty > 0 && (
            <span className="text-[9px] text-muted-foreground">Menunggu keputusan QC</span>
          )}
        </div>
      ),
    },
    { id: "good", header: "GOOD", cell: ({ row }) => num(row.original.summary.good_qty, "text-success") },
    { id: "reject", header: "ISSUE", cell: ({ row }) => num(row.original.summary.reject_qty, "text-destructive") },
    { id: "issue", header: "Pemakaian", cell: ({ row }) => num(row.original.summary.permanent_issue_qty) },
    { id: "loan", header: "Pinjaman", cell: ({ row }) => num(row.original.summary.outstanding_loan_qty) },
    { id: "supplier_open", header: "Sisa Supplier", cell: ({ row }) => num(row.original.summary.supplier_open_qty, "text-info") },
  ], []);

  return (
    <DataTable
      tableId="qc-incoming-list"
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

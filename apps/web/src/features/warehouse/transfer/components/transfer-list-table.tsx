import type { ReactNode } from "react";
import type { ColumnDef } from "@tanstack/react-table";
import { Link } from "@tanstack/react-router";
import type { ResponseStockTransferDTO } from "@erp/shared/warehouse/transfer/transfer.schema";
import { DataTable } from "@/components/ui/table/data";
import { StatusPill } from "@/components/ui/status-pill";
import { formatWib } from "@/lib/utils";
import { transferEntityLabels, transferEndName, transferHeldClasses, transferStatusClasses, transferStatusLabels } from "../transfer.labels";

const columns: ColumnDef<ResponseStockTransferDTO>[] = [
  {
    id: "document_number",
    enableHiding: false,
    meta: { label: "Nomor" },
    header: "Nomor",
    cell: ({ row }) => <span className="inline-flex items-center gap-2"><Link className="font-bold text-primary underline-offset-4 hover:underline" to="/warehouse/transfer/$slug" params={{ slug: row.original.slug }}>{row.original.document_number}</Link>{row.original.stock_domain === "LEGACY" && <StatusPill className="border-border bg-muted text-muted-foreground">Stok lama</StatusPill>}</span>,
  },
  { id: "entity_type", meta: { label: "Jenis" }, header: "Jenis", cell: ({ row }) => transferEntityLabels[row.original.entity_type] },
  { id: "source_warehouse", meta: { label: "Asal" }, header: "Asal", cell: ({ row }) => transferEndName(row.original.source, row.original.source_warehouse) },
  { id: "destination_warehouse", meta: { label: "Tujuan" }, header: "Tujuan", cell: ({ row }) => transferEndName(row.original.destination, row.original.destination_warehouse) },
  { id: "status", meta: { label: "Status" }, header: "Status", cell: ({ row }) => <span className="inline-flex items-center gap-2"><StatusPill className={transferStatusClasses[row.original.status]}>{transferStatusLabels[row.original.status]}</StatusPill>{row.original.held && <StatusPill className={transferHeldClasses}>Ditahan</StatusPill>}</span> },
  // Rows carry only the steps the actor can take now (C4); a row without one shows a dash.
  { id: "next_steps", meta: { label: "Langkah Berikutnya" }, header: "Langkah Berikutnya", cell: ({ row }) => (row.original.next_steps?.some((step) => step.can_act) ? row.original.next_steps.filter((step) => step.can_act).map((step, index) => {
    const slug = row.original.slug;
    const linkClass = "text-primary underline-offset-4 hover:underline";
    if (step.code === "PREPARE") return <Link key={`${step.code}-${index}`} className={linkClass} to="/warehouse/transfer/$slug/prepare" params={{ slug }}>{step.label}</Link>;
    if (step.code === "RECEIVE") return <Link key={`${step.code}-${index}`} className={linkClass} to="/warehouse/transfer/$slug/receive" params={{ slug }}>{step.label}</Link>;
    const hash = step.code === "APPROVE_RECEIPT" ? "penerimaan" : step.code === "APPROVE_LOSS" || step.code === "CONFIRM_RETURN" ? "selisih" : undefined;
    return <Link key={`${step.code}-${index}`} className={linkClass} to="/warehouse/transfer/$slug" params={{ slug }} hash={hash}>{step.label}</Link>;
  }).reduce<ReactNode[]>((result, link, index) => index ? [...result, ", ", link] : [link], []) : "–") },
  { id: "open", meta: { label: "Selisih Terbuka" }, header: "Selisih Terbuka", cell: ({ row }) => row.original.summary.total_open > 0 ? <StatusPill className="border-warning/30 bg-warning/10 text-warning">Ada Selisih</StatusPill> : "—" },
  { id: "created_at", meta: { label: "Tanggal" }, header: "Tanggal", cell: ({ row }) => formatWib(row.original.created_at) },
];

interface TransferListTableProps {
  rows: ResponseStockTransferDTO[];
  page: number;
  take: number;
  total: number;
  renderToolbar: (columnSettings: ReactNode) => ReactNode;
  onPageChange: (page: number) => void;
  onPageSizeChange: (take: number) => void;
}

export function TransferListTable({ rows, page, take, total, renderToolbar, onPageChange, onPageSizeChange }: TransferListTableProps) {
  return <DataTable renderToolbar={renderToolbar} tableId="warehouse-transfer-list" columns={columns} data={rows} page={page} pageSize={take} pageLength={[10, 20, 50]} total={total} onPageChange={onPageChange} onPageSizeChange={onPageSizeChange} getRowId={(row) => row.slug} />;
}

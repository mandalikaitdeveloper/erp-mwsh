import type { ColumnDef } from "@tanstack/react-table";
import { Link } from "@tanstack/react-router";
import type { ResponseStockTransferDTO } from "@erp/shared/warehouse/transfer/transfer.schema";
import { DataTable } from "@/components/ui/table/data";
import { StatusPill } from "@/components/ui/status-pill";
import { formatWib } from "@/lib/utils";
import { transferEntityLabels, transferStatusClasses, transferStatusLabels } from "../transfer.labels";

const columns: ColumnDef<ResponseStockTransferDTO>[] = [
  {
    id: "document_number",
    enableHiding: false,
    meta: { label: "Nomor" },
    header: "Nomor",
    cell: ({ row }) => <Link className="font-bold text-primary underline-offset-4 hover:underline" to="/warehouse/transfer/$slug" params={{ slug: row.original.slug }}>{row.original.document_number}</Link>,
  },
  { id: "entity_type", meta: { label: "Jenis" }, header: "Jenis", cell: ({ row }) => transferEntityLabels[row.original.entity_type] },
  { id: "source_warehouse", meta: { label: "Gudang asal" }, header: "Gudang asal", cell: ({ row }) => row.original.source_warehouse.name },
  { id: "destination_warehouse", meta: { label: "Gudang tujuan" }, header: "Gudang tujuan", cell: ({ row }) => row.original.destination_warehouse.name },
  { id: "status", meta: { label: "Status" }, header: "Status", cell: ({ row }) => <StatusPill className={transferStatusClasses[row.original.status]}>{transferStatusLabels[row.original.status]}</StatusPill> },
  { id: "open", meta: { label: "Selisih terbuka" }, header: "Selisih terbuka", cell: ({ row }) => row.original.summary.total_open > 0 ? "Ada" : "—" },
  { id: "created_at", meta: { label: "Tanggal" }, header: "Tanggal", cell: ({ row }) => formatWib(row.original.created_at) },
];

interface TransferListTableProps {
  rows: ResponseStockTransferDTO[];
  page: number;
  take: number;
  total: number;
  onPageChange: (page: number) => void;
  onPageSizeChange: (take: number) => void;
}

export function TransferListTable({ rows, page, take, total, onPageChange, onPageSizeChange }: TransferListTableProps) {
  return <DataTable tableId="warehouse-transfer-list" columns={columns} data={rows} page={page} pageSize={take} pageLength={[10, 20, 50]} total={total} onPageChange={onPageChange} onPageSizeChange={onPageSizeChange} getRowId={(row) => row.slug} />;
}

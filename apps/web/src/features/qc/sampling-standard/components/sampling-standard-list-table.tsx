import type { MouseEvent } from "react";
import { Link } from "@tanstack/react-router";
import type { ColumnDef } from "@tanstack/react-table";
import { listPageCount } from "@erp/shared/lib/boundary";
import type { QueryQCSamplingStandardDTO, ResponseQCSamplingStandardListDTO, ResponseQCSamplingStandardListItemDTO } from "@erp/shared/qc/sampling-standard/sampling-standard.schema";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { DataTable } from "@/components/ui/table/data";
import { formatNumber, formatQuantity } from "@/lib/utils";
import { formatAuditTime, formatBusinessDate, QCStatusBadge } from "../../components/qc-ui";
import { standardStatus } from "../sampling-standard.labels";

const columns: ColumnDef<ResponseQCSamplingStandardListItemDTO>[] = [
    {
        id: "version", header: "Versi", enableHiding: false,
        cell: ({ row: { original } }) => <Link to="/qc/sampling-standard/$slug" params={{ slug: original.slug }}
            className="font-bold text-info hover:underline">
            {original.status === "DRAFT" ? "Draft" : `Versi ${original.version_number}`}
        </Link>,
    },
    { accessorKey: "document_code", header: "Kode Dokumen", cell: ({ row }) => row.original.document_code || "—" },
    { accessorKey: "revision", header: "Revisi", cell: ({ row }) => row.original.revision || "—" },
    { accessorKey: "default_level", header: "Level Inspeksi" },
    {
        accessorKey: "aql", header: "Nilai AQL",
        meta: { headerClassName: "[&_.flex-1]:justify-end", getCellClassName: () => "text-right tabular-nums" },
        cell: ({ row }) => formatQuantity(row.original.aql, 3),
    },
    { accessorKey: "effective_from", header: "Tanggal Berlaku", cell: ({ row }) => formatBusinessDate(row.original.effective_from) },
    {
        id: "status", header: "Status",
        cell: ({ row }) => <div className="flex flex-wrap gap-1">
            <QCStatusBadge {...standardStatus[row.original.status]} />
            {row.original.is_active && <QCStatusBadge label="Aktif" tone="success" />}
        </div>,
    },
    { accessorKey: "published_by", header: "Diterbitkan oleh", cell: ({ row }) => row.original.published_by || "—" },
    { accessorKey: "published_at", header: "Waktu Terbit", cell: ({ row }) => formatAuditTime(row.original.published_at) },
];

function openRow(event: MouseEvent<HTMLDivElement>) {
    const target = event.target;
    if (!(target instanceof Element) || target.closest("a, button") || event.defaultPrevented) return;
    target.closest("tbody tr")?.querySelector<HTMLAnchorElement>("a[href]")?.click();
}

export function SamplingStandardListTable({ data, search, onPatch }: {
    data: ResponseQCSamplingStandardListDTO;
    search: QueryQCSamplingStandardDTO;
    onPatch: (next: Partial<QueryQCSamplingStandardDTO>) => void;
}) {
    const { page, take } = search;
    const last = listPageCount(data.total, take);
    const start = Math.max(1, Math.min(page - 1, last - 2));
    const pages = Array.from({ length: Math.min(last, 3) }, (_, i) => start + i);
    const sizes = Array.from(new Set([10, 25, 50, 100, 250, 500, take])).sort((a, b) => a - b);
    return <div className="space-y-3">
        {data.items.length > 0 && <div onClick={openRow} className="[&_tbody_tr]:cursor-pointer">
            <DataTable tableId="qc-sampling-standard" columns={columns} data={data.items} total={data.total}
                page={page} pageSize={take} onPageChange={page => onPatch({ page })}
                onPageSizeChange={take => onPatch({ take, page: 1 })} showPagination={false} fitContent
                enableReorder={false} getRowId={row => row.slug} />
        </div>}
        <nav aria-label="Halaman standar sampling" className="flex flex-wrap items-center justify-between gap-3 text-xs">
            <span className="text-muted-foreground">{formatNumber(data.total)} versi</span>
            <div className="flex flex-wrap items-center gap-2">
                <label htmlFor="sampling-standard-take">Baris</label>
                <Select value={String(take)} onValueChange={value => onPatch({ page: 1, take: Number(value) })}>
                    <SelectTrigger id="sampling-standard-take" aria-label="Baris" size="sm"><SelectValue /></SelectTrigger>
                    <SelectContent>{sizes.map(size => <SelectItem key={size} value={String(size)}>{size}</SelectItem>)}</SelectContent>
                </Select>
                <Button size="sm" variant="outline" disabled={page <= 1} onClick={() => onPatch({ page: Math.min(last, page - 1) })}>Sebelumnya</Button>
                {pages.map(number => <Button key={number} size="sm" variant={number === page ? "secondary" : "outline"}
                    aria-current={number === page ? "page" : undefined} onClick={() => onPatch({ page: number })}>{number}</Button>)}
                <Button size="sm" variant="outline" disabled={page >= last} onClick={() => onPatch({ page: page + 1 })}>Berikutnya</Button>
            </div>
        </nav>
    </div>;
}

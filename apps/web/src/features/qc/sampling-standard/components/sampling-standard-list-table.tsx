import { useMemo } from "react";
import { Link } from "@tanstack/react-router";
import type { ColumnDef } from "@tanstack/react-table";
import type { QueryQCSamplingStandardDTO, ResponseQCSamplingStandardListDTO, ResponseQCSamplingStandardListItemDTO } from "@erp/shared/qc/sampling-standard/sampling-standard.schema";
import { DataTable } from "@/components/ui/table/data";
import { DataTablePagination } from "@/components/ui/table/data-table-pagination";
import { formatQuantity } from "@/lib/utils";
import { formatAuditTime, formatBusinessDate, QCStatusBadge } from "@/features/qc/components/qc-ui";
import { standardStatus } from "../sampling-standard.labels";

/** The version link carries the list search, so "Standar Sampling" on the version page returns to this page (QA Q11). */
const columnsFor = (search: QueryQCSamplingStandardDTO): ColumnDef<ResponseQCSamplingStandardListItemDTO>[] => [
    {
        id: "version", header: "Versi", enableHiding: false,
        cell: ({ row: { original } }) => <Link to="/qc/sampling-standard/$slug" params={{ slug: original.slug }}
            state={(previous) => ({ ...previous, samplingStandardListSearch: search })}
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

export function SamplingStandardListTable({ data, search, onPageChange, onPageSizeChange }: {
    data: ResponseQCSamplingStandardListDTO;
    search: QueryQCSamplingStandardDTO;
    onPageChange: (page: number) => void;
    onPageSizeChange: (take: number) => void;
}) {
    const { page, take } = search;
    const columns = useMemo(() => columnsFor(search), [search]);

    if (data.items.length === 0) {
        return <DataTablePagination page={page} take={take} total={data.total}
            onPageChange={onPageChange} onPageSizeChange={onPageSizeChange} />;
    }
    return <DataTable tableId="qc-sampling-standard" columns={columns} data={data.items} total={data.total}
        page={page} pageSize={take} onPageChange={onPageChange} onPageSizeChange={onPageSizeChange}
        fitContent enableReorder={false} getRowId={row => row.slug} />;
}

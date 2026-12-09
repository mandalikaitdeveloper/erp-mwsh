import type { ColumnDef } from "@tanstack/react-table";
import { Link } from "@tanstack/react-router";
import { SortableHeader } from "@/components/ui/table/sortable";
import { StatusPill } from "@/components/ui/status-pill";
import { cn, formatWib } from "@/lib/utils";
import type { ResponseProdevProjectionDTO } from "@erp/shared/prodev/projection.schema";
import { formatLaunchPeriod, PRODEV_STATUS_LABELS } from "@/features/prodev/prodev.labels";

interface Props {
    sortBy?: string;
    sortOrder?: "asc" | "desc";
    onSort: (key: string) => void;
}

const plainHeader = (label: string) => () => <span className="text-[9px] font-black uppercase">{label}</span>;

export const ProdevProjectionColumns = ({ sortBy, sortOrder, onSort }: Props): ColumnDef<ResponseProdevProjectionDTO>[] => [
    {
        id: "group_name",
        meta: { label: "Grup" },
        header: plainHeader("Grup"),
        cell: ({ row }) => (
            <Link to="/prodev/$id" params={{ id: row.original.id }} className="text-sm font-bold text-primary hover:underline">
                {row.original.group_name}
            </Link>
        ),
    },
    {
        id: "reference_group_name",
        meta: { label: "Referensi" },
        header: plainHeader("Referensi"),
        cell: ({ row }) => <span className="text-sm text-foreground">{row.original.reference_group_name}</span>,
    },
    {
        id: "launch",
        meta: { label: "LAUNCH" },
        header: () => <SortableHeader label="LAUNCH" sortKey="launch" activeSortBy={sortBy} activeSortOrder={sortOrder} onSort={onSort} />,
        cell: ({ row }) => (
            <span className="text-sm tabular-nums text-foreground">
                {formatLaunchPeriod(row.original.launch_month, row.original.launch_year)}
            </span>
        ),
    },
    {
        id: "horizon",
        meta: { label: "Horizon" },
        header: plainHeader("Horizon"),
        cell: ({ row }) => <span className="text-sm tabular-nums text-foreground">{`${row.original.horizon} bulan`}</span>,
    },
    {
        id: "member_count",
        meta: { label: "Jumlah FG" },
        header: plainHeader("Jumlah FG"),
        cell: ({ row }) => <span className="text-sm tabular-nums text-foreground">{row.original.member_count}</span>,
    },
    {
        id: "status",
        meta: { label: "Status" },
        header: plainHeader("Status"),
        cell: ({ row }) => {
            const status = PRODEV_STATUS_LABELS[row.original.status];
            return <StatusPill className={cn(status.className)}>{status.label}</StatusPill>;
        },
    },
    {
        id: "updated_at",
        meta: { label: "Diubah" },
        header: plainHeader("Diubah"),
        cell: ({ row }) => <span className="text-xs text-muted-foreground tabular-nums">{formatWib(row.original.updated_at)}</span>,
    },
];

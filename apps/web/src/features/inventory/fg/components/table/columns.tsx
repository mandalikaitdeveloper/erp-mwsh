import type { ColumnDef } from "@tanstack/react-table";
import { Pencil, Trash2, History, RefreshCw, Ellipsis, Star, CircleDot, Clock, CircleOff, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { StatusPill } from "@/components/ui/status-pill";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { SortableHeader } from "@/components/ui/table/sortable";
import { ConfirmDialog } from "@/components/ui/dialog/dialog.confirm";
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuSub,
    DropdownMenuSubContent,
    DropdownMenuSubTrigger,
    DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { ParseDate, cn } from "@/lib/utils";
import { FG_STATUS, type FGStatusEnumDTO } from "@erp/shared";
import type { ResponseFGDTO } from "../../fg.schema";
import { FG_STATUS_LABEL } from "../../fg.labels";
import { formatFGSize } from "../../format";
import { ForecastGroupLabel } from "./forecast-group-label";

interface Props {
    sortBy?: string;
    sortOrder?: "asc" | "desc";
    onSort: (key: string) => void;
    onEdit?: (slug: string) => void;
    onStatus?: (slug: string, status: FGStatusEnumDTO) => void;
    onDelete?: (slug: string) => Promise<void>;
    onRestore?: (slug: string) => void;
    onResync?: (slug: string) => void;
    isRestoring?: boolean;
    isResyncing?: boolean;
    isTrashMode?: boolean;
    canViewForecast?: boolean;
}

const formatPct = (v: number | null | undefined): string =>
    v == null ? "—" : `${v}%`;

const formatLeadTime = (v: number | null | undefined): string =>
    v == null ? "—" : `${v} hari`;

const numericCell = () => "text-right tabular-nums";

const forecastColumns: ColumnDef<ResponseFGDTO>[] = [
    {
        id: "safety_percentage",
        accessorKey: "forecast_param.safety_percentage",
        meta: { label: "Safety (%)", getCellClassName: numericCell },
        header: () => (
            <span className="ml-auto text-right">Safety (%)</span>
        ),
        cell: ({ row }) => (
            <span className="font-mono text-xs text-foreground">
                {formatPct(row.original.forecast_param?.safety_percentage)}
            </span>
        ),
    },
    {
        id: "distribution_percentage",
        accessorKey: "forecast_param.distribution_percentage",
        meta: { label: "Distribusi (%)", getCellClassName: numericCell },
        header: () => (
            <span className="ml-auto text-right">Distribusi (%)</span>
        ),
        cell: ({ row }) => (
            <span className="font-mono text-xs text-foreground">
                {formatPct(row.original.forecast_param?.distribution_percentage)}
            </span>
        ),
    },
    {
        id: "z_value",
        accessorKey: "forecast_param.z_value",
        meta: { label: "Nilai Z", getCellClassName: numericCell },
        header: () => (
            <span className="ml-auto text-right">Nilai Z</span>
        ),
        cell: ({ row }) => (
            <span className="font-mono text-xs text-foreground">
                {row.original.forecast_param?.z_value ?? "—"}
            </span>
        ),
    },
    {
        id: "lead_time",
        accessorKey: "forecast_param.lead_time",
        meta: { label: "Lead Time", getCellClassName: numericCell },
        header: () => (
            <span className="ml-auto text-right">Lead Time</span>
        ),
        cell: ({ row }) => (
            <span className="font-mono text-xs text-foreground">
                {formatLeadTime(row.original.forecast_param?.lead_time)}
            </span>
        ),
    },
];

const STATUS_META: Record<
    FGStatusEnumDTO,
    { className: string; icon: typeof Star }
> = {
    PENDING: {
        className: "bg-warning/10 text-warning border-warning/25",
        icon: Clock,
    },
    ACTIVE: {
        className: "bg-success/10 text-success border-success/25",
        icon: CircleDot,
    },
    FAVOURITE: {
        className: "bg-warning/10 text-warning border-warning/25",
        icon: Star,
    },
    DISCONTINUE: {
        className: "bg-destructive/10 text-destructive border-destructive/25",
        icon: CircleOff,
    },
    NEW_LAUNCHING: {
        className: "bg-info/10 text-info border-info/25",
        icon: Sparkles,
    },
};

export const FGColumns = ({
    sortBy,
    sortOrder,
    onSort,
    onEdit,
    onStatus,
    onDelete,
    onRestore,
    onResync,
    isRestoring,
    isResyncing,
    isTrashMode,
    canViewForecast,
}: Props): ColumnDef<ResponseFGDTO>[] => [
    {
        id: "code",
        accessorKey: "code",
        enableHiding: false,
        meta: { label: "Kode" },
        header: () => (
            <SortableHeader
                label="Kode"
                sortKey="code"
                activeSortBy={sortBy}
                activeSortOrder={sortOrder}
                onSort={onSort}
            />
        ),
        cell: ({ row }) => (
            <span className="font-mono text-xs font-bold text-foreground">
                {row.original.code}
            </span>
        ),
    },
    {
        id: "name",
        accessorKey: "name",
        enableHiding: false,
        meta: { label: "Nama Produk" },
        header: () => (
            <SortableHeader
                label="Nama Produk"
                sortKey="name"
                activeSortBy={sortBy}
                activeSortOrder={sortOrder}
                onSort={onSort}
            />
        ),
        cell: ({ row }) => (
            <div className="flex min-w-44 flex-col items-start gap-1">
                <span className="text-sm font-semibold leading-tight text-foreground">
                    {row.original.name}
                </span>
                <span className="text-xs text-muted-foreground">
                    {row.original.category ?? "—"}
                </span>
                <ForecastGroupLabel group={row.original.forecast_group} />
            </div>
        ),
    },
    {
        id: "size",
        accessorKey: "size",
        meta: { label: "Ukuran", getCellClassName: numericCell },
        header: () => (
            <span className="ml-auto text-right">Ukuran</span>
        ),
        cell: ({ row }) => (
            <span className="font-mono text-xs text-foreground">
                {formatFGSize(row.original.size, row.original.category)}
            </span>
        ),
    },
    {
        id: "unit",
        accessorKey: "unit",
        meta: { label: "UOM" },
        header: () => <span className="text-[9px] font-black uppercase">UOM</span>,
        cell: ({ row }) => (
            <span className="text-[10px] text-muted-foreground font-medium uppercase">
                {row.original.unit ?? "—"}
            </span>
        ),
    },
    {
        id: "gender",
        accessorKey: "gender",
        meta: { label: "GENDER" },
        header: () => (
            <span className="text-[9px] font-black uppercase">GENDER</span>
        ),
        cell: ({ row }) => <span>{row.original.gender}</span>,
    },
    {
        id: "is_others",
        meta: { label: "OTHERS" },
        header: () => <span className="text-[9px] font-black uppercase">OTHERS</span>,
        cell: ({ row }) =>
            row.original.is_others ? (
                <span className="rounded-full px-2 py-0.5 text-[9px] font-black border uppercase tracking-widest bg-success/10 text-success border-success/25">
                    AKTIF
                </span>
            ) : (
                <span className="rounded-full px-2 py-0.5 text-[9px] font-black border uppercase tracking-widest bg-muted text-muted-foreground border-border">
                    NONAKTIF
                </span>
            ),
    },
    ...(canViewForecast ? forecastColumns : []),
    {
        id: "status",
        meta: { label: "STATUS" },
        header: () => <span className="text-[9px] font-black uppercase">STATUS</span>,
        cell: ({ row }) => {
            const status = row.original.status;
            const { className, icon: Icon } = STATUS_META[status];
            return (
                <StatusPill className={cn("gap-1", className)}>
                    <Icon aria-hidden="true" className="size-3" />
                    {FG_STATUS_LABEL[status]}
                </StatusPill>
            );
        },
    },
    {
        id: "updated_at",
        meta: { label: "Diperbarui" },
        header: () => (
            <SortableHeader
                label="Diperbarui"
                sortKey="updated_at"
                activeSortBy={sortBy}
                activeSortOrder={sortOrder}
                onSort={onSort}
            />
        ),
        cell: ({ row }) => (
            <Tooltip>
                <TooltipTrigger asChild>
                    <span className="text-[10px] text-muted-foreground font-medium whitespace-nowrap uppercase cursor-help">
                        {ParseDate(row.original.updated_at)}
                    </span>
                </TooltipTrigger>
                <TooltipContent variant="light" side="top" className="w-56 overflow-hidden p-0">
                    <div className="border-b border-border bg-muted/70 px-3 py-2">
                        <p className="text-[9px] font-black uppercase tracking-widest text-muted-foreground">Diperbarui</p>
                        <p className="mt-0.5 text-xs font-bold text-foreground">{ParseDate(row.original.updated_at)}</p>
                    </div>
                    <div className="px-3 py-2">
                        <p className="text-[9px] font-black uppercase tracking-widest text-muted-foreground">Diubah oleh</p>
                        <p className="mt-0.5 font-mono text-xs font-bold text-foreground">{row.original.updated_by ?? "—"}</p>
                    </div>
                </TooltipContent>
            </Tooltip>
        ),
    },
    ...((isTrashMode ? onRestore : onEdit || onStatus || onResync || onDelete)
        ? [{
            id: "actions",
            header: "Aksi",
            cell: ({ row }) => {
                const product = row.original;
                if (isTrashMode) {
                    return (
                        <Button variant="outline" size="xs" disabled={isRestoring} onClick={() => onRestore?.(product.slug)}>
                            <History aria-hidden="true" /> Pulihkan
                        </Button>
                    );
                }

                return (
                    <div className="flex items-center gap-1">
                        {(onEdit || onStatus || onResync) && (
                            <DropdownMenu>
                                <Tooltip>
                                    <TooltipTrigger asChild>
                                        <DropdownMenuTrigger asChild>
                                            <Button variant="ghost" size="icon" aria-label={`Aksi Produk ${product.code}`}>
                                                <Ellipsis aria-hidden="true" />
                                            </Button>
                                        </DropdownMenuTrigger>
                                    </TooltipTrigger>
                                    <TooltipContent>Aksi produk</TooltipContent>
                                </Tooltip>
                                <DropdownMenuContent align="end">
                                    {onEdit && (
                                        <DropdownMenuItem onSelect={() => onEdit(product.slug)}>
                                            <Pencil aria-hidden="true" /> Edit Produk
                                        </DropdownMenuItem>
                                    )}
                                    {onStatus && (
                                        <DropdownMenuSub>
                                            <DropdownMenuSubTrigger>Ubah Status</DropdownMenuSubTrigger>
                                            <DropdownMenuSubContent>
                                                {FG_STATUS.filter((status) => status !== product.status).map((status) => (
                                                    <DropdownMenuItem key={status} onSelect={() => onStatus(product.slug, status)}>
                                                        {FG_STATUS_LABEL[status]}
                                                    </DropdownMenuItem>
                                                ))}
                                            </DropdownMenuSubContent>
                                        </DropdownMenuSub>
                                    )}
                                    {onResync && (
                                        <DropdownMenuItem disabled={isResyncing} onSelect={() => onResync(product.slug)}>
                                            <RefreshCw aria-hidden="true" /> Sinkronkan Sheet
                                        </DropdownMenuItem>
                                    )}
                                </DropdownMenuContent>
                            </DropdownMenu>
                        )}
                        {onDelete && (
                            <ConfirmDialog
                                trigger={<Button variant="ghost" size="xs" className="text-destructive"><Trash2 aria-hidden="true" /> Hapus</Button>}
                                title={`Hapus Produk ${product.code}?`}
                                description={`Produk ${product.name} akan dipindahkan ke Sampah.`}
                                confirmLabel="Hapus"
                                variant="destructive"
                                onConfirm={() => onDelete(product.slug)}
                            />
                        )}
                    </div>
                );
            },
        } satisfies ColumnDef<ResponseFGDTO>]
        : []),
];

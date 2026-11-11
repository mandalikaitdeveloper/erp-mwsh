import type { ColumnDef } from "@tanstack/react-table";
import { Pencil, Trash2, History, RefreshCw, ChevronDown, Star, CircleDot, Clock, CircleOff, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { StatusPill } from "@/components/ui/status-pill";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { SortableHeader } from "@/components/ui/table/sortable";
import { ConfirmDialog } from "@/components/ui/dialog/dialog.confirm";
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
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
    onDelete?: (slug: string) => void;
    onRestore?: (slug: string) => void;
    onResync?: (slug: string) => void;
    resyncDisabled?: boolean;
    isTrashMode?: boolean;
    canViewForecast?: boolean;
}

const formatPct = (v: number | null | undefined): string =>
    v == null ? "—" : `${v}%`;

const formatLeadTime = (v: number | null | undefined): string =>
    v == null ? "—" : `${v} hari`;

// The paired RM moves to trash and back with its FG (plan N7). Name it in the confirm dialogs.
const deleteDescription = ({ name, paired_rm }: ResponseFGDTO): string => {
    const base = `Pindahkan produk "${name}" ke trash? Data masih bisa dipulihkan dari menu Trash.`;
    if (!paired_rm || paired_rm.is_deleted) return base;
    const barcode = paired_rm.barcode === null ? "" : ` (${paired_rm.barcode})`;
    return `${base} RM pasangan "${paired_rm.name}"${barcode} juga dipindah ke trash.`;
};

const restoreDescription = ({ name, paired_rm }: ResponseFGDTO): string => {
    const base = `Pulihkan produk "${name}" dari trash kembali ke daftar aktif?`;
    return paired_rm?.is_deleted ? `${base} RM pasangan "${paired_rm.name}" juga dipulihkan.` : base;
};

const forecastColumns: ColumnDef<ResponseFGDTO>[] = [
    {
        id: "safety_percentage",
        accessorKey: "forecast_param.safety_percentage",
        meta: { label: "% SAFETY" },
        header: () => (
            <span className="text-[9px] font-black uppercase">% SAFETY</span>
        ),
        cell: ({ row }) => (
            <span className="font-mono text-[11px] font-bold text-warning">
                {formatPct(row.original.forecast_param?.safety_percentage)}
            </span>
        ),
    },
    {
        id: "distribution_percentage",
        accessorKey: "forecast_param.distribution_percentage",
        meta: { label: "% DISTRIBUSI" },
        header: () => (
            <span className="text-[9px] font-black uppercase">% DISTRIBUSI</span>
        ),
        cell: ({ row }) => (
            <span className="font-mono text-[11px] font-bold text-info">
                {formatPct(row.original.forecast_param?.distribution_percentage)}
            </span>
        ),
    },
    {
        id: "z_value",
        accessorKey: "forecast_param.z_value",
        meta: { label: "Z VALUE" },
        header: () => (
            <span className="text-[9px] font-black uppercase">Z VALUE</span>
        ),
        cell: ({ row }) => (
            <span className="font-mono text-[11px] font-bold text-foreground">
                {row.original.forecast_param?.z_value ?? "—"}
            </span>
        ),
    },
    {
        id: "lead_time",
        accessorKey: "forecast_param.lead_time",
        meta: { label: "LEAD TIME" },
        header: () => (
            <span className="text-[9px] font-black uppercase">LEAD TIME</span>
        ),
        cell: ({ row }) => (
            <span className="font-mono text-[11px] font-bold text-foreground">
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
    resyncDisabled,
    isTrashMode,
    canViewForecast,
}: Props): ColumnDef<ResponseFGDTO>[] => [
    {
        id: "code",
        accessorKey: "code",
        enableHiding: false,
        meta: { label: "KODE" },
        header: () => (
            <SortableHeader
                label="KODE"
                sortKey="code"
                activeSortBy={sortBy}
                activeSortOrder={sortOrder}
                onSort={onSort}
            />
        ),
        cell: ({ row }) => (
            <span className="font-mono text-[11px] font-black text-foreground bg-muted px-2 py-0.5 rounded-md border border-border">
                {row.original.code}
            </span>
        ),
    },
    {
        id: "name",
        accessorKey: "name",
        enableHiding: false,
        meta: { label: "NAMA PRODUK" },
        header: () => (
            <SortableHeader
                label="NAMA PRODUK"
                sortKey="name"
                activeSortBy={sortBy}
                activeSortOrder={sortOrder}
                onSort={onSort}
            />
        ),
        cell: ({ row }) => (
            <div className="flex min-w-44 flex-col items-start gap-1">
                <span className="text-sm font-bold text-foreground leading-tight">
                    {row.original.name}
                </span>
                <span className="text-[10px] text-muted-foreground font-medium uppercase tracking-tight">
                    {row.original.category ?? "General"}
                </span>
                <ForecastGroupLabel group={row.original.forecast_group} />
            </div>
        ),
    },
    {
        id: "size",
        accessorKey: "size",
        meta: { label: "UKURAN" },
        header: () => (
            <span className="text-[9px] font-black uppercase">UKURAN</span>
        ),
        cell: ({ row }) => (
            <span className="font-mono text-sm font-bold text-foreground">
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
        cell: ({ row }) => (
            <StatusPill
                className={cn(
                    row.original.gender === "MEN" && "bg-info/10 text-info border-info/25",
                    row.original.gender === "WOMEN" && "bg-destructive/10 text-destructive border-destructive/25",
                    row.original.gender === "UNISEX" && "bg-muted text-foreground border-border"
                )}
            >
                {row.original.gender}
            </StatusPill>
        ),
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
            const meta = STATUS_META[status];
            const Icon = meta.icon;
            const pill = (
                <StatusPill className={cn("gap-1", meta.className)}>
                    <Icon className="h-3 w-3" />
                    {FG_STATUS_LABEL[status]}
                </StatusPill>
            );

            // No status changer in trash mode or without write access.
            if (isTrashMode || !onStatus) return pill;

            return (
                <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                        <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            className="h-auto gap-1 px-1 py-0.5"
                            aria-label="Ubah status produk"
                        >
                            {pill}
                            <ChevronDown className="h-3 w-3 text-muted-foreground" />
                        </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="start" className="w-40">
                        {FG_STATUS.map((s) => {
                            const m = STATUS_META[s];
                            const ItemIcon = m.icon;
                            return (
                                <DropdownMenuItem
                                    key={s}
                                    disabled={s === status}
                                    className="cursor-pointer text-xs font-bold"
                                    onClick={() => onStatus(row.original.slug, s)}
                                >
                                    <ItemIcon className="h-3.5 w-3.5 mr-2" />
                                    {FG_STATUS_LABEL[s]}
                                </DropdownMenuItem>
                            );
                        })}
                    </DropdownMenuContent>
                </DropdownMenu>
            );
        },
    },
    {
        id: "updated_at",
        meta: { label: "DIPERBARUI" },
        header: () => (
            <SortableHeader
                label="DIPERBARUI"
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
    {
        id: "actions",
        meta: { label: "AKSI" },
        header: () => <span className="text-[9px] font-black uppercase">AKSI</span>,
        cell: ({ row }) => {
            if (isTrashMode) {
                return (
                    <div className="flex items-center gap-1">
                        <ConfirmDialog
                            trigger={
                                <Button
                                    variant="outline"
                                    size="sm"
                                    className="h-7 text-[10px] py-0 px-2 font-black uppercase bg-success/10 text-success hover:bg-success/10 border-success/25 transition-all"
                                >
                                    <History className="h-3.5 w-3.5 mr-1" /> Pulihkan
                                </Button>
                            }
                            title="Pulihkan Produk"
                            description={restoreDescription(row.original)}
                            confirmLabel="Ya, Pulihkan"
                            onConfirm={() => onRestore?.(row.original.slug)}
                        />
                    </div>
                );
            }

            return (
                <div className="flex items-center gap-1">
                    <Button
                        variant="outline"
                        size="sm"
                        className="h-7 text-[10px] py-0 px-2 font-black uppercase text-info hover:bg-info/10 border-info/25 transition-all"
                        onClick={() => onEdit?.(row.original.slug)}
                    >
                        <Pencil className="h-3.5 w-3.5 mr-1" /> Edit
                    </Button>
                    <ConfirmDialog
                        trigger={
                            <Button
                                variant="outline"
                                size="sm"
                                disabled={resyncDisabled}
                                className="h-7 text-[10px] py-0 px-2 font-black uppercase text-warning hover:bg-warning/10 border-warning/25 transition-all"
                            >
                                <RefreshCw className="h-3.5 w-3.5 mr-1" /> Resync
                            </Button>
                        }
                        title="Resync ke Google Sheet"
                        description={`Enqueue ulang job sync untuk FG ${row.original.code}?`}
                        confirmLabel="Ya, Resync"
                        onConfirm={() => onResync?.(row.original.slug)}
                    />
                    <ConfirmDialog
                        trigger={
                            <Button
                                variant="outline"
                                size="sm"
                                className="h-7 text-[10px] py-0 px-2 font-black uppercase text-destructive hover:bg-destructive/10 border-destructive/30 transition-all"
                            >
                                <Trash2 className="h-3.5 w-3.5 mr-1" /> Hapus
                            </Button>
                        }
                        title="Hapus Produk"
                        description={deleteDescription(row.original)}
                        confirmLabel="Ya, Hapus"
                        variant="destructive"
                        onConfirm={() => onDelete?.(row.original.slug)}
                    />
                </div>
            );
        },
    },
];

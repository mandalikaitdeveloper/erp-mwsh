import type { ColumnDef } from "@tanstack/react-table";
import { History, CircleDot, CircleOff, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/dialog/dialog.confirm";
import { StatusPill } from "@/components/ui/status-pill";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { SortableHeader } from "@/components/ui/table/sortable";
import { ParseDate, cn } from "@/lib/utils";
import type { ItemStatusEnumDTO } from "@erp/shared";
import type { ResponseFGDTO } from "../../fg.schema";
import { FG_STATUS_LABEL } from "../../fg.labels";
import { formatFGSize } from "../../format";
import { restoreDescription } from "../../fg-trash-text";
import { ForecastGroupLabel } from "./forecast-group-label";
import { RoleBadge } from "./role-badge";
import { FGRowActions, type FGRowActionsProps } from "./row-actions";

interface Props extends Omit<FGRowActionsProps, "product"> {
    sortBy?: string;
    sortOrder?: "asc" | "desc";
    onSort: (key: string) => void;
    onRestore?: (slug: string) => Promise<unknown>;
    isRestoring?: boolean;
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
    ItemStatusEnumDTO,
    { className: string; icon: typeof CircleDot }
> = {
    ACTIVE: {
        className: "bg-success/10 text-success border-success/25",
        icon: CircleDot,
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
    onAddRmRole,
    onRemoveRmRole,
    onDelete,
    onRestore,
    onResync,
    onSuppliers,
    isRestoring,
    isResyncing,
    isTrashMode,
    canViewForecast,
}: Props): ColumnDef<ResponseFGDTO>[] => [
    {
        id: "sku",
        accessorKey: "sku",
        enableHiding: false,
        meta: { label: "SKU" },
        header: () => (
            <SortableHeader
                label="SKU"
                sortKey="sku"
                activeSortBy={sortBy}
                activeSortOrder={sortOrder}
                onSort={onSort}
            />
        ),
        cell: ({ row }) => (
            <span className="font-mono text-xs font-bold text-foreground">
                {row.original.sku}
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
        id: "roles",
        meta: { label: "Peran" },
        header: () => <span className="text-[9px] font-black uppercase">Peran</span>,
        cell: ({ row }) => <RoleBadge roles={row.original.roles} />,
    },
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
    ...((isTrashMode ? onRestore : onEdit || onStatus || onAddRmRole || onRemoveRmRole || onResync || onSuppliers || onDelete)
        ? [{
            id: "actions",
            header: "Aksi",
            cell: ({ row }) => {
                const product = row.original;
                if (isTrashMode) {
                    return (
                        <ConfirmDialog
                            trigger={
                                <Button variant="outline" size="xs" disabled={isRestoring}>
                                    <History aria-hidden="true" /> Pulihkan
                                </Button>
                            }
                            title="Pulihkan Produk?"
                            description={restoreDescription(product)}
                            confirmLabel="Pulihkan"
                            onConfirm={async () => { await onRestore?.(product.slug); }}
                        />
                    );
                }

                return (
                    <FGRowActions
                        product={product}
                        onEdit={onEdit}
                        onStatus={onStatus}
                        onAddRmRole={onAddRmRole}
                        onRemoveRmRole={onRemoveRmRole}
                        onResync={onResync}
                        onSuppliers={onSuppliers}
                        onDelete={onDelete}
                        isResyncing={isResyncing}
                    />
                );
            },
        } satisfies ColumnDef<ResponseFGDTO>]
        : []),
];

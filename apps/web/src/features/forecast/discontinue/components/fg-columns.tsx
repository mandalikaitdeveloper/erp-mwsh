import type { ColumnDef } from "@tanstack/react-table";
import { useState } from "react";
import type { QueryDiscontinuePeriodDTO, ResponseDiscontinueFgDTO } from "@erp/shared/forecast/discontinue/discontinue.schema";
import { Can } from "@/components/auth/can";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/dialog/dialog.confirm";
import { StatusPill } from "@/components/ui/status-pill";
import { SortableHeader } from "@/components/ui/table/sortable";
import { formatQuantity } from "@/lib/utils";
import { PERMISSIONS } from "@/shared/permissions";
import { formatForecastPeriod } from "@/features/forecast/components/period-label";

interface Props {
    period: QueryDiscontinuePeriodDTO;
    sortBy?: string;
    order?: "asc" | "desc";
    onSort: (key: string) => void;
    onAnchor: (row: ResponseDiscontinueFgDTO) => void;
    onLoss: (row: ResponseDiscontinueFgDTO) => void;
    onReset: (row: ResponseDiscontinueFgDTO, period: QueryDiscontinuePeriodDTO) => Promise<void>;
}

const PILL = {
    valid: "border-success/25 bg-success/10 text-success",
    invalid: "border-destructive/25 bg-destructive/10 text-destructive",
    none: "border-border bg-muted text-muted-foreground",
} as const;

export function AnchorStatus({ anchor }: { anchor: ResponseDiscontinueFgDTO["anchor"] }) {
    if (!anchor) return <StatusPill className={PILL.none}>Belum ada anchor</StatusPill>;
    return anchor.valid
        ? <StatusPill className={PILL.valid}>Valid</StatusPill>
        : <StatusPill className={PILL.invalid}>Anchor tidak valid</StatusPill>;
}

interface ResetAnchorButtonProps {
    fg: ResponseDiscontinueFgDTO;
    period: QueryDiscontinuePeriodDTO;
    onReset: Props["onReset"];
}

/** The click captures the period: the dialog names it and the reset sends it, even if the month changes while it is open. */
function ResetAnchorButton({ fg, period, onReset }: ResetAnchorButtonProps) {
    const [clickedPeriod, setClickedPeriod] = useState<QueryDiscontinuePeriodDTO | null>(null);
    const target = clickedPeriod ?? period;
    return (
        <ConfirmDialog
            trigger={<Button size="sm" variant="outline" className="text-destructive" onClick={() => setClickedPeriod(period)}>Reset</Button>}
            title="Reset anchor?"
            description={`Anchor ${fg.sku} bulan ${formatForecastPeriod(target.month, target.year)} dihapus. Kebutuhan material FG ini menjadi 0.`}
            confirmLabel="Reset anchor"
            variant="destructive"
            onConfirm={() => onReset(fg, target)}
        />
    );
}

const plainHeader =(label: string) => <span className="text-[9px] uppercase">{label}</span>;

export const getDiscontinueFgColumns = ({ period, sortBy, order, onSort, onAnchor, onLoss, onReset }: Props): ColumnDef<ResponseDiscontinueFgDTO>[] => [
    {
        id: "sku",
        meta: { label: "SKU" },
        header: () => <SortableHeader label="SKU" sortKey="sku" activeSortBy={sortBy} activeSortOrder={order} onSort={onSort} />,
        cell: ({ row }) => <span className="text-sm font-bold text-foreground">{row.original.sku}</span>,
    },
    {
        id: "name",
        meta: { label: "NAMA" },
        header: () => <SortableHeader label="NAMA" sortKey="name" activeSortBy={sortBy} activeSortOrder={order} onSort={onSort} />,
        cell: ({ row }) => <span className="text-sm text-foreground">{row.original.name}</span>,
    },
    {
        id: "anchor_material",
        meta: { label: "MATERIAL ANCHOR" },
        header: () => plainHeader("MATERIAL ANCHOR"),
        cell: ({ row }) => <span className="text-sm text-foreground">{row.original.anchor?.name ?? "—"}</span>,
    },
    {
        id: "anchor_quantity",
        meta: { label: "KUANTITAS ANCHOR" },
        header: () => plainHeader("KUANTITAS ANCHOR"),
        // The quantity is in the stock unit of the anchor item (BR4), so the cell names the unit.
        cell: ({ row }) => {
            const anchor = row.original.anchor;
            return <span className="block text-right text-sm tabular-nums">{anchor ? `${formatQuantity(anchor.quantity, 8)} ${anchor.uom ?? ""}`.trim() : "—"}</span>;
        },
    },
    {
        id: "equivalent_fg",
        meta: { label: "SETARA FG" },
        header: () => plainHeader("SETARA FG"),
        cell: ({ row }) => <span className="block text-right text-sm tabular-nums">{row.original.anchor ? formatQuantity(row.original.anchor.equivalent_fg, 4) : "—"}</span>,
    },
    {
        id: "status",
        meta: { label: "STATUS" },
        header: () => plainHeader("STATUS"),
        cell: ({ row }) => <AnchorStatus anchor={row.original.anchor} />,
    },
    {
        id: "actions",
        meta: { label: "AKSI" },
        header: () => plainHeader("AKSI"),
        cell: ({ row }) => {
            const fg = row.original;
            return (
                <div className="flex flex-wrap items-center gap-2">
                    <Button size="sm" variant="outline" onClick={() => onLoss(fg)}>Cek kerugian</Button>
                    <Can perm={PERMISSIONS.forecastRm.adjust}>
                        <Button size="sm" variant="outline" onClick={() => onAnchor(fg)}>{fg.anchor ? "Ubah anchor" : "Atur anchor"}</Button>
                        {fg.anchor && <ResetAnchorButton fg={fg} period={period} onReset={onReset} />}
                    </Can>
                </div>
            );
        },
    },
];

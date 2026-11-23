import { useMemo } from "react";
import type { ColumnDef } from "@tanstack/react-table";
import { Pencil } from "lucide-react";
import type { ResponsePurchaseTrackingDetailDTO, ResponsePurchaseTrackingItemDTO } from "@erp/shared/purchase/tracking/tracking.schema";
import { Can } from "@/components/auth/can";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { TRACKING_WRITE } from "../tracking-access";
import { formatOptionalTrackingQuantity, formatTrackingDate, formatTrackingQuantity, UNAVAILABLE } from "../tracking-format";
import { TRACKING_STAGE_LABELS } from "../tracking.labels";
import { TrackingDataTable } from "./tracking-data-table";
import { TrackingIconButton } from "./tracking-icon-button";

// Quantity columns align to the right, header and cells.
const NUMERIC = { headerClassName: "text-right", getCellClassName: () => "text-right tabular-nums" } as const;

type ProductionCellProps = { item: ResponsePurchaseTrackingItemDTO };

function ProductionCell({ item }: ProductionCellProps) {
    const production = item.production;
    if (production === null) return <span className="text-xs text-muted-foreground">Belum ada progres</span>;
    return (
        <div className="flex flex-col gap-0.5 text-xs">
            <span className="w-fit rounded-full border border-info/25 bg-info/10 px-2 py-0.5 text-[9px] font-black uppercase tracking-widest text-info">
                {TRACKING_STAGE_LABELS[production.stage]}
            </span>
            <span className="text-muted-foreground">Rencana: {formatTrackingDate(production.planned_start_date)} – {formatTrackingDate(production.planned_finish_date)}</span>
            <span className="text-muted-foreground">Aktual: {formatTrackingDate(production.actual_start_date)} – {formatTrackingDate(production.actual_finish_date)}</span>
            {production.blocker_note && <span className="font-medium text-warning">Kendala: {production.blocker_note}</span>}
        </div>
    );
}

export type TrackingItemsTableProps = {
    detail: ResponsePurchaseTrackingDetailDTO;
    /** Tracking write grant and a writable PO state (`useTrackingWriteAccess`). */
    writable: boolean;
    /** `opener` is the button that was used: the dialog returns focus to it when it closes. */
    onEditProduction: (item: ResponsePurchaseTrackingItemDTO, opener: HTMLElement) => void;
};

/** PO items with server-computed quantities. Production stays visible when shipment data is unavailable. */
export function TrackingItemsTable({ detail, writable, onEditProduction }: TrackingItemsTableProps) {
    const mode = detail.capabilities.mode;
    const columns = useMemo<ColumnDef<ResponsePurchaseTrackingItemDTO>[]>(() => {
        // An active PO takes a first progress record. A completed PO only corrects a record that exists.
        const canEditItem = (item: ResponsePurchaseTrackingItemDTO): boolean =>
            writable && (mode === "EDIT" || (mode === "CORRECTION" && item.production !== null));
        return [
            {
                id: "item",
                header: "Item PO",
                cell: ({ row }) => (
                    <div className="flex flex-col">
                        <span className="text-sm font-bold">{row.original.rm.name}</span>
                        {row.original.rm.code && <span className="font-mono text-[11px] text-muted-foreground">{row.original.rm.code}</span>}
                    </div>
                ),
            },
            {
                id: "production",
                header: "Produksi Supplier",
                cell: ({ row }) => (
                    <div className="flex items-start gap-2">
                        <ProductionCell item={row.original} />
                        {canEditItem(row.original) && (
                            <Can perm={TRACKING_WRITE}>
                                <TrackingIconButton label={`Ubah progres ${row.original.rm.name}`} className="size-7 shrink-0" onClick={(event) => onEditProduction(row.original, event.currentTarget)}>
                                    <Pencil className="size-3.5" />
                                </TrackingIconButton>
                            </Can>
                        )}
                    </div>
                ),
            },
            {
                id: "ordered",
                header: "Dipesan",
                meta: NUMERIC,
                cell: ({ row }) => (
                    <>
                        {formatTrackingQuantity(row.original.net_ordered_qty, row.original.unit)}
                        {row.original.cancelled_qty > 0 && <span className="block text-[11px] text-muted-foreground">Dibatalkan {formatTrackingQuantity(row.original.cancelled_qty, row.original.unit)}</span>}
                    </>
                ),
            },
            { id: "shipped", header: "Dikirim", meta: NUMERIC, cell: ({ row }) => formatOptionalTrackingQuantity(row.original.shipped_qty, row.original.unit) },
            { id: "in_qc", header: "Dalam QC", meta: NUMERIC, cell: ({ row }) => formatOptionalTrackingQuantity(row.original.in_qc_qty ?? null, row.original.unit) },
            { id: "received", header: "Diterima", meta: NUMERIC, cell: ({ row }) => formatTrackingQuantity(row.original.received_qty, row.original.unit) },
            // An API without the additive field keeps the supplier open quantity, the same number from the same coverage source.
            { id: "open", header: "Open", meta: NUMERIC, cell: ({ row }) => formatTrackingQuantity(row.original.open_qty ?? row.original.supplier_open_qty, row.original.unit) },
            { id: "remaining", header: "Sisa Kirim", meta: NUMERIC, cell: ({ row }) => formatOptionalTrackingQuantity(row.original.remaining_to_ship_qty, row.original.unit) },
            {
                id: "excess",
                header: "Selisih",
                meta: NUMERIC,
                cell: ({ row }) =>
                    row.original.excess_shipped_qty !== null && row.original.excess_shipped_qty > 0
                        ? <span className="font-bold text-warning">Lebih {formatTrackingQuantity(row.original.excess_shipped_qty, row.original.unit)}</span>
                        : row.original.excess_shipped_qty === null ? UNAVAILABLE : "—",
            },
        ];
    }, [writable, mode, onEditProduction]);
    return (
        <Card className="rounded-md border-border shadow-none">
            <CardHeader><h2 className="text-sm font-bold text-foreground">Item PO</h2></CardHeader>
            <CardContent>
                <TrackingDataTable tableId="purchase-tracking-items" columns={columns} data={detail.items} getRowId={(row) => row.slug} />
            </CardContent>
        </Card>
    );
}

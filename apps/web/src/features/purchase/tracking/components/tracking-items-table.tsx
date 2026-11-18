import { Pencil } from "lucide-react";
import type { ResponsePurchaseTrackingDetailDTO, ResponsePurchaseTrackingItemDTO } from "@erp/shared/purchase/tracking/tracking.schema";
import { Can } from "@/components/auth/can";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatQuantity } from "@/lib/utils";
import { TRACKING_WRITE } from "../tracking-access";
import { UNAVAILABLE, formatTrackingDate } from "../tracking-format";
import { TRACKING_STAGE_LABELS } from "../tracking.labels";
import { TrackingIconButton } from "./tracking-icon-button";

// Quantities keep their fractions (two decimals, as the contract). A value the API reports as null stays "unavailable".
const withUnit = (value: number, unit: string | null): string => `${formatQuantity(value)}${unit ? ` ${unit}` : ""}`;
const optional = (value: number | null, unit: string | null): string => (value === null ? UNAVAILABLE : withUnit(value, unit));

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
    // An active PO takes a first progress record. A completed PO only corrects a record that exists.
    const canEditItem = (item: ResponsePurchaseTrackingItemDTO): boolean =>
        writable && (detail.capabilities.mode === "EDIT" || (detail.capabilities.mode === "CORRECTION" && item.production !== null));
    return (
        <div className="flex flex-col gap-4">
            <Table>
                <TableHeader>
                    <TableRow>
                        <TableHead>Item PO</TableHead>
                        <TableHead>Produksi</TableHead>
                        <TableHead>Dipesan</TableHead>
                        <TableHead>Dikirim</TableHead>
                        <TableHead>Sisa Kirim</TableHead>
                        <TableHead>Diterima</TableHead>
                        <TableHead>Sisa Penerimaan</TableHead>
                        <TableHead>Selisih</TableHead>
                    </TableRow>
                </TableHeader>
                <TableBody>
                    {detail.items.map((item) => (
                        <TableRow key={item.slug}>
                            <TableCell>
                                <div className="flex flex-col">
                                    <span className="text-sm font-bold">{item.rm.name}</span>
                                    {item.rm.code && <span className="font-mono text-[11px] text-muted-foreground">{item.rm.code}</span>}
                                </div>
                            </TableCell>
                            <TableCell>
                                <div className="flex items-start gap-2">
                                    <ProductionCell item={item} />
                                    {canEditItem(item) && (
                                        <Can perm={TRACKING_WRITE}>
                                            <TrackingIconButton label={`Ubah progres ${item.rm.name}`} className="size-7 shrink-0" onClick={(event) => onEditProduction(item, event.currentTarget)}>
                                                <Pencil className="size-3.5" />
                                            </TrackingIconButton>
                                        </Can>
                                    )}
                                </div>
                            </TableCell>
                            <TableCell className="tabular-nums">
                                {withUnit(item.net_ordered_qty, item.unit)}
                                {item.cancelled_qty > 0 && <span className="block text-[11px] text-muted-foreground">Dibatalkan {withUnit(item.cancelled_qty, item.unit)}</span>}
                            </TableCell>
                            <TableCell className="tabular-nums">{optional(item.shipped_qty, item.unit)}</TableCell>
                            <TableCell className="tabular-nums">{optional(item.remaining_to_ship_qty, item.unit)}</TableCell>
                            <TableCell className="tabular-nums">{withUnit(item.received_qty, item.unit)}</TableCell>
                            <TableCell className="tabular-nums">{withUnit(item.supplier_open_qty, item.unit)}</TableCell>
                            <TableCell className="tabular-nums">
                                {item.excess_shipped_qty !== null && item.excess_shipped_qty > 0
                                    ? <span className="font-bold text-warning">Lebih {withUnit(item.excess_shipped_qty, item.unit)}</span>
                                    : item.excess_shipped_qty === null ? UNAVAILABLE : "—"}
                            </TableCell>
                        </TableRow>
                    ))}
                </TableBody>
            </Table>
            {detail.totals.length > 0 && (
                <dl aria-label="Total per satuan" className="grid gap-2 rounded-md border border-border bg-muted/40 p-3 text-xs sm:grid-cols-2 lg:grid-cols-3">
                    {detail.totals.map((total) => (
                        <div key={total.unit ?? "none"} className="flex flex-col gap-0.5">
                            <dt className="font-bold text-muted-foreground">Total {total.unit ?? "tanpa satuan"}</dt>
                            <dd className="tabular-nums">Dipesan {withUnit(total.ordered_qty, total.unit)} · Dikirim {optional(total.shipped_qty, total.unit)} · Sisa kirim {optional(total.remaining_to_ship_qty, total.unit)} · Diterima {withUnit(total.received_qty, total.unit)}</dd>
                        </div>
                    ))}
                </dl>
            )}
        </div>
    );
}

import { Pencil } from "lucide-react";
import type { ResponsePurchaseTrackingDetailDTO, ResponsePurchaseTrackingItemDTO } from "@erp/shared/purchase/tracking/tracking.schema";
import { Can } from "@/components/auth/can";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatNumber } from "@/lib/utils";
import { TRACKING_WRITE } from "../tracking-access";
import { UNAVAILABLE, formatTrackingDate } from "../tracking-format";
import { TRACKING_STAGE_LABELS } from "../tracking.labels";

const withUnit = (value: number, unit: string | null): string => `${formatNumber(value)}${unit ? ` ${unit}` : ""}`;
const optional = (value: number | null, unit: string | null): string => (value === null ? UNAVAILABLE : withUnit(value, unit));

function ProductionCell({ item }: { item: ResponsePurchaseTrackingItemDTO }) {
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
    onEditProduction: (item: ResponsePurchaseTrackingItemDTO) => void;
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
                                            <Button type="button" variant="outline" size="icon" className="size-7 shrink-0" aria-label={`Ubah progres ${item.rm.name}`} onClick={() => onEditProduction(item)}>
                                                <Pencil className="size-3.5" />
                                            </Button>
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
                            <dd className="tabular-nums">Dipesan {formatNumber(total.ordered_qty)} · Dikirim {total.shipped_qty === null ? UNAVAILABLE : formatNumber(total.shipped_qty)} · Sisa kirim {total.remaining_to_ship_qty === null ? UNAVAILABLE : formatNumber(total.remaining_to_ship_qty)} · Diterima {formatNumber(total.received_qty)}</dd>
                        </div>
                    ))}
                </dl>
            )}
        </div>
    );
}

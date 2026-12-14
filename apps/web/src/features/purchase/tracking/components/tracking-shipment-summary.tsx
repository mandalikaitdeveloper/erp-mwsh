import type { ResponsePurchaseTrackingItemDTO, ResponsePurchaseTrackingShipmentDTO } from "@erp/shared/purchase/tracking/tracking.schema";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatQuantity } from "@/lib/utils";
import { UNAVAILABLE, formatTrackingDate, formatTransitDays } from "../tracking-format";
import { trackingItemEquivalent, trackingItemName, trackingItemSku } from "../tracking-item-display";

export type TrackingShipmentSummaryProps = {
    /** The latest shipment record, not the one the page opened with. */
    shipment: ResponsePurchaseTrackingShipmentDTO | null;
    /** The latest PO items: "Sisa Kirim" is read from them by item slug. */
    items: readonly ResponsePurchaseTrackingItemDTO[];
};

/** Read-only view of a shipment: the values as text, not disabled controls. */
export function TrackingShipmentSummary({ shipment, items }: TrackingShipmentSummaryProps) {
    if (shipment === null) {
        return <p className="rounded-md border border-border bg-muted/50 p-4 text-sm text-muted-foreground">Pengiriman baru tidak dapat ditambahkan pada PO ini.</p>;
    }
    const fields: Array<[string, string]> = [
        ["Metode", shipment.transport_method],
        ["Referensi", shipment.reference ?? "—"],
        ["Tanggal Kirim", formatTrackingDate(shipment.shipped_on)],
        ["Lama Pengiriman", formatTransitDays(shipment.transit_days)],
        ["ETA", formatTrackingDate(shipment.eta_date)],
        ["Tanggal Tiba", formatTrackingDate(shipment.arrived_on)],
    ];
    return (
        <div className="flex flex-col gap-5">
            <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {fields.map(([label, value]) => (
                    <div key={label}><dt className="text-[10px] font-extrabold uppercase text-muted-foreground">{label}</dt><dd className="text-sm font-medium">{value}</dd></div>
                ))}
            </dl>
            <section aria-label="Item pengiriman" className="flex flex-col gap-2">
                <h2 className="text-sm font-bold text-foreground">Item PO</h2>
                <Table>
                    <TableHeader>
                        <TableRow>
                            <TableHead>Item PO</TableHead>
                            <TableHead>Kuantitas</TableHead>
                            <TableHead>Satuan</TableHead>
                            <TableHead>Sisa Kirim</TableHead>
                        </TableRow>
                    </TableHeader>
                    <TableBody>
                        {shipment.items.map((entry) => {
                            const remaining = items.find((item) => item.slug === entry.po_item_slug)?.remaining_to_ship_qty;
                            return (
                                <TableRow key={entry.po_item_slug}>
                                    <TableCell className="whitespace-normal">
                                        <span className="text-sm font-bold break-words">{trackingItemName(entry)}</span>{entry.item ? " " : null}
                                        {entry.item && <span className="block font-mono text-[11px] text-muted-foreground break-words">{trackingItemSku(entry)}</span>}
                                    </TableCell>
                                    <TableCell className="tabular-nums">
                                        {formatQuantity(entry.quantity)}
                                        {trackingItemEquivalent(entry) !== null && " "}
                                        {trackingItemEquivalent(entry) !== null && <span className="block text-[11px] text-muted-foreground">{trackingItemEquivalent(entry)}</span>}
                                    </TableCell>
                                    <TableCell className="text-sm">{entry.unit ?? "—"}</TableCell>
                                    <TableCell className="tabular-nums">{remaining === undefined || remaining === null ? UNAVAILABLE : formatQuantity(remaining)}</TableCell>
                                </TableRow>
                            );
                        })}
                    </TableBody>
                </Table>
            </section>
        </div>
    );
}

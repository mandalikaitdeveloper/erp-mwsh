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
        <div className="flex min-w-0 flex-col gap-4 [overflow-wrap:anywhere]">
            <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                {fields.map(([label, value]) => (
                    <div key={label}><dt className="text-xs font-medium text-muted-foreground">{label}</dt><dd className="text-sm font-medium">{value}</dd></div>
                ))}
            </dl>
            <section aria-label="Item pengiriman" className="flex flex-col gap-3 border-t pt-4">
                <h2 className="text-base font-semibold">Item PO</h2>
                <Table className="table-fixed max-sm:[&_td[data-label]]:before:block max-sm:[&_td[data-label]]:before:text-muted-foreground max-sm:[&_td[data-label]]:before:content-[attr(data-label)] [&_td]:px-2 [&_td]:py-2 [&_td]:whitespace-normal [&_th]:px-2 [&_th]:whitespace-normal">
                    <TableHeader className="max-sm:sr-only">
                        <TableRow>
                            <TableHead className="w-2/5">Item PO</TableHead>
                            <TableHead>Kuantitas</TableHead>
                            <TableHead>Satuan</TableHead>
                            <TableHead>Sisa Kirim</TableHead>
                        </TableRow>
                    </TableHeader>
                    <TableBody className="max-sm:block">
                        {shipment.items.map((entry) => {
                            const remaining = items.find((item) => item.slug === entry.po_item_slug)?.remaining_to_ship_qty;
                            return (
                                <TableRow key={entry.po_item_slug} className="max-sm:grid max-sm:grid-cols-3">
                                    <TableCell className="whitespace-normal max-sm:col-span-full">
                                        <span className="text-xs font-semibold break-words">{trackingItemName(entry)}</span>{entry.item ? " " : null}
                                        {entry.item && <span className="block font-mono text-[11px] text-muted-foreground break-words">{trackingItemSku(entry)}</span>}
                                    </TableCell>
                                    <TableCell data-label="Kuantitas" className="tabular-nums">
                                        {formatQuantity(entry.quantity)}
                                        {trackingItemEquivalent(entry) !== null && " "}
                                        {trackingItemEquivalent(entry) !== null && <span className="block text-[11px] text-muted-foreground">{trackingItemEquivalent(entry)}</span>}
                                    </TableCell>
                                    <TableCell data-label="Satuan" className="text-xs">{entry.unit ?? "—"}</TableCell>
                                    <TableCell data-label="Sisa Kirim" className="tabular-nums"><span>{remaining === undefined || remaining === null ? UNAVAILABLE : formatQuantity(remaining)}</span></TableCell>
                                </TableRow>
                            );
                        })}
                    </TableBody>
                </Table>
            </section>
        </div>
    );
}

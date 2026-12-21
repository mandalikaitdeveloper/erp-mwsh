import type { ReactNode } from "react";
import type { ResponsePurchaseTrackingShipmentItemDTO } from "@erp/shared/purchase/tracking/tracking.schema";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatSignedQuantity } from "@/lib/utils";
import { formatTrackingQuantity } from "../tracking-format";
import { trackingItemEquivalent, trackingItemName, trackingItemSku } from "../tracking-item-display";
import { TRACKING_NOT_COUNTED_LABEL } from "../tracking.labels";

const EMPTY = "–";

/** Below `sm` a row is a block, so each value names its column there. */
function ValueCell({ label, children }: { label: string; children: ReactNode }) {
    return (
        <TableCell className="whitespace-normal tabular-nums sm:text-right">
            <span className="block text-muted-foreground sm:hidden">{label}</span>
            <span>{children}</span>
        </TableCell>
    );
}

/** The automatic note and the typed reasons of each counted lot. The lot code shows when the item has more than one. */
function CountNotes({ lots }: { lots: NonNullable<ResponsePurchaseTrackingShipmentItemDTO["count_result"]>["lots"] }) {
    const notes = lots.filter((lot) => lot.note || lot.opened_box_reason || lot.over_receipt_reason);
    if (notes.length === 0) return <>{EMPTY}</>;
    return (
        <ul className="flex flex-col gap-1.5">
            {notes.map((lot) => (
                <li key={lot.lot_code} className="break-words">
                    {lots.length > 1 && <span className="block font-semibold">{lot.lot_code}</span>}
                    {lot.note && <span className="block">{lot.note}</span>}
                    {lot.opened_box_reason && <span className="block">Alasan box dibuka kurang dari minimal: {lot.opened_box_reason}</span>}
                    {lot.over_receipt_reason && <span className="block">Alasan jumlah melebihi sisa PO: {lot.over_receipt_reason}</span>}
                </li>
            ))}
        </ul>
    );
}

export type TrackingCountResultTableProps = { items: readonly ResponsePurchaseTrackingShipmentItemDTO[] };

/** The items of one shipment with what the warehouse received and what QC counted (lot-inspection BR32, BR33). */
export function TrackingCountResultTable({ items }: TrackingCountResultTableProps) {
    return (
        <Table className="text-xs">
            <TableHeader className="max-sm:hidden">
                <TableRow>
                    <TableHead>Item</TableHead>
                    <TableHead className="text-right">Dikirim</TableHead>
                    <TableHead className="text-right">Diterima</TableHead>
                    <TableHead className="text-right">Hasil hitung</TableHead>
                    <TableHead className="text-right">Selisih</TableHead>
                    <TableHead>Catatan</TableHead>
                </TableRow>
            </TableHeader>
            <TableBody className="max-sm:block">
                {items.map((entry) => {
                    const result = entry.count_result;
                    const difference = result?.difference_qty ?? null;
                    return (
                        <TableRow key={entry.po_item_slug} className="max-sm:grid max-sm:grid-cols-2 max-sm:py-2">
                            <TableCell className="whitespace-normal break-words font-semibold max-sm:col-span-2">
                                {entry.item ? <span className="mr-1 font-mono text-muted-foreground">{trackingItemSku(entry)}</span> : null}
                                {trackingItemName(entry)}
                                {trackingItemEquivalent(entry) !== null ? <span className="block font-normal text-muted-foreground">{trackingItemEquivalent(entry)}</span> : null}
                            </TableCell>
                            <ValueCell label="Dikirim">{formatTrackingQuantity(entry.quantity, entry.unit)}</ValueCell>
                            <ValueCell label="Diterima">{result === null ? EMPTY : formatTrackingQuantity(result.received_qty, entry.unit)}</ValueCell>
                            <ValueCell label="Hasil hitung">{result === null || result.counted_qty === null ? TRACKING_NOT_COUNTED_LABEL : formatTrackingQuantity(result.counted_qty, entry.unit)}</ValueCell>
                            <ValueCell label="Selisih">{difference === null ? EMPTY : <span className={difference === 0 ? undefined : "font-semibold text-warning"}>{formatSignedQuantity(difference, entry.unit)}</span>}</ValueCell>
                            <TableCell className="whitespace-normal max-sm:col-span-2 sm:min-w-40">
                                <span className="block text-muted-foreground sm:hidden">Catatan</span>
                                <CountNotes lots={result?.lots ?? []} />
                            </TableCell>
                        </TableRow>
                    );
                })}
            </TableBody>
        </Table>
    );
}

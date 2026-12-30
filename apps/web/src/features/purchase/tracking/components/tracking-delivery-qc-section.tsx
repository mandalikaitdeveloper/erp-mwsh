import { Link } from "@tanstack/react-router";
import { Info } from "lucide-react";
import type {
    ResponsePurchaseTrackingItemDTO,
    ResponsePurchaseTrackingQcDTO,
    ResponsePurchaseTrackingTotalDTO,
} from "@erp/shared/purchase/tracking/tracking.schema";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { TrackingSectionCard } from "./tracking-section-card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatOptionalTrackingQuantity, formatTrackingQuantity, UNAVAILABLE } from "../tracking-format";
import { trackingItemLabel } from "../tracking-item-display";
import { formatQuantity } from "@/lib/utils";

const HEADERS = ["Item", "Dipesan", "Belum Dikirim", "Dalam Perjalanan", "Diterima", "Outstanding", "Belum Diputuskan", "HOLD", "GOOD", "REJECT", "Belum Terpenuhi Baik"] as const;
const ITEM_CELL = "sticky left-0 z-10 min-w-32 max-w-32 border-r whitespace-normal [overflow-wrap:anywhere] sm:min-w-44 sm:max-w-64";
const NUMBER_CELL = "text-right tabular-nums";

const quantity = (value: number | null | undefined): string => (value === null || value === undefined ? UNAVAILABLE : formatQuantity(value));
const qcQuantity = (qc: ResponsePurchaseTrackingQcDTO | undefined, key: keyof ResponsePurchaseTrackingQcDTO): string => quantity(qc?.[key]);

type QuantityRow = {
    remaining_to_ship_qty: number | null;
    in_transit_qty?: number | null | undefined;
    received_qty: number;
    supplier_open_qty: number;
    qc?: ResponsePurchaseTrackingQcDTO | undefined;
};

/** The ten quantity cells after `Dipesan`, in the order of the header (ui.md → Pengiriman dan QC). */
function QuantityCells({ row }: { row: QuantityRow }) {
    const { qc } = row;
    return (
        <>
            <TableCell className={NUMBER_CELL}>{quantity(row.remaining_to_ship_qty)}</TableCell>
            <TableCell className={NUMBER_CELL}>{quantity(row.in_transit_qty)}</TableCell>
            <TableCell className={NUMBER_CELL}>{quantity(row.received_qty)}</TableCell>
            <TableCell className={NUMBER_CELL}>{quantity(row.supplier_open_qty)}</TableCell>
            <TableCell className={NUMBER_CELL}>{qcQuantity(qc, "undecided_qty")}</TableCell>
            <TableCell className={NUMBER_CELL}>{qcQuantity(qc, "hold_qty")}</TableCell>
            <TableCell className={NUMBER_CELL}>{qcQuantity(qc, "good_qty")}</TableCell>
            <TableCell className={NUMBER_CELL}>{qcQuantity(qc, "reject_qty")}</TableCell>
            <TableCell className={NUMBER_CELL}>{qcQuantity(qc, "good_shortfall_qty")}</TableCell>
        </>
    );
}

export type TrackingDeliveryQcSectionProps = {
    poSlug: string;
    items: readonly ResponsePurchaseTrackingItemDTO[];
    /** One entry per unit (BR15). */
    totals: readonly ResponsePurchaseTrackingTotalDTO[];
    /** BR17: PENDING REJECT follow-ups of this PO. The Alert hides at 0. */
    pendingRejectFollowupCount: number;
};

/** Section `Pengiriman dan QC` of the PO Tracking object page (PU4 BR14, BR15, BR17). It comes with the detail: no read of its own. */
export function TrackingDeliveryQcSection({ poSlug, items, totals, pendingRejectFollowupCount }: TrackingDeliveryQcSectionProps) {
    return (
        <TrackingSectionCard label="Pengiriman dan QC" contentClassName="flex min-w-0 flex-col gap-4 px-0">
            {pendingRejectFollowupCount > 0 && (
                <Alert className="rounded-none border-info/25 bg-info/10 text-info">
                    <Info className="size-4" aria-hidden="true" />
                    <AlertDescription className="flex flex-col items-start gap-3 text-info sm:flex-row sm:items-center sm:justify-between">
                        <span>{pendingRejectFollowupCount} tindak lanjut REJECT menunggu keputusan Purchasing.</span>
                        <Button asChild variant="outline" size="sm" className="shrink-0">
                            <Link to="/purchase/po/$slug" params={{ slug: poSlug }}>Buka PO</Link>
                        </Button>
                    </AlertDescription>
                </Alert>
            )}
            <Table aria-label="Pengiriman dan QC" className="text-xs [&_th]:bg-muted [&_td]:px-2 [&_td]:py-2 [&_td]:text-xs [&_th]:px-2">
                <TableHeader>
                    <TableRow>
                        {HEADERS.map((header, index) => <TableHead key={header} scope="col" className={index === 0 ? ITEM_CELL : "text-right max-sm:max-w-32 max-sm:whitespace-normal"}>{header}</TableHead>)}
                    </TableRow>
                </TableHeader>
                <TableBody>
                    {items.map((item) => (
                        <TableRow key={item.slug}>
                            <TableCell className={`${ITEM_CELL} bg-card font-semibold`}>{trackingItemLabel(item)}</TableCell>
                            <TableCell className={NUMBER_CELL}>{formatTrackingQuantity(item.net_ordered_qty, item.unit)}</TableCell>
                            <QuantityCells row={item} />
                        </TableRow>
                    ))}
                    {totals.map((entry) => (
                        <TableRow key={`total:${entry.unit ?? ""}`} className="bg-muted/50 font-bold">
                            <TableCell className={`${ITEM_CELL} bg-muted`}>{entry.unit ? `Total ${entry.unit}` : "Total"}</TableCell>
                            <TableCell className={NUMBER_CELL}>{formatOptionalTrackingQuantity(entry.ordered_qty, null)}</TableCell>
                            <QuantityCells row={entry} />
                        </TableRow>
                    ))}
                </TableBody>
            </Table>
        </TrackingSectionCard>
    );
}

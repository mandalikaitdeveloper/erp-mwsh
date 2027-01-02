import { Link } from "@tanstack/react-router";
import type { ResponsePurchaseTrackingRowDTO } from "@erp/shared/purchase/tracking/tracking.schema";
import { ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";
import { formatTrackingNumericDate } from "../tracking-format";
import { deliveryDetailSearchForItem, type TrackingListSearch } from "../tracking-search";
import { shipmentEtaSlots, type ShipmentEtaSlot } from "../tracking-shipment-eta";
import { TRACKING_MISSING_ETA_LABEL } from "../tracking.labels";

const EMPTY_CELL = "-";
const UNSHIPPED_LABEL = "Belum dikirim";

const etaText = (eta: Date | null): string => (eta === null ? TRACKING_MISSING_ETA_LABEL : formatTrackingNumericDate(eta));

function Line({ children, muted }: { children: string; muted?: boolean }) {
    return <span className={cn("block whitespace-nowrap", muted && "text-muted-foreground")}>{children}</span>;
}

function SlotLines({ slot }: { slot: ShipmentEtaSlot }) {
    if (slot.kind === "EMPTY") return <Line>{EMPTY_CELL}</Line>;
    if (slot.kind === "UNSHIPPED") {
        return (
            <>
                <Line muted>{etaText(slot.eta)}</Line>
                <Line muted>{UNSHIPPED_LABEL}</Line>
            </>
        );
    }
    return (
        <>
            <Line>{etaText(slot.eta)}</Line>
            {slot.arrivedOn !== null && <Line>{`Tiba ${formatTrackingNumericDate(slot.arrivedOn)}`}</Line>}
        </>
    );
}

export type TrackingShipmentEtaCellProps = {
    row: ResponsePurchaseTrackingRowDTO;
    /** 0, 1, or 2: the column `ETA n` with n = index + 1. */
    index: 0 | 1 | 2;
    /** The category filter of the list, for the link to PO Delivery. */
    category: TrackingListSearch["category"];
};

/** One column `ETA n` of the PO Tracking lists (shipment-eta-list BR1 to BR4, ui.md → Cell rules). */
export function TrackingShipmentEtaCell({ row, index, category }: TrackingShipmentEtaCellProps) {
    const { slots, unshippedExtra, moreCount } = shipmentEtaSlots(row);
    const extras = index === 2;
    return (
        <div className="text-xs tabular-nums">
            <SlotLines slot={slots[index]} />
            {extras && unshippedExtra !== null && <Line muted>{`${UNSHIPPED_LABEL} ${etaText(unshippedExtra.eta)}`}</Line>}
            {extras && moreCount > 0 && (
                <Link
                    className="inline-flex items-center gap-0.5 whitespace-nowrap font-medium text-primary hover:underline max-lg:min-h-11"
                    to="/purchase/delivery/$poSlug"
                    params={{ poSlug: row.slug }}
                    search={deliveryDetailSearchForItem(undefined, category)}
                    aria-label={`Lihat ${moreCount} pengiriman lain PO ${row.po_number ?? row.slug}`}
                >
                    {`+${moreCount} lainnya`}
                    <ChevronRight className="size-3 shrink-0" aria-hidden="true" />
                </Link>
            )}
        </div>
    );
}

/**
 * The `dt`/`dd` pairs of a phone card. A pair whose column shows `-` is left out, except `ETA 1` (ui.md → Screen design
 * decisions).
 */
export function TrackingShipmentEtaPairs({ row, category }: Omit<TrackingShipmentEtaCellProps, "index">) {
    const { slots } = shipmentEtaSlots(row);
    return (
        <>
            {([0, 1, 2] as const)
                .filter((index) => index === 0 || slots[index].kind !== "EMPTY")
                .map((index) => (
                    <div key={index}>
                        <dt>{`ETA ${index + 1}`}</dt>
                        <dd>
                            <TrackingShipmentEtaCell row={row} index={index} category={category} />
                        </dd>
                    </div>
                ))}
        </>
    );
}

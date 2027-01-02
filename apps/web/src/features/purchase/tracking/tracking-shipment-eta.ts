import type { ResponsePurchaseTrackingRowDTO } from "@erp/shared/purchase/tracking/tracking.schema";

/** The columns `ETA 1`, `ETA 2`, and `ETA 3` of the PO Tracking lists (shipment-eta-list BR1). */
export const SHIPMENT_ETA_SLOT_COUNT = 3;

export type ShipmentEtaSlot =
    | { kind: "SHIPMENT"; eta: Date | null; arrivedOn: Date | null }
    | { kind: "UNSHIPPED"; eta: Date | null }
    | { kind: "EMPTY" };

export type ShipmentEtaSlots = {
    slots: [ShipmentEtaSlot, ShipmentEtaSlot, ShipmentEtaSlot];
    /** The line `Belum dikirim <date>` of `ETA 3` when its slot holds a shipment (BR3). */
    unshippedExtra: { eta: Date | null } | null;
    /** The shipments after the third, shown as `+n lainnya` (BR4). */
    moreCount: number;
};

type EtaFields = Pick<ResponsePurchaseTrackingRowDTO, "shipment_etas" | "shipment_count" | "unshipped_eta">;

/** Places the values of one list row in the three columns. The server decides every value; no date math here (FA10). */
export function shipmentEtaSlots(row: EtaFields): ShipmentEtaSlots {
    const shipments = row.shipment_etas ?? [];
    const unshipped = row.unshipped_eta ? { eta: row.unshipped_eta.eta_date } : null;
    const slot = (index: number): ShipmentEtaSlot => {
        const shipment = shipments[index];
        if (shipment) return { kind: "SHIPMENT", eta: shipment.eta_date, arrivedOn: shipment.arrived_on };
        // The first column without a shipment holds the quantity not shipped (BR3).
        if (unshipped && index === shipments.length) return { kind: "UNSHIPPED", eta: unshipped.eta };
        return { kind: "EMPTY" };
    };
    return {
        slots: [slot(0), slot(1), slot(2)],
        unshippedExtra: shipments.length >= SHIPMENT_ETA_SLOT_COUNT ? unshipped : null,
        moreCount: Math.max((row.shipment_count ?? 0) - SHIPMENT_ETA_SLOT_COUNT, 0),
    };
}

import { jakartaDay } from "../../../purchase/internal/purchase-order.shared.js";
import { overdueDaysOf } from "../../../purchase/tracking/tracking.shared.js";

// The shipment part of a QC list row (shipment-arrival BR19, AC24). The overdue rule is the one of PO Tracking.
export type ListShipmentFacts = { eta_date: Date | null; arrived_on: Date | null };

/** Whole days after the ETA while the shipment waits for `Terima Fisik`; null after the receive or before the ETA passed. */
export const shipmentOverdueDays = (shipment: ListShipmentFacts, now: Date = new Date()): number | null =>
    shipment.arrived_on === null ? overdueDaysOf(shipment.eta_date, jakartaDay(now)) : null;

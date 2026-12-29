import type { PURCHASE_TRACKING_STATUS } from "./tracking.schema.js";

// PU4 BR22: Purchasing revises the PO ETA only on a PO with status ORDERED or PARTIALLY_RECEIVED while its
// "Belum dikirim" quantity (remaining to ship, BR14) is above 0. A RECEIVED or CANCELLED PO is never revisable.
// Pure: the API uses it for PUT /:poSlug/eta and for `eta.can_revise`; the web uses it to show or hide `Ubah ETA`.
export type PurchaseTrackingPoStatus = (typeof PURCHASE_TRACKING_STATUS)[number];

const REVISABLE_STATUS: readonly PurchaseTrackingPoStatus[] = ["ORDERED", "PARTIALLY_RECEIVED"];

export function isPoEtaRevisable(status: PurchaseTrackingPoStatus, unshippedQty: number): boolean {
  return REVISABLE_STATUS.includes(status) && unshippedQty > 0;
}

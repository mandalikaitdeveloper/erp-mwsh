import { Link } from "@tanstack/react-router";
import { Info } from "lucide-react";
import { QueryPurchaseTrackingSchema } from "@erp/shared/purchase/tracking/tracking.schema";
import type { ResponseQCIncomingDTO } from "@erp/shared/qc/incoming/incoming.schema";

// The tracking detail route needs a list search; the defaults give the active tab.
const DEFAULT_TRACKING_SEARCH = QueryPurchaseTrackingSchema.parse({});

export type IncomingShipmentHintProps = {
  shipment: NonNullable<ResponseQCIncomingDTO["shipment"]>;
  /** UX only: the link needs `purchase:tracking:read`; the text shows for everyone (ui.md → Detail hint). */
  canOpenTracking: boolean;
};

/** An incoming from a shipment is changed in PO Tracking, not here (shipment-arrival BR10, AC12, AC14). */
export function IncomingShipmentHint({ shipment, canOpenTracking }: IncomingShipmentHintProps) {
  return (
    <p role="note" className="flex flex-wrap items-center gap-x-2 gap-y-1 rounded-md border border-info/25 bg-info/10 px-3 py-2 text-xs text-info">
      <Info className="size-3.5 shrink-0" aria-hidden />
      <span>Item dan dokumen diubah dari pengiriman di PO Tracking.</span>
      {canOpenTracking && (
        <Link to="/purchase/tracking/$poSlug" params={{ poSlug: shipment.po_slug }} search={DEFAULT_TRACKING_SEARCH} className="font-bold underline">Buka di PO Tracking</Link>
      )}
    </p>
  );
}

import type { ResponseQCIncomingDTO } from "@erp/shared/qc/incoming/incoming.schema";
import { INCOMING_STATUS } from "@/features/qc/components/qc-labels";
import { formatBusinessDate } from "@/features/qc/components/qc-ui";

type IncomingStatusView = (typeof INCOMING_STATUS)[keyof typeof INCOMING_STATUS];
type IncomingShipment = NonNullable<ResponseQCIncomingDTO["shipment"]>;

/** The goods of a shipment have not arrived yet (shipment-arrival BR19). QC can still receive them at any time. */
export const isOnTheWay = (incoming: Pick<ResponseQCIncomingDTO, "status" | "shipment">): boolean =>
    incoming.status === "AWAITING_RECEIPT" && Boolean(incoming.shipment);

/** Status label and tone of an incoming: "Dalam Perjalanan" for an awaiting incoming from a shipment, else the QC label. */
export const incomingStatusView = (incoming: Pick<ResponseQCIncomingDTO, "status" | "shipment">): IncomingStatusView =>
    isOnTheWay(incoming) ? { label: "Dalam Perjalanan", tone: "info" } : INCOMING_STATUS[incoming.status];

/** ETA of the shipment as a calendar day, or "-" when there is none. */
export const formatShipmentEta = (shipment: IncomingShipment | null | undefined): string =>
    shipment?.eta_date ? formatBusinessDate(shipment.eta_date.toISOString().slice(0, 10)) : "-";

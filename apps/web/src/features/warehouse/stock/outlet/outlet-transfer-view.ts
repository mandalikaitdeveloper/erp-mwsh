import type { QueryStockTransferDTO, ResponseStockTransferDTO, StockTransferLocationReferenceDTO } from "@erp/shared/warehouse/transfer/transfer.schema";

// Pure view rules of the outlet transfer screens (ui.md S7f). The server decides every step; these only pick the words and the
// controls to show (FS01).
export type OutletTransferDirection = NonNullable<QueryStockTransferDTO["direction"]>;

export const OUTLET_DIRECTION_LABELS: Record<OutletTransferDirection, string> = { SHIPMENT: "Kiriman", RETURN: "Retur" };

type Transfer = Pick<ResponseStockTransferDTO, "source" | "destination" | "source_warehouse" | "destination_warehouse">;

/** The two ends. An older response without `source` and `destination` holds Warehouse ends only. */
export function transferEnds(transfer: Transfer): { source: StockTransferLocationReferenceDTO; destination: StockTransferLocationReferenceDTO } {
    return {
        source: transfer.source ?? { kind: "WAREHOUSE", ...transfer.source_warehouse },
        destination: transfer.destination ?? { kind: "WAREHOUSE", ...transfer.destination_warehouse },
    };
}

/** A Kiriman goes to the outlet (BR77); a Retur leaves it (BR78). A transfer with no outlet end has no direction. */
export function transferDirection(transfer: Transfer): OutletTransferDirection | null {
    const ends = transferEnds(transfer);
    if (ends.destination.kind === "OUTLET") return "SHIPMENT";
    if (ends.source.kind === "OUTLET") return "RETURN";
    return null;
}

/** The Gudang end and the outlet end of a transfer, whatever its direction. */
export function transferSides(transfer: Transfer): { warehouse: StockTransferLocationReferenceDTO | null; outlet: StockTransferLocationReferenceDTO | null } {
    const { source, destination } = transferEnds(transfer);
    const ends = [source, destination];
    return { warehouse: ends.find((end) => end.kind === "WAREHOUSE") ?? null, outlet: ends.find((end) => end.kind === "OUTLET") ?? null };
}

type Lines = NonNullable<ResponseStockTransferDTO["items"]>;

/** A Retur reserves RETURN at the outlet. "Kurangi reservasi" is open while a line holds more than it prepared (BR78). */
export function hasReducibleReservation(items: Lines | undefined): boolean {
    return (items ?? []).some((line) => (line.reserved_qty ?? 0) > line.prepared_qty);
}

/** A Kiriman can be received while a line still has an open quantity (BR77). */
export function hasOpenReceiptQuantity(items: Lines | undefined): boolean {
    return (items ?? []).some((line) => line.free_qty > 0);
}

type Resolutions = NonNullable<ResponseStockTransferDTO["resolutions"]>;

/** The differences of a Retur in transit that the Gudang sends back to the outlet and the outlet has not confirmed (AC150). */
export function pendingReturnConfirmations(transfer: Pick<ResponseStockTransferDTO, "status" | "resolutions"> & Transfer): Resolutions {
    if (transfer.status !== "IN_TRANSIT" || transferDirection(transfer) !== "RETURN") return [];
    return (transfer.resolutions ?? []).filter((resolution) => resolution.kind === "RETURN" && resolution.status === "PENDING");
}

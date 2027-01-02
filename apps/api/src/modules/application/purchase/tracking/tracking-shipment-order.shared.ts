import { Prisma } from "@prisma/client";

// The shipment order of the PO Tracking reads (shipment-eta-list BR2, BR5; api.md → Reads). The number of a shipment is
// its entry order in its PO (`created_at`, then `id`), and the count covers every shipment of the PO, so a tab or a search
// never changes them. ONE tagged-template statement serves a whole page (D04, D09). The caller passes only PO ids that its
// category-scoped page returned (AB1), and calls inside its read snapshot.

type Db = Pick<Prisma.TransactionClient, "$queryRaw">;

export type ShipmentOrderRow = {
    id: string;
    po_id: string;
    no: number;
    count: number;
    eta_date: Date | null;
    arrived_on: Date | null;
};

/** Every shipment of the POs in PO and entry order; `firstN` keeps only the first numbers of each PO (the list rows, BR1). */
export const loadShipmentOrder = async (db: Db, poIds: readonly string[], firstN?: number): Promise<ShipmentOrderRow[]> => {
    if (poIds.length === 0) return [];
    const limit = firstN === undefined ? Prisma.empty : Prisma.sql`WHERE ranked.no <= ${firstN}`;
    return db.$queryRaw<ShipmentOrderRow[]>(Prisma.sql`
        SELECT ranked.id, ranked.po_id, ranked.no, ranked.count, ranked.eta_date, ranked.arrived_on
        FROM (
            SELECT sp.id, sp.po_id, sp.eta_date, sp.arrived_on,
                   (ROW_NUMBER() OVER (PARTITION BY sp.po_id ORDER BY sp.created_at, sp.id))::int AS no,
                   (COUNT(*) OVER (PARTITION BY sp.po_id))::int AS count
            FROM purchase_tracking_shipments sp
            WHERE sp.po_id = ANY(${[...poIds]})
        ) ranked
        ${limit}
        ORDER BY ranked.po_id, ranked.no`);
};

/** The shipment rows of each PO id, in entry order. */
export const groupShipmentOrder = (rows: readonly ShipmentOrderRow[]): Map<string, ShipmentOrderRow[]> => {
    const result = new Map<string, ShipmentOrderRow[]>();
    for (const row of rows) result.set(row.po_id, [...(result.get(row.po_id) ?? []), row]);
    return result;
};

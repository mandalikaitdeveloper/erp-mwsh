import { Prisma } from "@prisma/client";

// PU4 BR7, BR19, BR21 (docs/modules/purchase/tracking-simplify/data.md → Writers of the ETA row). One row per PO holds the
// first ETA (`initial_eta_date`, frozen by a trigger) and the latest PO ETA (`eta_date`). Each writer calls a helper in its own
// transaction. The helpers live in `internal/` because the writers sit in three features (A08, rule S1).

/**
 * Approval (BR19): the first ETA and the latest PO ETA are the PO ETA at the `ORDERED` transition.
 * `ON CONFLICT DO NOTHING` keeps an existing row, so a replay or a backfilled row stays as it is.
 * A null ETA writes nothing: the first ETA is set later by the tracking `PUT /:poSlug/eta` (BR22).
 */
export const insertInitialPoEta = async (tx: Prisma.TransactionClient, poId: string, eta: Date | null, actorEmail: string): Promise<void> => {
    if (eta === null) return;
    await tx.$executeRaw(Prisma.sql`
        INSERT INTO purchase_tracking_po_etas (po_id, initial_eta_date, eta_date, version, updated_by, created_at, updated_at)
        VALUES (${poId}, ${eta}::date, ${eta}::date, 1, ${actorEmail}, NOW() AT TIME ZONE 'UTC', NOW() AT TIME ZONE 'UTC')
        ON CONFLICT (po_id) DO NOTHING
    `);
};

/**
 * Amend (BR21): a new non-null PO ETA is the latest PO ETA. No row: the new value is also the first ETA. A row: `eta_date` moves,
 * `version` goes up by one, and `initial_eta_date` stays (the frozen trigger refuses a change). One atomic statement (D14).
 * A null ETA writes nothing: the row keeps the last ETA until the PO has a new one.
 */
export const upsertPoEta = async (tx: Prisma.TransactionClient, poId: string, eta: Date | null, actorEmail: string): Promise<void> => {
    if (eta === null) return;
    await tx.$executeRaw(Prisma.sql`
        INSERT INTO purchase_tracking_po_etas AS etas (po_id, initial_eta_date, eta_date, version, updated_by, created_at, updated_at)
        VALUES (${poId}, ${eta}::date, ${eta}::date, 1, ${actorEmail}, NOW() AT TIME ZONE 'UTC', NOW() AT TIME ZONE 'UTC')
        ON CONFLICT (po_id) DO UPDATE
        SET eta_date = EXCLUDED.eta_date, version = etas.version + 1, updated_by = EXCLUDED.updated_by, updated_at = EXCLUDED.updated_at
    `);
};

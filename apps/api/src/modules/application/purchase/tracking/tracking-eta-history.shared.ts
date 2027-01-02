import { Prisma } from "@prisma/client";
import { isPoEtaRevisable, type PurchaseTrackingPoStatus } from "@erp/shared/purchase/tracking/tracking-eta";
import type {
    ResponsePurchaseTrackingEtaDTO,
    ResponsePurchaseTrackingEtaHistoryEntryDTO,
} from "./tracking.schema.js";

// PU4 (docs/modules/purchase/tracking-simplify/api.md → GET /:poSlug/eta-history, data.md → Read calculations). The ETA
// history is one read over four journals; the ETA block is the pure combination of the ETA row and three facts.

type Db = Prisma.TransactionClient;

// ETA values are DATE columns (UTC midnight), so the difference of two ETAs is an exact number of days.
const MS_PER_DAY = 86_400_000;
const ZERO = new Prisma.Decimal(0);
const dateOf = (text: string): Date => new Date(`${text}T00:00:00.000Z`);

type HistoryRow = {
    kind: ResponsePurchaseTrackingEtaHistoryEntryDTO["kind"];
    revision_no: bigint | number | null;
    eta_date: string;
    previous_eta_date: string | null;
    source: ResponsePurchaseTrackingEtaHistoryEntryDTO["source"];
    shipment_slug: string | null;
    shipment_reference: string | null;
    reason: string | null;
    actor_email: string | null;
    created_at: Date;
};

/**
 * The rows of one PO, oldest first. `INITIAL` is the ETA row (its time is the PO `ordered_at`); a PO ETA revision comes from
 * the tracking journal (the first set, operation SET, is the INITIAL entry already) and from the PO amend (an `AMENDED` row whose
 * ETA changed to a value); a shipment entry comes from a shipment journal row whose `eta_date` changed. Revisions of the PO and
 * of its shipments share one number in time order. One `UNION ALL`, the same window for the page and the count (D09).
 */
const ENTRIES = (poId: string): Prisma.Sql => Prisma.sql`
    SELECT 0 AS rank, 'INITIAL' AS kind, e.po_id AS id,
           to_char(e.initial_eta_date, 'YYYY-MM-DD') AS eta_date, NULL::text AS previous_eta_date, 'PO' AS source,
           NULL::text AS shipment_slug, NULL::text AS shipment_reference, NULL::text AS reason, NULL::text AS actor_email,
           COALESCE(po.ordered_at, e.created_at) AS created_at
    FROM purchase_tracking_po_etas e JOIN purchase_orders po ON po.id = e.po_id
    WHERE e.po_id = ${poId}
    UNION ALL
    SELECT 1, 'PO_REVISION', c.id, c.after ->> 'eta_date', c.before ->> 'eta_date', 'TRACKING',
           NULL, NULL, c.reason, c.created_by, c.created_at
    FROM purchase_tracking_changes c
    WHERE c.po_id = ${poId} AND c.target = 'PO_ETA' AND c.operation <> 'SET' AND (c.after ->> 'eta_date') IS NOT NULL
    UNION ALL
    SELECT 1, 'PO_REVISION', ch.id, left(ch.after ->> 'expected_delivery_date', 10),
           NULLIF(left(ch.before ->> 'expected_delivery_date', 10), ''), 'PO_AMEND',
           NULL, NULL, ch.reason, ch.created_by, ch.created_at
    FROM purchase_order_changes ch
    WHERE ch.po_id = ${poId} AND ch.type = 'AMENDED'
      AND (ch.after ->> 'expected_delivery_date') IS NOT NULL
      AND (ch.before ->> 'expected_delivery_date') IS DISTINCT FROM (ch.after ->> 'expected_delivery_date')
    UNION ALL
    SELECT 1,
           CASE WHEN c.operation = 'CREATE' OR (c.before ->> 'eta_date') IS NULL THEN 'SHIPMENT_SET' ELSE 'SHIPMENT_REVISION' END,
           c.id, c.after ->> 'eta_date', c.before ->> 'eta_date', 'SHIPMENT',
           s.slug, s.reference, c.reason, c.created_by, c.created_at
    FROM purchase_tracking_changes c LEFT JOIN purchase_tracking_shipments s ON s.id = c.target_id
    WHERE c.po_id = ${poId} AND c.target = 'SHIPMENT'
      AND (c.after ->> 'eta_date') IS NOT NULL
      AND (c.before ->> 'eta_date') IS DISTINCT FROM (c.after ->> 'eta_date')
`;

export const readEtaHistoryPage = async (
    db: Db,
    poId: string,
    window: { skip: number; take: number },
): Promise<{ items: ResponsePurchaseTrackingEtaHistoryEntryDTO[]; total: number }> => {
    const rows = await db.$queryRaw<HistoryRow[]>(Prisma.sql`
        WITH entries AS (${ENTRIES(poId)})
        SELECT kind, eta_date, previous_eta_date, source, shipment_slug, shipment_reference, reason, actor_email, created_at,
               CASE WHEN kind IN ('PO_REVISION', 'SHIPMENT_REVISION')
                    THEN count(*) FILTER (WHERE kind IN ('PO_REVISION', 'SHIPMENT_REVISION'))
                         OVER (ORDER BY created_at, rank, id ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW) END AS revision_no
        FROM entries
        ORDER BY created_at, rank, id
        LIMIT ${window.take} OFFSET ${window.skip}
    `);
    const [counted] = await db.$queryRaw<Array<{ total: bigint }>>(Prisma.sql`WITH entries AS (${ENTRIES(poId)}) SELECT count(*) AS total FROM entries`);
    return {
        items: rows.map((row) => ({
            kind: row.kind,
            revision_no: row.revision_no === null ? null : Number(row.revision_no),
            eta_date: dateOf(row.eta_date),
            previous_eta_date: row.previous_eta_date === null ? null : dateOf(row.previous_eta_date),
            source: row.source,
            shipment: row.shipment_slug === null ? null : { slug: row.shipment_slug, reference: row.shipment_reference },
            reason: row.reason,
            actor_email: row.actor_email,
            created_at: row.created_at,
        })),
        total: Number(counted?.total ?? 0),
    };
};

/**
 * "Belum dikirim" of the PO (BR14, BR22): per item max(net ordered − confirmed shipped, 0), summed. Confirmed shipped = the
 * quantity of shipments with a ship date. The same rule as `remaining_to_ship_qty` of the detail.
 */
export const loadUnshippedQty = async (db: Db, poId: string): Promise<Prisma.Decimal> => {
    const items = await db.purchaseOrderItem.findMany({ where: { po_id: poId }, select: { id: true, ordered_qty: true, cancelled_qty: true } });
    const shipped = await db.purchaseTrackingShipmentItem.groupBy({
        by: ["po_item_id"],
        where: { po_id: poId, shipment: { shipped_on: { not: null } } },
        _sum: { quantity: true },
    });
    const shippedBy = new Map(shipped.map((row) => [row.po_item_id, row._sum.quantity ?? ZERO]));
    return items.reduce((total, item) => {
        const remaining = item.ordered_qty.minus(item.cancelled_qty).minus(shippedBy.get(item.id) ?? ZERO);
        return remaining.isPositive() ? total.plus(remaining) : total;
    }, ZERO);
};

export type PoEtaFacts = {
    status: PurchaseTrackingPoStatus;
    poDate: Date;
    expectedDeliveryDate: Date | null;
    row: { initial_eta_date: Date; eta_date: Date; version: number } | null;
    unshippedQty: Prisma.Decimal;
    earliestOpenShipmentEta: Date | null;
    canWrite: boolean;
};

/**
 * shipment-eta-list BR9: latest PO ETA − PO date in calendar days; null without a PO ETA. A stored PO ETA before the PO
 * date (an old `expected_delivery_date`) has no lead time: the contract takes no negative value.
 */
export const poEtaLeadDays = (poEta: Date | null, poDate: Date): number | null => {
    if (poEta === null) return null;
    // Both are `@db.Date` values at UTC midnight, so the quotient is a whole number of days.
    const days = (poEta.getTime() - poDate.getTime()) / MS_PER_DAY;
    return days < 0 ? null : days;
};

/**
 * The ETA block (api.md → Response). First ETA and latest PO ETA come from the row, else from `expected_delivery_date`.
 * Latest ETA (BR23) = min(ETA of the open shipments, latest PO ETA while Belum dikirim is above 0).
 */
export const buildPoEtaBlock = (facts: PoEtaFacts): ResponsePurchaseTrackingEtaDTO => {
    const initial = facts.row?.initial_eta_date ?? facts.expectedDeliveryDate;
    const poEta = facts.row?.eta_date ?? facts.expectedDeliveryDate;
    const candidates = [facts.earliestOpenShipmentEta, poEta !== null && facts.unshippedQty.greaterThan(0) ? poEta : null].filter((value): value is Date => value !== null);
    const latest = candidates.length === 0 ? null : new Date(Math.min(...candidates.map((value) => value.getTime())));
    return {
        initial_eta_date: initial,
        po_eta_date: poEta,
        latest_eta_date: latest,
        initial_delay_days: initial !== null && latest !== null ? (latest.getTime() - initial.getTime()) / MS_PER_DAY : null,
        version: facts.row?.version ?? 0,
        can_revise: facts.canWrite && isPoEtaRevisable(facts.status, Number(facts.unshippedQty.toFixed(2))),
        po_eta_lead_days: poEtaLeadDays(poEta, facts.poDate),
    };
};

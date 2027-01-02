import { Prisma } from "@prisma/client";
import type { PurchaseOrderCategoryDTO } from "@erp/shared/enums";
import { escapeLike } from "../../../../lib/sql-like.js";
import type { ShipmentOrderRow } from "./tracking-shipment-order.shared.js";
import { poEtaLeadDays } from "./tracking-eta-history.shared.js";
import {
    PURCHASE_TRACKING_INDICATOR,
    PURCHASE_TRACKING_PO_ACTIVE_STATUS,
    PURCHASE_TRACKING_PO_HISTORY_STATUS,
    PURCHASE_TRACKING_STATUS,
    type ResponsePurchaseTrackingCardsDTO,
    type ResponsePurchaseTrackingDetailDTO,
    type ResponsePurchaseTrackingEtaDTO,
    type ResponsePurchaseTrackingQcDTO,
    type ResponsePurchaseTrackingRowDTO,
} from "./tracking.schema.js";

// PO Tracking per-PO monitor read (PU4 BR1–BR6, BR23, BR24; docs/modules/purchase/tracking-simplify/data.md → Read calculations).
// ONE tagged-template statement computes, over the scoped POs: the tracking status, the latest ETA, the indicators, the next
// action, the filters of the tab, the seven cards, and the page window. A card and its list always agree (BR4), and no query
// runs per row (D09). Only static text and bound parameters: no `$queryRawUnsafe`, no interpolated identifiers (S10).
// The day is a parameter (`today`, an Asia/Jakarta calendar day as YYYY-MM-DD), so the SQL never reads the clock (AC10, AC12).

type Db = Pick<Prisma.TransactionClient, "$queryRaw">;

export type MonitorIndicator = (typeof PURCHASE_TRACKING_INDICATOR)[number];
export type MonitorTab = "active" | "history";

export type MonitorFilter = {
    categories: readonly PurchaseOrderCategoryDTO[];
    /** `any` (the detail read of one PO) applies no tab membership. */
    tab: MonitorTab | "any";
    /** The detail read: only this PO is scoped, so its row and cards come from the same statement. */
    po_id?: string | undefined;
    /** Old client filter: the stored PO status (`active` also accepts RECEIVED, PU4 api.md → Query). */
    status?: (typeof PURCHASE_TRACKING_STATUS)[number] | undefined;
    tracking_status?: (typeof PURCHASE_TRACKING_PO_ACTIVE_STATUS)[number] | (typeof PURCHASE_TRACKING_PO_HISTORY_STATUS)[number] | undefined;
    indicator?: "OVERDUE" | "UPCOMING_ETA" | undefined;
    search?: string | undefined;
    /** The Asia/Jakarta calendar day, YYYY-MM-DD. */
    today: string;
};

export type MonitorRow = {
    po_id: string;
    tracking_status: NonNullable<ResponsePurchaseTrackingRowDTO["tracking_status"]>;
    latest_eta_date: Date | null;
    overdue_days: number | null;
    /** Every indicator that the statement knows. DELIVERY_ISSUE from a count flag joins later (`withCountFlagIssue`). */
    indicators: MonitorIndicator[];
    next_action: NonNullable<ResponsePurchaseTrackingRowDTO["next_action"]>;
    has_pending_reject_followup: boolean;
    references: string[];
    /** shipment-eta-list BR3: the PO is open and "Belum dikirim" is above 0. */
    has_unshipped: boolean;
    /** The latest PO ETA (BR23 PO part): `purchase_tracking_po_etas.eta_date`, else the PO `expected_delivery_date`. */
    po_eta_date: Date | null;
};

export type MonitorResult = { rows: MonitorRow[]; total: number; cards: ResponsePurchaseTrackingCardsDTO };

// The category literals are fixed text, never user input: the closed enum picks one of three fragments.
const categorySql = (category: PurchaseOrderCategoryDTO): Prisma.Sql =>
    category === "FRAGRANCE"
        ? Prisma.sql`sup.is_fragrance = true`
        : category === "IMPORT"
            ? Prisma.sql`(sup.is_fragrance = false AND sup.source = 'IMPORT')`
            : Prisma.sql`(sup.is_fragrance = false AND sup.source = 'LOCAL')`;

/** BR6: the window of Upcoming ETA, in days (termin-tracking BR21). */
const UPCOMING_DAYS = 7;

const trackedStatuses = [...PURCHASE_TRACKING_STATUS] as string[];
const activeStatuses = [...PURCHASE_TRACKING_PO_ACTIVE_STATUS] as string[];
const historyStatuses = [...PURCHASE_TRACKING_PO_HISTORY_STATUS] as string[];

const monitorCtes = (filter: MonitorFilter): Prisma.Sql => {
    const scope = Prisma.join(filter.categories.map(categorySql), " OR ");
    const pattern = filter.search ? `%${escapeLike(filter.search)}%` : null;
    // BR13: the search matches the PO number or the reference (BL number) of any shipment of the PO.
    const search = pattern === null
        ? Prisma.empty
        : Prisma.sql`AND (po.po_number ILIKE ${pattern} OR EXISTS (
              SELECT 1 FROM purchase_tracking_shipments sr WHERE sr.po_id = po.id AND sr.reference ILIKE ${pattern}))`;
    const today = Prisma.sql`${filter.today}::date`;
    const onePo = filter.po_id ? Prisma.sql`AND po.id = ${filter.po_id}` : Prisma.empty;
    return Prisma.sql`
        scoped AS (
            -- BR1, S05: the category scope comes before rows, counts, and search.
            SELECT po.id AS po_id, po.po_date, po.status::text AS po_status,
                   COALESCE(eta.eta_date, po.expected_delivery_date) AS po_eta_date
            FROM purchase_orders po
            JOIN suppliers sup ON sup.id = po.supplier_id
            LEFT JOIN purchase_tracking_po_etas eta ON eta.po_id = po.id
            WHERE po.status::text = ANY(${trackedStatuses})
              AND (${scope})
              -- BR3 of tracking: a PO with one old line (no item) never shows.
              AND NOT EXISTS (SELECT 1 FROM purchase_order_items old_line WHERE old_line.po_id = po.id AND old_line.item_id IS NULL)
              ${search}
              ${onePo}
        ),
        item_facts AS (
            SELECT it.po_id,
                   GREATEST(it.ordered_qty - it.cancelled_qty, 0) AS net_qty,
                   COALESCE(sh.shipped, 0) AS shipped_qty,
                   COALESCE(sh.in_transit, 0) AS in_transit_qty,
                   COALESCE(pb.finished, 0) AS finished_qty
            FROM purchase_order_items it
            JOIN scoped s ON s.po_id = it.po_id
            LEFT JOIN LATERAL (
                SELECT SUM(si.quantity) FILTER (WHERE sp.shipped_on IS NOT NULL) AS shipped,
                       SUM(si.quantity) FILTER (WHERE sp.shipped_on IS NOT NULL AND sp.arrived_on IS NULL) AS in_transit
                FROM purchase_tracking_shipment_items si
                JOIN purchase_tracking_shipments sp ON sp.id = si.shipment_id
                WHERE si.po_item_id = it.id
            ) sh ON true
            LEFT JOIN LATERAL (
                SELECT SUM(b.quantity) AS finished
                FROM purchase_tracking_production_batches b
                WHERE b.po_item_id = it.id AND b.actual_finish_date IS NOT NULL
            ) pb ON true
        ),
        po_qty AS (
            SELECT po_id,
                   SUM(GREATEST(net_qty - shipped_qty, 0)) AS unshipped_qty,
                   SUM(in_transit_qty) AS in_transit_qty,
                   -- BR2: a finished production quantity (Siap kirim) above what is shipped.
                   BOOL_OR(LEAST(finished_qty, net_qty) > shipped_qty) AS finished_unshipped
            FROM item_facts
            GROUP BY po_id
        ),
        shipment_facts AS (
            SELECT sp.po_id,
                   MIN(sp.eta_date) FILTER (WHERE sp.arrived_on IS NULL) AS open_eta,
                   -- BR6: a shipment before Terima Fisik without an active Packing List file (or without an incoming).
                   BOOL_OR(sp.arrived_on IS NULL AND NOT EXISTS (
                       SELECT 1
                       FROM qc_incomings inc
                       JOIN qc_attachments att ON att.incoming_id = inc.id
                       WHERE inc.tracking_shipment_id = sp.id
                         AND att.document_type = 'PACKING_LIST'
                         AND att.deleted_at IS NULL
                   )) AS missing_packing_list
            FROM purchase_tracking_shipments sp
            JOIN scoped s ON s.po_id = sp.po_id
            GROUP BY sp.po_id
        ),
        qc_facts AS (
            -- BR15: Belum diputuskan = hold_qty of lots without a quality status; any hold_qty keeps a PO off Selesai (BR3).
            SELECT it.po_id,
                   COALESCE(SUM(lot.hold_qty) FILTER (WHERE lot.quality_status IS NULL), 0) AS undecided_qty,
                   BOOL_OR(lot.hold_qty > 0) AS any_hold
            FROM qc_lots lot
            -- data.md → Read calculations: only lots of incomings that are not cancelled.
            JOIN qc_incomings qinc ON qinc.id = lot.incoming_id AND qinc.status::text <> 'CANCELLED'
            JOIN purchase_order_items it ON it.id = lot.po_item_id
            JOIN scoped s ON s.po_id = it.po_id
            GROUP BY it.po_id
        ),
        followup_facts AS (
            SELECT DISTINCT f.po_id
            FROM purchase_reject_followups f
            JOIN scoped s ON s.po_id = f.po_id
            WHERE f.status = 'PENDING'
        ),
        derived AS (
            SELECT s.po_id, s.po_date, s.po_status, s.po_eta_date,
                   COALESCE(pq.unshipped_qty, 0) AS unshipped_qty,
                   COALESCE(pq.in_transit_qty, 0) AS in_transit_qty,
                   (COALESCE(pq.finished_unshipped, false) AND s.po_status IN ('ORDERED', 'PARTIALLY_RECEIVED')) AS can_ship,
                   sf.open_eta,
                   COALESCE(sf.missing_packing_list, false) AS missing_packing_list,
                   COALESCE(qf.undecided_qty, 0) AS undecided_qty,
                   COALESCE(qf.any_hold, false) AS any_hold,
                   (ff.po_id IS NOT NULL) AS pending_followup
            FROM scoped s
            LEFT JOIN po_qty pq ON pq.po_id = s.po_id
            LEFT JOIN shipment_facts sf ON sf.po_id = s.po_id
            LEFT JOIN qc_facts qf ON qf.po_id = s.po_id
            LEFT JOIN followup_facts ff ON ff.po_id = s.po_id
        ),
        statused AS (
            SELECT d.*,
                   -- BR2: one status, first match wins.
                   CASE
                       WHEN d.po_status = 'CANCELLED' THEN 'CANCELLED'
                       WHEN d.po_status = 'RECEIVED' AND NOT d.any_hold AND NOT d.pending_followup THEN 'COMPLETED'
                       WHEN d.po_status = 'RECEIVED' THEN 'FULLY_RECEIVED'
                       WHEN d.po_status = 'PARTIALLY_RECEIVED' THEN 'PARTIALLY_RECEIVED'
                       WHEN d.in_transit_qty > 0 THEN 'IN_TRANSIT'
                       WHEN d.can_ship THEN 'WAITING_SHIPMENT'
                       ELSE 'ORDERED'
                   END AS tracking_status,
                   -- BR23: the earliest open shipment ETA, and the latest PO ETA while Belum dikirim is above 0.
                   LEAST(d.open_eta, CASE WHEN d.unshipped_qty > 0 THEN d.po_eta_date END) AS latest_eta
            FROM derived d
        ),
        flagged AS (
            SELECT st.*,
                   (st.tracking_status NOT IN ('COMPLETED', 'CANCELLED')) AS is_open,
                   COALESCE(st.tracking_status NOT IN ('COMPLETED', 'CANCELLED') AND st.latest_eta < ${today}, false) AS overdue,
                   COALESCE(st.tracking_status NOT IN ('COMPLETED', 'CANCELLED') AND st.latest_eta >= ${today}
                       AND st.latest_eta <= ${today} + ${UPCOMING_DAYS}::int, false) AS upcoming
            FROM statused st
        ),
        monitor AS (
            SELECT fl.po_id, fl.po_date, fl.po_status, fl.tracking_status, fl.latest_eta, fl.pending_followup, fl.overdue, fl.upcoming,
                   (fl.is_open AND fl.unshipped_qty > 0) AS has_unshipped, fl.po_eta_date,
                   CASE WHEN fl.overdue THEN (${today} - fl.latest_eta) END AS overdue_days,
                   -- BR6: ON_SCHEDULE never comes with OVERDUE or UPCOMING_ETA. A history PO has no indicator.
                   array_remove(ARRAY[
                       CASE WHEN fl.overdue THEN 'OVERDUE' END,
                       CASE WHEN fl.upcoming THEN 'UPCOMING_ETA' END,
                       CASE WHEN fl.is_open AND fl.missing_packing_list THEN 'MISSING_PACKING_LIST' END,
                       CASE WHEN fl.is_open AND fl.undecided_qty > 0 THEN 'PENDING_QC' END,
                       CASE WHEN fl.is_open AND fl.pending_followup THEN 'DELIVERY_ISSUE' END,
                       CASE WHEN fl.is_open AND fl.latest_eta IS NOT NULL AND NOT fl.overdue AND NOT fl.upcoming THEN 'ON_SCHEDULE' END
                   ]::text[], NULL) AS indicators,
                   -- D3: the first match in the order of ui.md → Tindakan.
                   CASE
                       WHEN NOT fl.is_open THEN 'MONITOR'
                       WHEN fl.overdue THEN 'FOLLOW_UP_SUPPLIER'
                       WHEN fl.missing_packing_list THEN 'COMPLETE_PACKING_LIST'
                       WHEN fl.pending_followup THEN 'DECIDE_REJECT_FOLLOWUP'
                       WHEN fl.can_ship THEN 'CREATE_DELIVERY'
                       WHEN fl.undecided_qty > 0 THEN 'MONITOR_QC'
                       ELSE 'MONITOR'
                   END AS next_action
            FROM flagged fl
        )`;
};

/** The tab, the old status filter, the card filters: the closed enums pick fixed fragments, the values are bound. */
const filterSql = (filter: MonitorFilter): Prisma.Sql => {
    const tab = filter.tab === "any"
        ? Prisma.sql`TRUE`
        : Prisma.sql`m.tracking_status = ANY(${filter.tab === "active" ? activeStatuses : historyStatuses})`;
    const status = filter.status ? Prisma.sql`AND m.po_status = ${filter.status}` : Prisma.empty;
    const trackingStatus = filter.tracking_status ? Prisma.sql`AND m.tracking_status = ${filter.tracking_status}` : Prisma.empty;
    const indicator = filter.indicator === "OVERDUE" ? Prisma.sql`AND m.overdue`
        : filter.indicator === "UPCOMING_ETA" ? Prisma.sql`AND m.upcoming`
            : Prisma.empty;
    return Prisma.sql`${tab} ${status} ${trackingStatus} ${indicator}`;
};

// BR1: tab `active` lists by the latest ETA (overdue first, no ETA last); `history` keeps the PO date.
// `alias` is a constant of this file ("m" for the monitor CTE, "p" for its page), never request input.
const orderSql = (tab: MonitorTab | "any", alias: "m" | "p"): Prisma.Sql => {
    const a = Prisma.raw(alias);
    return tab === "active"
        ? Prisma.sql`${a}.latest_eta ASC NULLS LAST, ${a}.po_date DESC, ${a}.po_id DESC`
        : Prisma.sql`${a}.po_date DESC, ${a}.po_id DESC`;
};

type MonitorSqlRow = {
    total: number;
    open: number;
    waiting_shipment: number;
    in_transit: number;
    upcoming_eta: number;
    overdue: number;
    partially_received: number;
    completed: number;
    po_id: string | null;
    tracking_status: MonitorRow["tracking_status"] | null;
    latest_eta: Date | null;
    overdue_days: number | null;
    indicators: MonitorIndicator[] | null;
    next_action: MonitorRow["next_action"] | null;
    pending_followup: boolean | null;
    shipment_references: string[] | null;
    has_unshipped: boolean | null;
    po_eta_date: Date | null;
};

/**
 * One statement for the rows of the page and the cards (BR4). The cards count over the category and the search only, never
 * over `tracking_status`, `indicator`, or the tab (design choice D1). `total` counts the filtered rows for the paging.
 */
export const readTrackingMonitor = async (db: Db, filter: MonitorFilter, window: { skip: number; take: number }): Promise<MonitorResult> => {
    const result = await db.$queryRaw<MonitorSqlRow[]>(Prisma.sql`
        WITH ${monitorCtes(filter)},
        cards AS (
            SELECT COUNT(*) FILTER (WHERE ${filterSql(filter)})::int AS total,
                   COUNT(*) FILTER (WHERE m.tracking_status = ANY(${activeStatuses}))::int AS open,
                   COUNT(*) FILTER (WHERE m.tracking_status = 'WAITING_SHIPMENT')::int AS waiting_shipment,
                   COUNT(*) FILTER (WHERE m.tracking_status = 'IN_TRANSIT')::int AS in_transit,
                   COUNT(*) FILTER (WHERE m.upcoming)::int AS upcoming_eta,
                   COUNT(*) FILTER (WHERE m.overdue)::int AS overdue,
                   COUNT(*) FILTER (WHERE m.tracking_status = 'PARTIALLY_RECEIVED')::int AS partially_received,
                   COUNT(*) FILTER (WHERE m.tracking_status = 'COMPLETED')::int AS completed
            FROM monitor m
        )
        SELECT c.total, c.open, c.waiting_shipment, c.in_transit, c.upcoming_eta, c.overdue, c.partially_received, c.completed,
               p.po_id, p.tracking_status, p.latest_eta, p.overdue_days, p.indicators, p.next_action, p.pending_followup,
               p.has_unshipped, p.po_eta_date,
               CASE WHEN p.po_id IS NULL THEN NULL ELSE ARRAY(
                   SELECT ref.reference
                   FROM (SELECT DISTINCT sr.reference FROM purchase_tracking_shipments sr WHERE sr.po_id = p.po_id AND sr.reference IS NOT NULL) ref
                   ORDER BY ref.reference ASC LIMIT 10
               ) END AS shipment_references
        FROM cards c
        LEFT JOIN LATERAL (
            SELECT m.po_id, m.po_date, m.tracking_status, m.latest_eta, m.overdue_days, m.indicators, m.next_action, m.pending_followup,
                   m.has_unshipped, m.po_eta_date
            FROM monitor m
            WHERE ${filterSql(filter)}
            ORDER BY ${orderSql(filter.tab, "m")}
            LIMIT ${window.take} OFFSET ${window.skip}
        ) p ON true
        ORDER BY ${orderSql(filter.tab, "p")}`);
    const first = result[0];
    if (!first) return { rows: [], total: 0, cards: emptyCards() };
    return {
        total: first.total,
        cards: {
            open: first.open,
            waiting_shipment: first.waiting_shipment,
            in_transit: first.in_transit,
            upcoming_eta: first.upcoming_eta,
            overdue: first.overdue,
            partially_received: first.partially_received,
            completed: first.completed,
        },
        rows: result.flatMap((row) => row.po_id === null || row.tracking_status === null || row.next_action === null ? [] : [{
            po_id: row.po_id,
            tracking_status: row.tracking_status,
            latest_eta_date: row.latest_eta,
            overdue_days: row.overdue_days,
            indicators: row.indicators ?? [],
            next_action: row.next_action,
            has_pending_reject_followup: row.pending_followup ?? false,
            references: row.shipment_references ?? [],
            has_unshipped: row.has_unshipped ?? false,
            po_eta_date: row.po_eta_date,
        }]),
    };
};

export const emptyCards = (): ResponsePurchaseTrackingCardsDTO => ({
    open: 0, waiting_shipment: 0, in_transit: 0, upcoming_eta: 0, overdue: 0, partially_received: 0, completed: 0,
});

/** The wire order of the indicators (api.md): the same PO always lists them in one order. */
const sortIndicators = (indicators: readonly MonitorIndicator[]): MonitorIndicator[] =>
    PURCHASE_TRACKING_INDICATOR.filter((indicator) => indicators.includes(indicator));

/**
 * BR6 Delivery Issue also comes from a count flag (`SHORTAGE` or `SURPLUS_OVER_TOLERANCE`, lot-inspection BR31). The flag
 * rules need the coverage facts that the row hydration already loads, so the mapper adds it to the indicators of the statement.
 */
export const withCountFlagIssue = (
    indicators: readonly MonitorIndicator[],
    flags: ReadonlyArray<string>,
    open: boolean,
): MonitorIndicator[] => {
    const issue = open && flags.some((flag) => flag === "SHORTAGE" || flag === "SURPLUS_OVER_TOLERANCE");
    return sortIndicators(issue ? [...indicators, "DELIVERY_ISSUE"] : indicators);
};

/**
 * BR14 Dalam perjalanan per PO Item: the quantity of shipments that are shipped and have no `Terima Fisik`. One grouped
 * query for a page of POs (D09). The map key is the PO Item id.
 */
export const loadInTransitByItem = async (db: Prisma.TransactionClient, poIds: readonly string[]): Promise<Map<string, Prisma.Decimal>> => {
    if (poIds.length === 0) return new Map();
    const rows = await db.purchaseTrackingShipmentItem.groupBy({
        by: ["po_item_id"],
        where: { po_id: { in: [...poIds] }, shipment: { shipped_on: { not: null }, arrived_on: null } },
        _sum: { quantity: true },
    });
    return new Map(rows.flatMap((row) => (row._sum.quantity ? [[row.po_item_id, row._sum.quantity] as const] : [])));
};

// ─── Detail (PU4 T15: BR14, BR15, BR17, BR7, BR22, BR23) ──────────────────────
type QcQuantities = { undecided: Prisma.Decimal; hold: Prisma.Decimal; good: Prisma.Decimal; reject: Prisma.Decimal };

/**
 * BR15: QC quantities per PO Item from its lots, in one grouped query for the PO (D09). Belum diputuskan = `hold_qty` of lots
 * without a quality status; HOLD = `hold_qty` of lots decided HOLD; GOOD = `good_qty`; REJECT = `reject_qty`. Read only (BR16).
 */
export const loadQcByItem = async (db: Prisma.TransactionClient, poItemIds: readonly string[]): Promise<Map<string, QcQuantities>> => {
    const result = new Map<string, QcQuantities>();
    if (poItemIds.length === 0) return result;
    const rows = await db.qCLot.groupBy({
        by: ["po_item_id", "quality_status"],
        where: { po_item_id: { in: [...poItemIds] }, incoming: { status: { not: "CANCELLED" } } },
        _sum: { hold_qty: true, good_qty: true, reject_qty: true },
    });
    const zero = new Prisma.Decimal(0);
    for (const row of rows) {
        const entry = result.get(row.po_item_id) ?? { undecided: zero, hold: zero, good: zero, reject: zero };
        result.set(row.po_item_id, {
            undecided: row.quality_status === null ? entry.undecided.plus(row._sum.hold_qty ?? 0) : entry.undecided,
            hold: row.quality_status === "HOLD" ? entry.hold.plus(row._sum.hold_qty ?? 0) : entry.hold,
            good: entry.good.plus(row._sum.good_qty ?? 0),
            reject: entry.reject.plus(row._sum.reject_qty ?? 0),
        });
    }
    return result;
};

const qcOf = (net: number, qc: QcQuantities | undefined): ResponsePurchaseTrackingQcDTO => {
    const good = qc?.good ?? new Prisma.Decimal(0);
    return {
        undecided_qty: qc ? toWireQty(qc.undecided) : 0,
        hold_qty: qc ? toWireQty(qc.hold) : 0,
        good_qty: toWireQty(good),
        reject_qty: qc ? toWireQty(qc.reject) : 0,
        // BR15: Belum terpenuhi baik = max(net ordered - GOOD, 0), in Decimal.
        good_shortfall_qty: toWireQty(Prisma.Decimal.max(new Prisma.Decimal(net).minus(good), 0)),
    };
};

/** BR14, BR15: the in-transit and QC quantities per item, and the QC quantities per unit (the sum of its items). */
export const withDetailQuantities = <D extends Pick<ResponsePurchaseTrackingDetailDTO, "items" | "totals">>(
    detail: D,
    poItemIds: readonly string[],
    qcByItem: ReadonlyMap<string, QcQuantities>,
    inTransit: ReadonlyMap<string, Prisma.Decimal>,
): Pick<ResponsePurchaseTrackingDetailDTO, "items" | "totals"> => {
    const items = detail.items.map((item, index) => {
        const id = poItemIds[index]!;
        return {
            ...item,
            in_transit_qty: toWireQty(inTransit.get(id) ?? new Prisma.Decimal(0)),
            qc: qcOf(item.net_ordered_qty, qcByItem.get(id)),
        };
    });
    const totals = detail.totals.map((total) => {
        const members = detail.items.flatMap((item, index) => (item.unit === total.unit ? [poItemIds[index]!] : []));
        const sum = (pick: (qc: QcQuantities) => Prisma.Decimal): Prisma.Decimal =>
            members.reduce((acc, id) => acc.plus(qcByItem.get(id) ? pick(qcByItem.get(id)!) : 0), new Prisma.Decimal(0));
        return {
            ...total,
            qc: qcOf(total.ordered_qty, { undecided: sum((qc) => qc.undecided), hold: sum((qc) => qc.hold), good: sum((qc) => qc.good), reject: sum((qc) => qc.reject) }),
        };
    });
    return { items, totals };
};

const MS_PER_DAY = 86_400_000;

/** api.md → Response (GET /:poSlug): the `eta` block. Without an ETA row the PO ETA is both the first and the latest PO ETA. */
export const buildEtaBlock = (input: {
    row: { initial_eta_date: Date; eta_date: Date; version: number } | null;
    po_date: Date;
    expected_delivery_date: Date | null;
    latest_eta_date: Date | null;
    canRevise: boolean;
}): ResponsePurchaseTrackingEtaDTO => {
    const initial = input.row?.initial_eta_date ?? input.expected_delivery_date;
    const poEta = input.row?.eta_date ?? input.expected_delivery_date;
    return {
        initial_eta_date: initial,
        po_eta_date: poEta,
        latest_eta_date: input.latest_eta_date,
        // Latest minus first ETA, in whole days; null without both (api.md).
        initial_delay_days: initial && input.latest_eta_date
            ? new Prisma.Decimal(input.latest_eta_date.getTime() - initial.getTime()).div(MS_PER_DAY).toNumber()
            : null,
        version: input.row?.version ?? 0,
        can_revise: input.canRevise,
        po_eta_lead_days: poEtaLeadDays(poEta, input.po_date),
    };
};

type MonitorPo = {
    source: NonNullable<ResponsePurchaseTrackingRowDTO["source"]>;
    items: ReadonlyArray<{ id: string; rm_uom_snapshot: string | null }>;
};

const toWireQty = (value: Prisma.Decimal): number => Number(value.toFixed(2)) + 0;

/**
 * The list row of the first tab: the legacy row of `buildRow` plus the monitor fields (PU4 BR2, BR5, BR6, BR13, BR14, BR23).
 * `overdue_days` now comes from the latest ETA (BR6). Until PU1 merges, `source` is the PO source and `priority` is null (N3).
 */
export const toMonitorRow = (
    base: ResponsePurchaseTrackingRowDTO,
    monitor: MonitorRow,
    po: MonitorPo,
    inTransit: ReadonlyMap<string, Prisma.Decimal>,
    /** The first three shipments of the PO (`loadShipmentOrder` with `firstN` 3); each carries the count of all. */
    shipments: readonly ShipmentOrderRow[],
): ResponsePurchaseTrackingRowDTO => {
    const open = monitor.tracking_status !== "COMPLETED" && monitor.tracking_status !== "CANCELLED";
    const inTransitOf = (unit: string | null): Prisma.Decimal =>
        po.items.reduce((sum, item) => (item.rm_uom_snapshot === unit ? sum.plus(inTransit.get(item.id) ?? 0) : sum), new Prisma.Decimal(0));
    return {
        ...base,
        overdue_days: monitor.overdue_days,
        totals: base.totals.map((total) => ({
            ...total,
            in_transit_qty: total.shipped_qty === null ? null : toWireQty(inTransitOf(total.unit)),
        })),
        tracking_status: monitor.tracking_status,
        indicators: withCountFlagIssue(monitor.indicators, base.quantity_flags, open),
        latest_eta_date: open ? monitor.latest_eta_date : null,
        next_action: monitor.next_action,
        item_count: po.items.length,
        references: monitor.references,
        source: po.source,
        priority: null,
        shipment_etas: shipments.map(({ no, eta_date, arrived_on }) => ({ no, eta_date, arrived_on })),
        shipment_count: shipments[0]?.count ?? 0,
        unshipped_eta: monitor.has_unshipped ? { eta_date: monitor.po_eta_date } : null,
    };
};

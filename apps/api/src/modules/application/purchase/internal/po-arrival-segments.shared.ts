import type { PurchaseOrderArrivalSegmentsDTO } from "@erp/shared/purchase/po/po.schema";
import { jakartaDay, MS_PER_DAY } from "../../../../lib/business-day.js";

// po-eta-lead-time (BR3–BR8, BR10; flow.md → Chain): the segment chain of one PO item line. Pure: no database, no clock.
// D0 = PO creation day, D1 = Ordered day, D2 = production start, D3 = production finish, D4 = arrival.
// Every date is a calendar day at UTC midnight; `created_at` and `ordered_at` are instants read as Asia/Jakarta days.

/** BR3: before `ORDERED`, the Ordered day is the deadline, 7 days after creation. */
const ORDER_DEADLINE_DAYS = 7;

export type ArrivalSegmentsInput = {
    created_at: Date;
    ordered_at: Date | null;
    /** The due date of the first payment term (lowest `sort_order`); null for a PO without terms. */
    first_due_date: Date | null;
    production: { actual_start_date: Date | null; actual_finish_date: Date | null; production_days: number | null } | null;
    /** The shipments that carry the item. */
    shipments: ReadonlyArray<{ shipped_on: Date | null; eta_date: Date | null; arrived_on: Date | null }>;
    /** BR5: the average production days of the PO supplier × item; null without a finished production. */
    production_history_days: number | null;
    /** BR6: the average shipping days of the PO supplier; null without an arrived shipment. */
    shipping_history_days: number | null;
};

type Arrival = { date: Date; source: "ACTUAL" | "PURCHASE_INPUT" };
type Dated<S extends string> = { date: Date; source: S };

const addDays = (start: Date, days: number): Date => new Date(start.getTime() + days * MS_PER_DAY);
const laterOf = (a: Date, b: Date): Date => (a.getTime() >= b.getTime() ? a : b);
/** BR10: a span below 0 from stored dates shows 0. Both days are at UTC midnight, so the quotient is a whole number. */
const daysBetween = (from: Date, to: Date): number => Math.max(0, (to.getTime() - from.getTime()) / MS_PER_DAY);

const orderedDayOf = (input: ArrivalSegmentsInput, created: Date): Dated<"ACTUAL" | "ORDER_DEADLINE"> =>
    input.ordered_at === null
        ? { date: addDays(created, ORDER_DEADLINE_DAYS), source: "ORDER_DEADLINE" }
        : { date: laterOf(jakartaDay(input.ordered_at), created), source: "ACTUAL" };

const productionStartOf = (input: ArrivalSegmentsInput, ordered: Date): Dated<"ACTUAL" | "TERM_DUE" | "NO_TERM"> => {
    const actual = input.production?.actual_start_date ?? null;
    if (actual !== null) return { date: actual, source: "ACTUAL" };
    if (input.first_due_date !== null) return { date: laterOf(input.first_due_date, ordered), source: "TERM_DUE" };
    return { date: ordered, source: "NO_TERM" };
};

const productionFinishOf = (input: ArrivalSegmentsInput, start: Date): Dated<"ACTUAL" | "PURCHASE_INPUT" | "HISTORY"> | null => {
    const actual = input.production?.actual_finish_date ?? null;
    if (actual !== null) return { date: actual, source: "ACTUAL" };
    const entered = input.production?.production_days ?? null;
    if (entered !== null) return { date: addDays(start, entered), source: "PURCHASE_INPUT" };
    if (input.production_history_days !== null) return { date: addDays(start, input.production_history_days), source: "HISTORY" };
    return null;
};

/** BR8: the latest date over the shipments, each with its ATA, else its ETA. On an equal date a pending ETA wins. */
const shipmentArrivalOf = (shipments: ArrivalSegmentsInput["shipments"]): Arrival | null => {
    const arrivals = shipments.flatMap((shipment): Arrival[] => {
        if (shipment.arrived_on !== null) return [{ date: shipment.arrived_on, source: "ACTUAL" }];
        return shipment.eta_date === null ? [] : [{ date: shipment.eta_date, source: "PURCHASE_INPUT" }];
    });
    return arrivals.reduce<Arrival | null>((latest, next) => {
        if (latest === null || next.date.getTime() > latest.date.getTime()) return next;
        return next.date.getTime() === latest.date.getTime() && next.source === "PURCHASE_INPUT" ? next : latest;
    }, null);
};

export function arrivalSegmentsOf(input: ArrivalSegmentsInput): PurchaseOrderArrivalSegmentsDTO {
    const created = jakartaDay(input.created_at);
    const ordered = orderedDayOf(input, created);
    const start = productionStartOf(input, ordered.date);
    const finish = productionFinishOf(input, start.date);

    let arrival: Dated<"ACTUAL" | "PURCHASE_INPUT" | "HISTORY"> | null = shipmentArrivalOf(input.shipments);
    if (arrival === null && finish !== null && input.shipping_history_days !== null) {
        arrival = { date: addDays(finish.date, input.shipping_history_days), source: "HISTORY" };
    }
    // BR7: without a production finish only an actual arrival gives the date and the total.
    if (finish === null && arrival?.source !== "ACTUAL") arrival = null;

    return {
        approval: { days: daysBetween(created, ordered.date), source: ordered.source },
        payment_wait: { days: daysBetween(ordered.date, start.date), source: start.source },
        production: finish === null ? { days: null, source: null } : { days: daysBetween(start.date, finish.date), source: finish.source },
        shipping: finish === null || arrival === null ? { days: null, source: null } : { days: daysBetween(finish.date, arrival.date), source: arrival.source },
        total_days: arrival === null ? null : daysBetween(created, arrival.date),
        estimated_arrival_date: arrival?.date ?? null,
    };
}

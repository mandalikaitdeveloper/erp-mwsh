import { Prisma } from "@prisma/client";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import prisma from "../../../../../config/prisma.js";
import { jakartaDay, MS_PER_DAY } from "../../../../../lib/business-day.js";
import { notifyAccountsBatch } from "../../../../../lib/notification.js";
import { logger } from "../../../../../lib/logger.js";
import { derivePurchaseOrderCategory, MUTABLE_ORDERED_PO_STATUSES } from "../../internal/purchase-order.shared.js";

// Daily reminder job (BR12-BR15, BR21). Flow: docs/modules/purchase/payment/flow.md → Daily reminder job. The job writes one
// reminder event per term, due date, and stage (unique key, ON CONFLICT DO NOTHING), then one bell row per recipient.

export const REMINDER_PAGE_SIZE = 500;
/** A term enters the job 7 days before its due date (stage H-7). */
const LOOKAHEAD_DAYS = 7;
const PAGE_TX_OPTIONS = { maxWait: 10_000, timeout: 60_000 } as const;

export type PaymentReminderRunResult = { candidates: number; events: number; notifications: number };
export type PaymentReminderRunOptions = { pageSize?: number };

/**
 * The latest reached stage for `daysFromDue = today - due_date` (BR12, BR14): H-7, H-3, H-1, H, then H+1 and every 7 days.
 * Null when the term is more than 7 days away.
 */
export const reminderOffsetOf = (daysFromDue: number): number | null => {
    if (daysFromDue < -LOOKAHEAD_DAYS) return null;
    if (daysFromDue < -3) return -7;
    if (daysFromDue < -1) return -3;
    if (daysFromDue <= 0) return daysFromDue;
    // 1 + 7 * floor((d - 1) / 7), in integer arithmetic (R013: no Math rounding in application code).
    return daysFromDue - ((daysFromDue - 1) % 7);
};

type CandidateRow = {
    id: string;
    po_id: string;
    term_slug: string;
    term_number: number;
    due_date: Date;
    remaining_amount: Prisma.Decimal;
    currency: "IDR" | "USD" | "CNY" | "EUR";
    is_fragrance: boolean;
    source: "LOCAL" | "IMPORT";
    missing_invoice: boolean;
};

type NewEventRow = { id: string; po_id: string; category: string };

const REQUIRED_KEYS_BY_CATEGORY: Readonly<Record<string, readonly string[]>> = {
    FRAGRANCE: [PERMISSIONS.purchase.paymentRead, PERMISSIONS.purchase.fragranceRead],
    IMPORT: [PERMISSIONS.purchase.paymentRead, PERMISSIONS.purchase.importRead],
    LOCAL: [PERMISSIONS.purchase.paymentRead, PERMISSIONS.purchase.localRead],
};

/**
 * One page of unpaid terms that reached a stage window: listed PO (A3), remaining > 0, due within 7 days or overdue by any age.
 * Keyset order `(po_id, term id)`; `term_number` counts all terms of the PO by `sort_order`; `missing_invoice` is BR9 at run time.
 */
const readCandidatePage = (today: Date, after: { po_id: string; id: string }, limit: number): Promise<CandidateRow[]> =>
    prisma.$queryRaw<CandidateRow[]>(Prisma.sql`
        WITH numbered AS (
            SELECT t."id", t."po_id", t."slug", t."due_date", t."amount", t."paid_amount",
                   ROW_NUMBER() OVER (PARTITION BY t."po_id" ORDER BY t."sort_order")::int AS "term_number"
            FROM "purchase_order_payment_terms" t
            JOIN "purchase_orders" po ON po."id" = t."po_id"
            WHERE po."status"::text IN (${Prisma.join(MUTABLE_ORDERED_PO_STATUSES)})
              -- A PO with an old rm_id line is not listed (po BR3, payment BR1).
              AND NOT EXISTS (SELECT 1 FROM "purchase_order_items" i WHERE i."po_id" = po."id" AND i."item_id" IS NULL)
              -- The keyset prunes the POs of earlier pages; the numbering still counts every term of a kept PO.
              AND t."po_id" >= ${after.po_id}
              AND t."po_id" IN (
                  SELECT t2."po_id" FROM "purchase_order_payment_terms" t2
                  WHERE t2."amount" > t2."paid_amount" AND t2."due_date" <= ${today}::date + ${LOOKAHEAD_DAYS}::int
              )
        )
        SELECT n."id", n."po_id", n."slug" AS "term_slug", n."term_number", n."due_date",
               (n."amount" - n."paid_amount") AS "remaining_amount",
               po."currency"::text AS "currency", s."is_fragrance", s."source"::text AS "source",
               NOT EXISTS (
                   SELECT 1 FROM "purchase_order_payment_term_documents" d
                   WHERE d."po_id" = n."po_id" AND d."term_slug" = n."slug"
                     AND d."document_type" = 'SUPPLIER_INVOICE' AND d."deleted_at" IS NULL
               ) AS "missing_invoice"
        FROM numbered n
        JOIN "purchase_orders" po ON po."id" = n."po_id"
        JOIN "suppliers" s ON s."id" = po."supplier_id"
        WHERE n."amount" > n."paid_amount"
          AND n."due_date" <= ${today}::date + ${LOOKAHEAD_DAYS}::int
          AND (n."po_id", n."id") > (${after.po_id}, ${after.id})
        ORDER BY n."po_id", n."id"
        LIMIT ${limit}
    `);

const dayText = (day: Date): string => day.toISOString().slice(0, 10);

/** Writes the new events of one page and their bell rows in one transaction (D03). Returns the counts. */
async function writePage(events: ReadonlyArray<{ row: CandidateRow; offset: number; category: string }>): Promise<{ events: number; notifications: number }> {
    return prisma.$transaction(async (tx) => {
        const created = await tx.$queryRaw<NewEventRow[]>(Prisma.sql`
            INSERT INTO "purchase_order_payment_reminders"
                ("id", "po_id", "term_slug", "term_number", "due_date", "offset_days", "remaining_amount", "currency", "missing_invoice", "category")
            SELECT u."id", u."po_id", u."term_slug", u."term_number", u."due_date"::date, u."offset_days", u."remaining_amount"::numeric,
                   u."currency"::"SupplierCurrency", u."missing_invoice", u."category"
            FROM unnest(
                ${events.map(() => crypto.randomUUID())}::text[],
                ${events.map((e) => e.row.po_id)}::text[],
                ${events.map((e) => e.row.term_slug)}::text[],
                ${events.map((e) => e.row.term_number)}::int[],
                ${events.map((e) => dayText(e.row.due_date))}::text[],
                ${events.map((e) => e.offset)}::int[],
                ${events.map((e) => e.row.remaining_amount.toFixed(2))}::text[],
                ${events.map((e) => e.row.currency)}::text[],
                ${events.map((e) => e.row.missing_invoice)}::boolean[],
                ${events.map((e) => e.category)}::text[]
            ) AS u("id", "po_id", "term_slug", "term_number", "due_date", "offset_days", "remaining_amount", "currency", "missing_invoice", "category")
            ON CONFLICT ("po_id", "term_slug", "due_date", "offset_days") DO NOTHING
            RETURNING "id", "po_id", "category"
        `);
        if (created.length === 0) return { events: 0, notifications: 0 };
        const notifications = await notifyAccountsBatch(tx, {
            type: "PO_PAYMENT_TERM_REMINDER",
            events: created.map((event) => ({ po_id: event.po_id, category: event.category, source: { reminder_id: event.id } })),
            required_keys_by_category: REQUIRED_KEYS_BY_CATEGORY,
            excluded_account_ids: [],
        });
        return { events: created.length, notifications };
    }, PAGE_TX_OPTIONS);
}

/**
 * Runs the daily job for the Jakarta day of `now`. Idempotent: the unique key of the reminder and the unique key of the bell
 * row keep one row each for a repeat or a parallel run (BR13). A missed day sends only the latest reached stage (BR14).
 */
export async function runPaymentReminders(now: Date = new Date(), options: PaymentReminderRunOptions = {}): Promise<PaymentReminderRunResult> {
    const today = jakartaDay(now);
    const pageSize = options.pageSize ?? REMINDER_PAGE_SIZE;
    const result: PaymentReminderRunResult = { candidates: 0, events: 0, notifications: 0 };
    let after = { po_id: "", id: "" };
    // Pages run one after the other; each page is one transaction (D09: the awaits are per page, not per row).
    for (;;) {
        const page = await readCandidatePage(today, after, pageSize);
        if (page.length === 0) break;
        const events = page.flatMap((row) => {
            // Both days are UTC midnights, so the difference is a whole number of days.
            const offset = reminderOffsetOf((today.getTime() - row.due_date.getTime()) / MS_PER_DAY);
            const category = derivePurchaseOrderCategory({ is_fragrance: row.is_fragrance, source: row.source });
            return offset === null ? [] : [{ row, offset, category }];
        });
        result.candidates += page.length;
        if (events.length > 0) {
            const written = await writePage(events);
            result.events += written.events;
            result.notifications += written.notifications;
        }
        const last = page[page.length - 1]!;
        after = { po_id: last.po_id, id: last.id };
        if (page.length < pageSize) break;
    }
    logger.info("Payment reminder run", { day: dayText(today), ...result });
    return result;
}

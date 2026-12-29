import { randomUUID } from "node:crypto";
import type { NotificationType, Prisma } from "@prisma/client";

// Bell inbox fan-out (BR31). The caller owns the transaction and the business rule: it names the recipients by the permission
// keys they must all hold. This helper knows no purchase or QC rule (A08).

/** The event row of a notification. A type has exactly one source (CHECK notifications_source_check). */
export type NotificationSource = { payment_id: string } | { count_id: string } | { receipt_id: string } | { reminder_id: string } | { unit_event_id: string };

export type NotifyAccountsInput = {
    type: NotificationType;
    /** Null only for a `unit_event_id` source (BR11, BR18): the row keeps the unit event copy of the PO, not the PO row. */
    po_id: string | null;
    source: NotificationSource;
    /** PO category snapshot at fan-out time (FRAGRANCE, IMPORT, or LOCAL). */
    category: string;
    /** An account is a recipient only when its role holds every key. A system position gets no shortcut. */
    required_keys: readonly string[];
    /**
     * Accounts that receive besides the key holders, for example the PO creator (BR18). They pass the same filter: active, no
     * deleted user, not excluded. An account that is also a key holder receives once.
     */
    extra_account_ids?: readonly string[];
    /** Account ids that never receive: the actor and, in act-as, the target (A16). */
    excluded_account_ids: readonly string[];
};

const INSERT_CHUNK_SIZE = 500;

/** Active accounts whose role holds every key, or that the caller names in `extraAccountIds`. A system position gets no shortcut. */
const findRecipients = (
    tx: Prisma.TransactionClient,
    requiredKeys: readonly string[],
    excludedAccountIds: readonly string[],
    extraAccountIds: readonly string[] = [],
): Promise<Array<{ id: string }>> =>
    tx.account.findMany({
        where: {
            status: "ACTIVE",
            id: { notIn: [...excludedAccountIds] },
            AND: [
                // A suspended or soft-deleted user never receives; an account without a user row still can.
                { OR: [{ user: null }, { user: { deleted_at: null } }] },
                { OR: [{ role: { permissions: { hasEvery: [...requiredKeys] } } }, ...(extraAccountIds.length > 0 ? [{ id: { in: [...extraAccountIds] } }] : [])] },
            ],
        },
        select: { id: true },
    });

/**
 * One recipient query and one `createMany` per 500 recipients (D09, D03). `skipDuplicates` backs the unique key
 * `(account_id, payment_id, type)`, `(account_id, count_id)`, `(account_id, receipt_id)`, or `(account_id, unit_event_id)`,
 * so a repeated fan-out writes nothing new. Returns the number of rows written.
 */
export const notifyAccounts = async (tx: Prisma.TransactionClient, input: NotifyAccountsInput): Promise<number> => {
    const recipients = await findRecipients(tx, input.required_keys, input.excluded_account_ids, input.extra_account_ids);
    if (recipients.length === 0) return 0;
    const rows = recipients.map((account) => ({
        slug: `ntf-${randomUUID()}`,
        account_id: account.id,
        type: input.type,
        po_id: input.po_id,
        ...input.source,
        category: input.category,
    }));
    return insertInChunks(tx, rows);
};

type NotificationRow = Prisma.NotificationCreateManyInput;

/** D03 bulk rule: chunks of 500 rows, all inside the caller's transaction (BE-SEC-02). `skipDuplicates` backs the unique keys. */
const insertInChunks = async (tx: Prisma.TransactionClient, rows: readonly NotificationRow[]): Promise<number> => {
    let written = 0;
    for (let start = 0; start < rows.length; start += INSERT_CHUNK_SIZE) {
        const created = await tx.notification.createMany({ data: rows.slice(start, start + INSERT_CHUNK_SIZE), skipDuplicates: true });
        written += created.count;
    }
    return written;
};

/** One event of a batch fan-out: the PO, its category snapshot, and the event row that the notification points to. */
export type NotifyBatchEvent = { po_id: string; category: string; source: NotificationSource };

export type NotifyAccountsBatchInput = {
    type: NotificationType;
    events: readonly NotifyBatchEvent[];
    /** The keys a recipient must all hold, per category. Every category of `events` needs a non-empty list. */
    required_keys_by_category: Readonly<Record<string, readonly string[]>>;
    /** Account ids that never receive. */
    excluded_account_ids: readonly string[];
};

/**
 * Fan-out of many events in one query set (D09): one recipient query per category in `events` (at most 3 for a PO page),
 * then one `createMany` per 500 rows. The unique key of the source (for example `(account_id, reminder_id)`) with
 * `skipDuplicates` keeps one row per account and event, so a repeated or parallel run writes nothing new.
 * A category without keys throws: an empty key list would make every account a recipient. Returns the rows written.
 */
export const notifyAccountsBatch = async (tx: Prisma.TransactionClient, input: NotifyAccountsBatchInput): Promise<number> => {
    if (input.events.length === 0) return 0;
    const categories = [...new Set(input.events.map((event) => event.category))];
    const keysOf = (category: string): readonly string[] => {
        const keys = input.required_keys_by_category[category];
        if (keys === undefined || keys.length === 0) throw new Error(`notifyAccountsBatch: no required keys for category ${category}`);
        return keys;
    };
    for (const category of categories) keysOf(category);
    const recipientLists = await Promise.all(categories.map((category) => findRecipients(tx, keysOf(category), input.excluded_account_ids)));
    const recipientsByCategory = new Map(categories.map((category, index) => [category, recipientLists[index]!]));
    const rows: NotificationRow[] = input.events.flatMap((event) =>
        (recipientsByCategory.get(event.category) ?? []).map((account) => ({
            slug: `ntf-${randomUUID()}`,
            account_id: account.id,
            type: input.type,
            po_id: event.po_id,
            ...event.source,
            category: event.category,
        })),
    );
    if (rows.length === 0) return 0;
    return insertInChunks(tx, rows);
};

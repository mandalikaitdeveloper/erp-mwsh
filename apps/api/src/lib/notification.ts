import { randomUUID } from "node:crypto";
import type { NotificationType, Prisma } from "@prisma/client";

// Bell inbox fan-out (BR31). The caller owns the transaction and the business rule: it names the recipients by the permission
// keys they must all hold. This helper knows no purchase or QC rule (A08).

/** The event row of a notification. A type has exactly one source (CHECK notifications_source_check). */
export type NotificationSource = { payment_id: string } | { count_id: string } | { receipt_id: string };

export type NotifyAccountsInput = {
    type: NotificationType;
    po_id: string;
    source: NotificationSource;
    /** PO category snapshot at fan-out time (FRAGRANCE, IMPORT, or LOCAL). */
    category: string;
    /** An account is a recipient only when its role holds every key. A system position gets no shortcut. */
    required_keys: readonly string[];
    /** Account ids that never receive: the actor and, in act-as, the target (A16). */
    excluded_account_ids: readonly string[];
};

const INSERT_CHUNK_SIZE = 500;

/**
 * One recipient query and one `createMany` per 500 recipients (D09, D03). `skipDuplicates` backs the unique key
 * `(account_id, payment_id, type)`, `(account_id, count_id)`, or `(account_id, receipt_id)`, so a repeated fan-out writes
 * nothing new. Returns the number of rows written.
 */
export const notifyAccounts = async (tx: Prisma.TransactionClient, input: NotifyAccountsInput): Promise<number> => {
    const recipients = await tx.account.findMany({
        where: {
            status: "ACTIVE",
            id: { notIn: [...input.excluded_account_ids] },
            // A suspended or soft-deleted user never receives; an account without a user row still can.
            OR: [{ user: null }, { user: { deleted_at: null } }],
            role: { permissions: { hasEvery: [...input.required_keys] } },
        },
        select: { id: true },
    });
    if (recipients.length === 0) return 0;
    const rows = recipients.map((account) => ({
        slug: `ntf-${randomUUID()}`,
        account_id: account.id,
        type: input.type,
        po_id: input.po_id,
        ...input.source,
        category: input.category,
    }));
    // D03 bulk rule: chunks of 500 rows, all inside the caller's transaction (BE-SEC-02).
    let written = 0;
    for (let start = 0; start < rows.length; start += INSERT_CHUNK_SIZE) {
        const created = await tx.notification.createMany({ data: rows.slice(start, start + INSERT_CHUNK_SIZE), skipDuplicates: true });
        written += created.count;
    }
    return written;
};

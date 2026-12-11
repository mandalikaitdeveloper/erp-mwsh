import { randomUUID } from "node:crypto";
import type { NotificationType, Prisma } from "@prisma/client";

// Bell inbox fan-out (BR31). The caller owns the transaction and the business rule: it names the recipients by the permission
// keys they must all hold. This helper knows no purchase rule (A08).

export type NotifyAccountsInput = {
    type: NotificationType;
    po_id: string;
    payment_id: string;
    /** PO category snapshot at fan-out time (FRAGRANCE, IMPORT, or LOCAL). */
    category: string;
    /** An account is a recipient only when its role holds every key. A system position gets no shortcut. */
    required_keys: readonly string[];
    /** Account ids that never receive: the actor and, in act-as, the target (A16). */
    excluded_account_ids: readonly string[];
};

/**
 * One recipient query and one `createMany` (D09). `skipDuplicates` backs the unique key
 * `(account_id, payment_id, type)`, so a repeated fan-out writes nothing new. Returns the number of rows written.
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
    const created = await tx.notification.createMany({
        data: recipients.map((account) => ({
            slug: `ntf-${randomUUID()}`,
            account_id: account.id,
            type: input.type,
            po_id: input.po_id,
            payment_id: input.payment_id,
            category: input.category,
        })),
        skipDuplicates: true,
    });
    return created.count;
};

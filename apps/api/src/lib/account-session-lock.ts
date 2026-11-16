import type { Prisma } from "@prisma/client";

// One transaction-scoped advisory lock per account for everything that creates or revokes the refresh tokens of the
// account or creates an SsoSession of it (D14). Code review be r1 b6-F1, b5-F1, b7-F1.
// Lock order: take this lock FIRST in a transaction, before RBAC_GRANT (lib/rbac/locks.ts) and before any row write.
// A writer that took RBAC_GRANT or an accounts row first and this lock second deadlocked with refresh (40P01).
const ACCOUNT_SESSION_LOCK_NAMESPACE = 7_302_001;

/** Take the lock as an early statement of a `$transaction`. Postgres releases it at commit or rollback. */
export async function lockAccountSessions(tx: Prisma.TransactionClient, accountId: string): Promise<void> {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(${ACCOUNT_SESSION_LOCK_NAMESPACE}::int, hashtext(${accountId}))`;
}

import type { Prisma } from "@prisma/client";

// Global transaction-scoped advisory lock keys for RBAC changes (#109, spec §8).
export const DIVISION_TREE = 7_301_001;
export const POSITION_ORDER = 7_301_002;
export const RBAC_GRANT = 7_301_003;

export type RbacLockKey = typeof DIVISION_TREE | typeof POSITION_ORDER | typeof RBAC_GRANT;

/** Take the lock as the first statement of a `$transaction`. Postgres releases it at commit or rollback. */
export async function takeLock(tx: Prisma.TransactionClient, key: RbacLockKey): Promise<void> {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(${key}::bigint)`;
}

/** Shared form of the same key: shared holders run together; the exclusive `takeLock` waits for them, and they wait for it. */
export async function takeSharedLock(tx: Prisma.TransactionClient, key: RbacLockKey): Promise<void> {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock_shared(${key}::bigint)`;
}

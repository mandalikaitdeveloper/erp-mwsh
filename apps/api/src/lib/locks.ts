import type { Prisma } from "@prisma/client";

// Global transaction-scoped advisory lock keys outside RBAC (pattern of `rbac/locks.ts`).
// SUPPLIER_CATEGORY serializes supplier category and preferred-link writers (exclusive) with bulk
// WO approval (shared) (wo-single-approval BR18). Take it as the first statement of the transaction.
export const SUPPLIER_CATEGORY = 7_302_001;
// PRODUCTION_RECIPE_GRAPH serializes every writer that can add an edge to the recipe graph (BR34).
// Take it as the first statement of the transaction, before any item row lock (flow.md → Lock order).
export const PRODUCTION_RECIPE_GRAPH = 7_303_001;

export type DomainLockKey = typeof SUPPLIER_CATEGORY | typeof PRODUCTION_RECIPE_GRAPH;

/** Exclusive form. Postgres releases it at commit or rollback. */
export async function takeDomainLock(tx: Prisma.TransactionClient, key: DomainLockKey): Promise<void> {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(${key}::bigint)`;
}

/** Shared form: shared holders run together; the exclusive form waits for them, and they wait for it. */
export async function takeSharedDomainLock(tx: Prisma.TransactionClient, key: DomainLockKey): Promise<void> {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock_shared(${key}::bigint)`;
}

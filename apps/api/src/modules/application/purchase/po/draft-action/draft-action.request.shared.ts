import type { Prisma, PrismaClient } from "@prisma/client";
import { assertSameRequest, hashRequest } from "../../../../../lib/idempotency.js";
import { isPrismaUniqueErrorOn } from "../../../../../lib/prisma-errors.js";

// The key of the three PU2 draft actions: supplier change, merge, and split (plan N5, BR18, S11;
// docs/modules/purchase/draft-flexibility/flow.md → Idempotency in the action transaction).
// The key row is the first write of the action transaction, with `response` null. The action sets `response` in the same
// transaction. A rollback leaves no row. No foreign key: a merge removes drafts that the stored result names.

export const PO_ACTION_IDEMPOTENCY_CONFLICT = "IDEMPOTENCY_CONFLICT";

export type PoActionName = "supplier-change" | "merge" | "split" | "wo-return";

/** The stored identity of one request: scope `po-<action>:<actor id>`, the lowercase key, and the request hash. */
export type PoActionRequestKey = { scope: string; key: string; requestHash: string };

const compare = (left: string, right: string): number => (left < right ? -1 : left > right ? 1 : 0);

const slugOf = (item: unknown): string =>
    typeof item === "object" && item !== null && "slug" in item && typeof item.slug === "string" ? item.slug : "";

const canonicalValue = (value: unknown, key?: string): unknown => {
    if (Array.isArray(value)) {
        const items = value.map((item) => canonicalValue(item));
        // `line_slugs` and `drafts` are sets: the order of the request must not change the hash. `parts` keep the request order.
        if (key === "line_slugs") return items.sort((left, right) => compare(String(left), String(right)));
        if (key === "drafts") return items.sort((left, right) => compare(slugOf(left), slugOf(right)));
        return items;
    }
    if (typeof value === "object" && value !== null) {
        const out: Record<string, unknown> = {};
        for (const name of Object.keys(value).sort()) {
            const nested = (value as Record<string, unknown>)[name];
            // An absent optional field and `null` hash the same (L464).
            if (nested === undefined || nested === null) continue;
            out[name] = canonicalValue(nested, name);
        }
        return out;
    }
    return value;
};

/** The canonical body of api.md → Idempotency and resend: keys sorted, sets sorted by slug, `null` and absent equal, no key. */
export const canonicalPoActionRequest = (request: unknown): unknown => {
    if (typeof request === "object" && request !== null && !Array.isArray(request)) {
        const { idempotency_key: _key, ...rest } = request as Record<string, unknown>;
        return canonicalValue(rest);
    }
    return canonicalValue(request);
};

/** Builds the key of a request. The key is lowercased once, so the lookup, the stored row, and the hash use one form (L469). */
export const poActionRequestKey = (input: {
    action: PoActionName;
    actorId: string;
    idempotencyKey: string;
    request: unknown;
}): PoActionRequestKey => ({
    scope: `po-${input.action}:${input.actorId}`,
    key: input.idempotencyKey.toLowerCase(),
    requestHash: hashRequest(canonicalPoActionRequest(input.request)),
});

const keyWhere = (request: PoActionRequestKey) => ({
    idempotency_scope_idempotency_key: { idempotency_scope: request.scope, idempotency_key: request.key },
});

/**
 * The steps of the key row. They are methods of one object, so a test can spy on each call of the check order.
 */
export const poActionRequests = {
    /** Null without a row; the stored response for the same hash; 409 IDEMPOTENCY_CONFLICT for another hash. */
    async find<T>(db: Prisma.TransactionClient, request: PoActionRequestKey, parse: (stored: unknown) => T): Promise<{ result: T } | null> {
        const row = await db.purchaseOrderActionRequest.findUnique({ where: keyWhere(request), select: { request_hash: true, response: true } });
        if (!row) return null;
        assertSameRequest(row.request_hash, request.requestHash, PO_ACTION_IDEMPOTENCY_CONFLICT);
        // A committed row always holds a response (data.md → Row lifecycle). A null here is a defect, not a user error.
        if (row.response === null) throw new Error("Purchase order action request has no stored response");
        return { result: parse(row.response) };
    },
    /** The first write of the action transaction. The unique index decides a parallel first request (P2002). */
    async insert(tx: Prisma.TransactionClient, request: PoActionRequestKey): Promise<void> {
        await tx.purchaseOrderActionRequest.create({
            data: { idempotency_scope: request.scope, idempotency_key: request.key, request_hash: request.requestHash },
        });
    },
    /** Sets the first result in the same transaction, before the commit. */
    async setResponse(tx: Prisma.TransactionClient, request: PoActionRequestKey, response: Prisma.InputJsonValue): Promise<void> {
        await tx.purchaseOrderActionRequest.update({ where: keyWhere(request), data: { response } });
    },
};

export type PoActionOutcome<T> = { result: T; replayed: boolean };

const ACTION_TRANSACTION = { maxWait: 10_000, timeout: 60_000 } as const;

/**
 * Runs one draft action in the check order of flow.md:
 * 1. The key lookup without a lock and before every state read: a stored row replays its first result
 *    (`replayed: true`) or answers 409 IDEMPOTENCY_CONFLICT.
 * 2. In one transaction: insert the key row first. A parallel first request with the same key waits here on the unique index.
 * 3. `run` (the locks 1–7, the checks, the writes, the history rows). It returns the write response without `replayed`.
 * 4. Set `response` on the key row, then commit.
 * A throw rolls everything back with no key row, so a resend runs the checks again. The loser of the unique index gets P2002
 * after the winner commits, rolls back, and reads the winner row: the same hash replays, another hash answers 409 (L393).
 */
export const runPoAction = async <T extends Prisma.InputJsonValue>(
    db: PrismaClient,
    options: {
        request: PoActionRequestKey;
        /** Reads a stored response back into the response type (a replay returns it). */
        parse: (stored: unknown) => T;
        run: (tx: Prisma.TransactionClient) => Promise<T>;
        /** A check that runs after the stored lookup and before the transaction, for example a scope check (BR18: a replay skips it). */
        before?: () => Promise<void>;
        transaction?: { maxWait?: number; timeout?: number };
    },
): Promise<PoActionOutcome<T>> => {
    const { request, parse, run } = options;
    const stored = await poActionRequests.find(db, request, parse);
    if (stored) return { result: stored.result, replayed: true };
    await options.before?.();
    try {
        return await db.$transaction(async (tx): Promise<PoActionOutcome<T>> => {
            await poActionRequests.insert(tx, request);
            const result = await run(tx);
            await poActionRequests.setResponse(tx, request, result);
            return { result, replayed: false };
        }, { ...ACTION_TRANSACTION, ...options.transaction });
    } catch (error) {
        if (!isPrismaUniqueErrorOn(error, "idempotency_key")) throw error;
        const winner = await poActionRequests.find(db, request, parse);
        if (!winner) throw error;
        return { result: winner.result, replayed: true };
    }
};

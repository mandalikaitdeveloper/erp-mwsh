import type { Prisma, PrismaClient } from "@prisma/client";
import { RECOMMENDATION_APPROVAL_ERROR_CODE } from "@erp/shared/forecast/recommendation/recommendation.schema";
import { assertSameRequest, hashRequest } from "../../../../../lib/idempotency.js";
import { isPrismaUniqueErrorOn } from "../../../../../lib/prisma-errors.js";
import { endStaleEmptyConfirmations } from "./recommendation-stage.shared.js";
import { lockRecommendationActionUnits, type RecommendationActionLock } from "./recommendation-unit-lock.shared.js";

/**
 * The check order of a signed Recommendation action (recommendation-approval flow.md → Replay and idempotency, checks
 * 1–4; BR12, S11). Every signed service (submit, approve, reject, confirm empty, revise) runs through
 * `runRecommendationAction`, so the key check comes before every bound and state check, outside and inside the locks
 * (L232). It takes the database client as an argument: `forecast/internal` never imports the Prisma singleton.
 */
export type RecommendationSignedAction = "submit" | "approve" | "reject" | "confirm-empty" | "revise";

/** The stored identity of one request: scope `recommendation:<action>:<actor id>`, the key, and the request hash. */
export type ActionRequestKey = { scope: string; key: string; requestHash: string };

/**
 * Builds the key of a request. The key is lower-cased once, so the lookup, the stored row, and the hash use one form
 * (L469). `canonicalRequest` is the canonical body of the caller (units sorted, grouping, reason).
 */
export const actionRequestKey = (input: {
    action: RecommendationSignedAction;
    actorId: string;
    idempotencyKey: string;
    canonicalRequest: unknown;
}): ActionRequestKey => ({
    scope: `recommendation:${input.action}:${input.actorId}`,
    key: input.idempotencyKey.toLowerCase(),
    requestHash: hashRequest(input.canonicalRequest),
});

/**
 * The lookup and the store step of `recommendation_action_requests`. They are methods of one object, so a test can spy on
 * each call of the check order (plan T78: M78-1, M78-10).
 */
export const recommendationActionRequests = {
    /** Checks 1 and 2 (and 4): null without a row; the stored result for the same hash; 409 IDEMPOTENCY_CONFLICT for another hash. */
    async find<T>(db: Prisma.TransactionClient, request: ActionRequestKey, parse: (stored: unknown) => T): Promise<{ result: T } | null> {
        const row = await db.recommendationActionRequest.findUnique({
            where: { idempotency_scope_idempotency_key: { idempotency_scope: request.scope, idempotency_key: request.key } },
            select: { request_hash: true, result: true },
        });
        if (!row) return null;
        assertSameRequest(row.request_hash, request.requestHash, RECOMMENDATION_APPROVAL_ERROR_CODE.IDEMPOTENCY_CONFLICT);
        return { result: parse(row.result) };
    },
    /** Stores the first result in the transaction of the action. The unique index decides a parallel first request (P2002). */
    async insert(tx: Prisma.TransactionClient, request: ActionRequestKey, result: Prisma.InputJsonValue): Promise<void> {
        await tx.recommendationActionRequest.create({
            data: { idempotency_scope: request.scope, idempotency_key: request.key, request_hash: request.requestHash, result },
        });
    },
};

export type RecommendationActionOutcome<T> = { result: T; replayed: boolean };

/** What the run of an action receives: the ids of the stale empty confirmations that the recovery ended (AC16l). */
export type RecommendationActionContext = { endedEmptyConfirmationIds: string[] };

const ACTION_TRANSACTION = { maxWait: 10_000, timeout: 60_000 } as const;

/**
 * Runs a signed action in the check order:
 * 1–2. The key lookup without a lock: a stored row replays its first result (`replayed: true`) or answers 409.
 * 3. In one transaction, the first locks (`lockRecommendationActionUnits`).
 * 4. The key lookup again under the locks: a parallel first request of the same key may have committed while this one
 *    waited. A replay here writes nothing. Then `assertBound`, the bound that reads the database (the WO total of a
 *    request of several units, 422 RECOMMENDATION_BATCH_TOO_LARGE). It runs before any write, so a refused request
 *    leaves no EMPTY_ENDED row (B2-R1-F1).
 * Then the shared EMPTY_ENDED recovery of the locked units (S1-F5), then `run` (the stage, id, and content checks
 * and the writes, checks 5–7), then the store of the first result, all in the same transaction. A throw rolls back
 * every write and stores no key row, so a retry with the same key runs again.
 * Two first requests with one key that lock no common unit meet at the unique index: the loser gets P2002, its
 * transaction rolls back, and it reads the winner row: the same hash replays, another hash answers 409 (L393).
 */
export const runRecommendationAction = async <T extends Prisma.InputJsonValue>(
    db: PrismaClient,
    options: {
        request: ActionRequestKey;
        lock: RecommendationActionLock;
        /** Reads a stored result back into the response type (a replay returns it). */
        parse: (stored: unknown) => T;
        /** Check 4 bound: runs under the unit locks, after the second key lookup and before the recovery. Throws to refuse. */
        assertBound?: (tx: Prisma.TransactionClient) => Promise<void>;
        run: (tx: Prisma.TransactionClient, context: RecommendationActionContext) => Promise<T>;
        transaction?: { maxWait?: number; timeout?: number };
    },
): Promise<RecommendationActionOutcome<T>> => {
    const { request, lock, parse, run, assertBound } = options;
    const stored = await recommendationActionRequests.find(db, request, parse);
    if (stored) return { result: stored.result, replayed: true };
    try {
        return await db.$transaction(async (tx): Promise<RecommendationActionOutcome<T>> => {
            await lockRecommendationActionUnits(tx, lock);
            const storedUnderLock = await recommendationActionRequests.find(tx, request, parse);
            if (storedUnderLock) return { result: storedUnderLock.result, replayed: true };
            await assertBound?.(tx);
            const endedEmptyConfirmationIds = await endStaleEmptyConfirmations(tx, lock.units, lock.actorEmail);
            const result = await run(tx, { endedEmptyConfirmationIds });
            await recommendationActionRequests.insert(tx, request, result);
            return { result, replayed: false };
        }, { ...ACTION_TRANSACTION, ...options.transaction });
    } catch (error) {
        if (!isPrismaUniqueErrorOn(error, "idempotency_key")) throw error;
        const winner = await recommendationActionRequests.find(db, request, parse);
        if (!winner) throw error;
        return { result: winner.result, replayed: true };
    }
};

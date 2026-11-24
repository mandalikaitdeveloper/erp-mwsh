import { randomUUID } from "node:crypto";
import { redisClient } from "../../../../../config/redis.js";
import { env } from "../../../../../config/env.js";
import { logger } from "../../../../../lib/logger.js";

/**
 * Short Redis lock around the store and the transaction of one arrival command (RW-SF3). It only saves storage traffic:
 * the PO and shipment locks and the replay check inside the transaction stay the authority (AB1, T08).
 *
 * TTL: above the 60 s request timeout, so a live request never loses its lock. A crashed request frees it by TTL.
 * Wait bound: a loser polls for the replay for at most `ARRIVAL_LOCK_WAIT_MS`, then answers 409. A client that retries
 * with the same key after that gets the replay of the first request. The test preload lowers the bound (BR2).
 * Fail-open: when Redis is down, the command runs without the lock and logs a warning. Fail-closed would stop every
 * arrival while Redis is down, and the transaction already keeps the data correct; the cost is the old duplicate store.
 */
export const ARRIVAL_LOCK_TTL_MS = 90_000;
export const ARRIVAL_LOCK_WAIT_MS = env.TRACKING_ARRIVAL_LOCK_WAIT_MS;
export const ARRIVAL_LOCK_POLL_MS = 100;

/** Redis key of one arrival command: the same identity as the replay lookup (PO, actor, idempotency key). */
export const arrivalLockKey = (poId: string, actorId: string, idempotencyKey: string): string =>
    `purchase:tracking:arrival:${poId}:${actorId}:${idempotencyKey}`;

const RELEASE_SCRIPT = "if redis.call('GET', KEYS[1]) == ARGV[1] then return redis.call('DEL', KEYS[1]) end return 0";

type Attempt = { status: "held"; token: string } | { status: "busy" } | { status: "unavailable" };

const tryAcquire = async (key: string): Promise<Attempt> => {
    const token = randomUUID();
    try {
        return (await redisClient.set(key, token, "PX", ARRIVAL_LOCK_TTL_MS, "NX")) === "OK" ? { status: "held", token } : { status: "busy" };
    } catch (error) {
        logger.warn("arrival lock unavailable, continuing without it", { key, error: error instanceof Error ? error.message : String(error) });
        return { status: "unavailable" };
    }
};

/** Compare-and-delete of the own token; a failed release never changes the answer (the TTL frees the key). */
const release = async (key: string, token: string): Promise<void> => {
    try {
        await redisClient.eval(RELEASE_SCRIPT, 1, key, token);
    } catch (error) {
        logger.warn("arrival lock release failed", { key, error: error instanceof Error ? error.message : String(error) });
    }
};

const pause = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Runs `run` while holding the lock. A request that does not get the lock calls `settled` between polls: a defined
 * value means the first request finished and the loser returns it (the replay). After `waitMs` it throws `timeout()`.
 */
export async function withArrivalLock<T>(
    key: string,
    handlers: { settled: () => Promise<T | undefined>; run: () => Promise<T>; timeout: () => Error },
    waitMs: number = ARRIVAL_LOCK_WAIT_MS,
): Promise<T> {
    const deadline = Date.now() + waitMs;
    let held: { token: string } | null = null;
    while (held === null) {
        const attempt = await tryAcquire(key);
        if (attempt.status === "unavailable") break;
        if (attempt.status === "held") {
            held = attempt;
            break;
        }
        const done = await handlers.settled();
        if (done !== undefined) return done;
        if (Date.now() >= deadline) throw handlers.timeout();
        await pause(ARRIVAL_LOCK_POLL_MS);
    }
    try {
        return await handlers.run();
    } finally {
        if (held) await release(key, held.token);
    }
}

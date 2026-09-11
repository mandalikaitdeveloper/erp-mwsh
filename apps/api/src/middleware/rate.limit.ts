import type { MiddlewareHandler } from "hono";
import { getConnInfo } from "hono/bun";
import { redisClient } from "../config/redis.js";
import { env } from "../config/env.js";
import { logger } from "../lib/logger.js";
import { AppError } from "../lib/errors.js";

interface RateLimiterOptions {
    namespace: string;
    maxRequests: number;
    interval: number; // seconds
    temporaryBlockDuration: number; // seconds
    skipPaths?: string[];
    enableBlocking?: boolean;
    enableLogging?: boolean;
}

export const rateLimitRequestKey = (namespace: string, ip: string): string =>
    `ratelimit:req:${namespace}:${ip}`;

export const rateLimitBlockKey = (namespace: string, ip: string): string =>
    `ratelimit:block:${namespace}:${ip}`;

// Lua script: atomic sliding-window check + increment.
// Returns 1 = allowed, 0 = exceeded.
const SLIDE_SCRIPT = `
local key = KEYS[1]
local now = tonumber(ARGV[1])
local window = tonumber(ARGV[2])
local max = tonumber(ARGV[3])
local member = ARGV[4]
local block_ttl = tonumber(ARGV[5])

redis.call('ZREMRANGEBYSCORE', key, 0, now - window)
local count = redis.call('ZCARD', key)

if count >= max then
  return 0
end

redis.call('ZADD', key, now, member)
redis.call('PEXPIRE', key, window)
return 1
`;

export function rateLimiter(opts: RateLimiterOptions): MiddlewareHandler {
    const {
        namespace,
        maxRequests,
        interval,
        temporaryBlockDuration,
        skipPaths = [],
        enableBlocking = true,
        enableLogging = false,
    } = opts;

    const windowMs = interval * 1000;

    return async (c, next) => {
        // Skip rate limiting in test environment to avoid test pollution
        if (env.NODE_ENV === "test") return next();

        // Use getConnInfo for trusted IP — x-forwarded-for can be spoofed
        let ip = "127.0.0.1";
        try {
            const connInfo = getConnInfo(c);
            if (connInfo?.remote?.address) ip = connInfo.remote.address;
        } catch {}

        // Block check runs before skipPaths so banned IPs can't bypass via /health
        if (enableBlocking) {
            const blocked = await redisClient.get(rateLimitBlockKey(namespace, ip));
            if (blocked) {
                throw new AppError(
                    "Too many requests — temporarily blocked",
                    429,
                    "RATE_LIMIT_BLOCKED",
                );
            }
        }

        if (skipPaths.includes(c.req.path)) return next();

        const now = Date.now();
        const member = `${now}-${crypto.randomUUID()}`;
        const allowed = await redisClient.eval(
            SLIDE_SCRIPT,
            1,
            rateLimitRequestKey(namespace, ip),
            now,
            windowMs,
            maxRequests,
            member,
            temporaryBlockDuration,
        );

        if (allowed === 0) {
            if (enableBlocking) {
                await redisClient.set(rateLimitBlockKey(namespace, ip), "1", "EX", temporaryBlockDuration);
            }
            if (enableLogging) {
                logger.warn("Rate limit exceeded", { ip, maxRequests });
            }
            throw new AppError("Too many requests", 429, "RATE_LIMIT_EXCEEDED");
        }
        await next();
    };
}

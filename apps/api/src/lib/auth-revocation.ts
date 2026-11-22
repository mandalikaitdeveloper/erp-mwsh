import { redisClient } from "../config/redis.js";
import { env } from "../config/env.js";
import { ServiceUnavailableError } from "./errors.js";
import { logger } from "./logger.js";
import { ACT_AS_SESSION_MAX_MS } from "./rbac/act-as-session.js";

// A revoked refresh-token family or account ends the access tokens already issued for it.
// Access tokens are stateless, so the revocation sites write an entry here and `authenticate` reads it.
// The entry only needs to outlive the longest access token. An act-as token ends with its session, which can
// outlast a normal access token, so the longest token is the larger of the two. Each key expires after that plus a margin.
const MARGIN_SEC = 60;
export const REVOCATION_TTL_SEC = Math.max(env.ACCESS_TOKEN_TTL_SEC, Math.ceil(ACT_AS_SESSION_MAX_MS / 1000)) + MARGIN_SEC;
const familyKey = (fid: string) => `auth:revoked:family:${fid}`;
const accountKey = (accountId: string) => `auth:revoked:account:${accountId}`;

// The refresh-token rows are already revoked when this runs, so a failed write fails the request and a retry is safe.
// The value only grows: two revocations of one account can write after their commits in any order,
// and the older one must not lower the newer time.
const SET_MAX = `
local current = tonumber(redis.call('GET', KEYS[1]))
if current == nil or current < tonumber(ARGV[1]) then
    redis.call('SET', KEYS[1], ARGV[1], 'EX', ARGV[2])
else
    redis.call('EXPIRE', KEYS[1], ARGV[2])
end
return 1`;

async function writeEntry(key: string, value: number, scope: Record<string, string>): Promise<void> {
    try {
        await redisClient.eval(SET_MAX, 1, key, String(value), String(REVOCATION_TTL_SEC));
    } catch (error) {
        logger.error("Access token revocation write failed", { error, ...scope });
        throw new ServiceUnavailableError("Sesi tidak dapat diakhiri sepenuhnya, ulangi permintaan", "SESSION_REVOKE_FAILED");
    }
}

/** Every access token of this family ends at once. */
export async function revokeFamilyAccess(fid: string): Promise<void> {
    await writeEntry(familyKey(fid), Date.now(), { fid });
}

/**
 * Every access token of this account issued at or before `revokedAtMs` ends. Take `revokedAtMs` inside the
 * revoking transaction, after the account lock: a login that commits later issues a token with a later `iat` (L168).
 */
export async function revokeAccountAccess(accountId: string, revokedAtMs: number): Promise<void> {
    await writeEntry(accountKey(accountId), revokedAtMs, { accountId });
}

/**
 * One Redis round trip. `issuedAt` is the `iat` claim; a token without it counts as issued at 0,
 * so an account entry ends it. Throws on a Redis error: the caller fails closed.
 */
export async function isAccessRevoked(token: { accountId: string; fid?: string; issuedAt?: string }): Promise<boolean> {
    const keys = token.fid ? [familyKey(token.fid), accountKey(token.accountId)] : [accountKey(token.accountId)];
    const values = await redisClient.mget(keys);
    const accountValue = values[values.length - 1];
    if (token.fid && values[0] !== null) return true;
    if (accountValue === null || accountValue === undefined) return false;
    const issued = token.issuedAt ? Date.parse(token.issuedAt) : 0;
    return !(issued > Number(accountValue));
}

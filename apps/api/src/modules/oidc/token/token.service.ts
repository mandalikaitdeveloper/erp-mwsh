import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import prisma from "../../../config/prisma.js";
import { env } from "../../../config/env.js";
import { redisClient } from "../../../config/redis.js";
import { hashIntegrationSecret, parseSsoSecret } from "../../../lib/integration-key.js";
import { logger } from "../../../lib/logger.js";
import { lockAccountSessions } from "../../../lib/account-session-lock.js";
import { RBAC_GRANT, takeSharedLock } from "../../../lib/rbac/locks.js";
import { mayOpenApp } from "../../../lib/sso-access.js";
import { countWithinWindow } from "../../../lib/rate-counter.js";
import { authCodeKey, AuthCodePayloadSchema } from "../../../lib/oidc-code.js";
import { enqueueBackchannelLogout } from "../../../queues/sso-session.queue.js";
import { oidcSigning } from "../../../lib/oidc-signing.js";
import type { Prisma } from "@prisma/client";
import { z } from "zod";
import { TokenRequestSchema } from "./token.schema.js";

// OAuth 2.0 error (RFC 6749 §5.2). The token endpoint answers in this format, not in the ERP envelope.
export class OAuthError extends Error {
    constructor(
        public readonly error: "invalid_request" | "invalid_client" | "invalid_grant" | "unsupported_grant_type" | "temporarily_unavailable",
        public readonly description: string,
        public readonly statusCode: 400 | 401 | 429 | 503 = 400,
        public readonly retryAfterSeconds?: number,
    ) {
        super(description);
    }
}

// BR8: a refused exchange still answers a normal OAuth error, but it also names the audit row for the controller
// (R002: only a controller writes an activity row). The refusal keeps the code consumed.
export class OAuthRefusalError extends OAuthError {
    constructor(
        description: string,
        public readonly audit: { email: string; description: string },
    ) {
        super("invalid_grant", description);
    }
}

// Internal types of the token endpoint, kept out of the *.schema.ts contract files (BSEC004).
export type TokenResponse = {
    access_token: string;
    id_token: string;
    token_type: "Bearer";
    expires_in: number;
};

// The response plus the audit text for the controller: only a controller writes the activity row (R002).
export type TokenResult = { response: TokenResponse; audit: { email: string; description: string } };

export const ID_TOKEN_TTL_SEC = 300;
const USED_CODE_TTL_SEC = 600;
// Failed client authentication per IP and window. A valid client is never counted here.
export const FAILED_CLIENT_AUTH_MAX = 20;
const RATE_WINDOW_SEC = 60;

const usedCodeKey = (code: string): string => `${authCodeKey(code)}:used`;

type AuthenticatedClient = { id: string; code: string; secretId: string; accessPermission: string | null };

const rejectClient = async (ip: string): Promise<never> => {
    const { count, ttl } = await countWithinWindow(`oidc:authfail:${ip}`, RATE_WINDOW_SEC);
    if (count > FAILED_CLIENT_AUTH_MAX) {
        throw new OAuthError("temporarily_unavailable", "Too many failed client authentications", 429, ttl > 0 ? ttl : RATE_WINDOW_SEC);
    }
    throw new OAuthError("invalid_client", "Client authentication failed", 401);
};

const decodeBasic = (header: string | undefined): { clientId: string; secret: string } | null => {
    const match = header ? /^basic\s+(\S+)$/i.exec(header.trim()) : null;
    if (!match?.[1]) return null;
    try {
        const decoded = Buffer.from(match[1], "base64").toString("utf8");
        const separator = decoded.indexOf(":");
        if (separator < 1) return null;
        // RFC 6749 §2.3.1: id and secret are form-urlencoded before the base64 step.
        return { clientId: decodeURIComponent(decoded.slice(0, separator)), secret: decodeURIComponent(decoded.slice(separator + 1)) };
    } catch {
        return null;
    }
};

// BR9, BR16: runs before the code is touched. Every failure looks the same to the caller.
async function authenticateClient(authorization: string | undefined, ip: string): Promise<AuthenticatedClient> {
    const basic = decodeBasic(authorization);
    const parsed = basic ? parseSsoSecret(basic.secret) : null;
    if (!basic || !parsed) return rejectClient(ip);

    const secret = await prisma.integrationSsoSecret.findUnique({
        where: { secret_hash: hashIntegrationSecret(parsed.secret) },
        select: {
            id: true, secret_prefix: true, revoked_at: true,
            client: { select: { id: true, code: true, status: true, sso_enabled: true, sso_access_permission: true } },
        },
    });
    if (
        !secret || secret.revoked_at !== null || secret.secret_prefix !== parsed.prefix ||
        secret.client.code !== basic.clientId || secret.client.status !== "ACTIVE" || !secret.client.sso_enabled
    ) {
        logger.warn("OIDC client authentication rejected", { client: basic.clientId.slice(0, 40), ip });
        return rejectClient(ip);
    }
    return { id: secret.client.id, code: secret.client.code, secretId: secret.id, accessPermission: secret.client.sso_access_permission };
}

async function assertClientRateLimit(clientCode: string): Promise<void> {
    const { count, ttl } = await countWithinWindow(`oidc:token-rate:${clientCode}`, RATE_WINDOW_SEC);
    if (count > env.OIDC_TOKEN_RATE_LIMIT_PER_MIN) {
        throw new OAuthError("temporarily_unavailable", "Too many token requests", 429, ttl > 0 ? ttl : RATE_WINDOW_SEC);
    }
}

const pkceMatches = (verifier: string, challenge: string): boolean => {
    const computed = Buffer.from(createHash("sha256").update(verifier).digest("base64url"));
    const expected = Buffer.from(challenge);
    return computed.length === expected.length && timingSafeEqual(computed, expected);
};

// W-F1: one Lua script consumes the code and records its use in the same step. A replay that finds the code gone is
// therefore sure to find the record, even while the first exchange has not yet created its session. The record holds
// the sid and the account, so the replay can wait for the account lock (see endSessionOfUsedCode).
// r3-F1: Redis does not roll back the writes of a script that fails. So the order is read, write the record, then delete
// the code: a failing SET (for example out of memory) leaves the code in place, and the code is removed only after
// the record exists. The script is atomic, so no other call sees the code between the SET and the DEL.
const CONSUME_CODE_SCRIPT = `
local raw = redis.call('GET', KEYS[1])
if not raw then return false end
local ok, payload = pcall(cjson.decode, raw)
local accountId = ''
if ok and type(payload) == 'table' and type(payload['account_id']) == 'string' then accountId = payload['account_id'] end
redis.call('SET', KEYS[2], cjson.encode({ sid = ARGV[1], account_id = accountId }), 'EX', ARGV[2])
redis.call('DEL', KEYS[1])
return raw
`;

// b5-F2: when the script fails, nothing is consumed and no token is issued (fail closed, 503). The app can use the code again.
export async function consumeCode(code: string, sid: string, clientCode: string, ttlSec = USED_CODE_TTL_SEC): Promise<string | null> {
    try {
        const raw = (await redisClient.eval(CONSUME_CODE_SCRIPT, 2, authCodeKey(code), usedCodeKey(code), sid, String(ttlSec))) as string | null;
        return raw ?? null;
    } catch (error) {
        logger.error("OIDC code could not be consumed", { error, client: clientCode });
        throw new OAuthError("temporarily_unavailable", "The server cannot complete the exchange now", 503, 5);
    }
}

const UsedCodeMarkerSchema = z.object({ sid: z.string().min(1), account_id: z.string() });

// A replayed code ends the session that its first use created (RFC 9700 §4.5, AB2). D14 (W-F1): the replay takes the
// account lock first, so it waits until the first exchange has committed its session, and then ends it.
async function endSessionOfUsedCode(code: string): Promise<void> {
    const text = await redisClient.get(usedCodeKey(code));
    if (!text) return;
    let marker: z.infer<typeof UsedCodeMarkerSchema>;
    try {
        marker = UsedCodeMarkerSchema.parse(JSON.parse(text));
    } catch {
        return; // a record in an older format: nothing to find
    }
    if (!marker.account_id) return;
    const ended = await prisma.$transaction(async (tx) => {
        await lockAccountSessions(tx, marker.account_id);
        return tx.ssoSession.updateMany({
            where: { sid: marker.sid, ended_at: null },
            data: { ended_at: new Date(), logout_status: "PENDING" },
        });
    });
    // The satellite that got the first token learns of the end through the same back-channel job (BR13).
    if (ended.count > 0) await enqueueBackchannelLogout(marker.sid);
}

const SESSION_ACCOUNT_SELECT = {
    email: true, status: true,
    user: { select: { first_name: true, last_name: true } },
    role: { select: { permissions: true, division: { select: { slug: true } }, position: { select: { slug: true, is_system: true } } } },
} satisfies Prisma.AccountSelect;
type SessionAccount = Prisma.AccountGetPayload<{ select: typeof SESSION_ACCOUNT_SELECT }>;

// N2: the exchange holds the account lock and RBAC_GRANT shared. A Jabatan save holds both RBAC_GRANT (exclusive) and
// its own commit, so a key change cannot commit between the access check and the session insert.
export type ExchangeSession =
    | { kind: "created"; account: SessionAccount }
    | { kind: "refused"; reason: "session_ended" }
    | { kind: "refused"; reason: "no_access"; email: string };

// D14 (b5-F1, b7-F1, be r1 F1), BR7: the family check, the account read, the access check, and the insert run in one
// transaction under the account lock that every revocation takes, then RBAC_GRANT shared. A session is never created
// after the revocation and its end job. The account read (the claims) comes after the transaction start, and
// `created_at` is the transaction start, so a session that holds a key from before a Jabatan edit has
// created_at <= the end job's revokedAt (BR21).
async function createSessionOfLiveFamily(
    sid: string,
    client: AuthenticatedClient,
    subject: string,
    familyId: string,
): Promise<ExchangeSession> {
    return prisma.$transaction(async (tx) => {
        await lockAccountSessions(tx, subject);
        await takeSharedLock(tx, RBAC_GRANT);
        const family = await tx.refreshToken.findFirst({
            where: { family_id: familyId, account_id: subject, revoked_at: null, expires_at: { gt: new Date() } },
            select: { id: true },
        });
        if (!family) return { kind: "refused", reason: "session_ended" } as const;
        const account = await tx.account.findUnique({ where: { id: subject }, select: SESSION_ACCOUNT_SELECT });
        if (!account || account.status !== "ACTIVE") return { kind: "refused", reason: "session_ended" } as const;
        // BR7: the access rule of this moment, not the one of the authorize step (AB3).
        if (!mayOpenApp(account, client.accessPermission)) return { kind: "refused", reason: "no_access", email: account.email } as const;
        await tx.ssoSession.create({ data: { sid, client_id: client.id, subject, erp_family_id: familyId } });
        return { kind: "created", account } as const;
    });
}

// Best effort: a failed write never blocks a login that already passed every check.
async function stampSecretUse(secretId: string, clientCode: string): Promise<void> {
    try {
        await prisma.integrationSsoSecret.update({ where: { id: secretId }, data: { last_used_at: new Date() } });
    } catch (error) {
        logger.error("OIDC secret use stamp failed", { error, client: clientCode });
    }
}

// BR18, N2: the Jabatan keys that are active catalog keys of the audience. One indexed read per token. A retired key or
// a key outside the catalog is left out. An is_system account follows the same rule: its bypass is not a key list.
const appPermissionsOf = async (jabatanKeys: string[], clientId: string): Promise<string[]> => {
    const keys = [...new Set(jabatanKeys)];
    if (keys.length === 0) return [];
    const active = await prisma.integrationSsoPermission.findMany({ where: { client_id: clientId, retired_at: null, key: { in: keys } }, select: { key: true } });
    const allowed = new Set(active.map((row) => row.key));
    return keys.filter((key) => allowed.has(key));
};

export async function exchangeCode(
    authorization: string | undefined,
    params: Record<string, string>,
    ip: string,
    formError: OAuthError | null = null,
): Promise<TokenResult> {
    const client = await authenticateClient(authorization, ip);
    await assertClientRateLimit(client.code);
    // The form was malformed: the caller is known now, so the error can be shown.
    if (formError) throw formError;

    if (params["grant_type"] !== "authorization_code") throw new OAuthError("unsupported_grant_type", "Only authorization_code is supported");
    const request = TokenRequestSchema.safeParse(params);
    if (!request.success) throw new OAuthError("invalid_request", "Missing or malformed parameter");
    const { code, redirect_uri: redirectUri, code_verifier: verifier } = request.data;

    // BR4: GETDEL is atomic, so parallel exchanges of one code give one winner.
    const sid = randomBytes(32).toString("base64url");
    const raw = await consumeCode(code, sid, client.code);
    if (!raw) {
        await endSessionOfUsedCode(code);
        throw new OAuthError("invalid_grant", "The code is unknown, used, or expired");
    }
    const payload = AuthCodePayloadSchema.safeParse(JSON.parse(raw));
    if (!payload.success) throw new OAuthError("invalid_grant", "The code is unknown, used, or expired");
    const issued = payload.data;

    // A mismatch after GETDEL leaves the code consumed.
    if (issued.client_code !== client.code || issued.redirect_uri !== redirectUri || !pkceMatches(verifier, issued.code_challenge)) {
        throw new OAuthError("invalid_grant", "The code does not match the request");
    }

    const session = await createSessionOfLiveFamily(sid, client, issued.account_id, issued.fid);
    if (session.kind === "refused") {
        // BR8: only the access refusal gets its own row; a dead family or an inactive account stays silent.
        if (session.reason === "no_access") {
            throw new OAuthRefusalError("The account has no access to this application", {
                email: session.email,
                description: `SSO ditolak: ${client.code}, alasan no_access, ip ${ip}`,
            });
        }
        throw new OAuthError("invalid_grant", "The account session is not active");
    }
    const account = session.account;
    await stampSecretUse(client.secretId, client.code);

    const name = [account.user?.first_name, account.user?.last_name].filter(Boolean).join(" ") || account.email;
    // BR15: the claims below are the only profile claims. No phone, address, photo, or ERP permission list;
    // app_permissions holds only the keys of the audience's own app (BR18).
    const idToken = await oidcSigning.sign(
        {
            sub: issued.account_id,
            nonce: issued.nonce,
            sid,
            email: account.email,
            name,
            erp_is_system: account.role.position.is_system,
            erp_division: account.role.division.slug,
            erp_position: account.role.position.slug,
            app_permissions: await appPermissionsOf(account.role.permissions, client.id),
        },
        { issuer: env.OIDC_ISSUER, audience: client.code, expiresIn: ID_TOKEN_TTL_SEC },
    );

    // OAuth libraries require an access_token field. This value is random, never stored, and accepted nowhere:
    // it is no access token for the ERP API (Q4, ADR 0006).
    return {
        response: { access_token: randomBytes(32).toString("base64url"), id_token: idToken, token_type: "Bearer", expires_in: ID_TOKEN_TTL_SEC },
        audit: { email: account.email, description: `SSO sesi dibuat: ${client.code}, ip ${ip}` },
    };
}

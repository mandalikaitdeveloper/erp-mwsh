import { compactVerify, createLocalJWKSet } from "jose";
import prisma from "../../../config/prisma.js";
import { env } from "../../../config/env.js";
import { lockAccountSessions } from "../../../lib/account-session-lock.js";
import { revokeFamilyAccess } from "../../../lib/auth-revocation.js";
import { logger } from "../../../lib/logger.js";
import { oidcSigning } from "../../../lib/oidc-signing.js";
import { countWithinWindow } from "../../../lib/rate-counter.js";
import { enqueueEndSsoSessions } from "../../../queues/sso-session.queue.js";
import { HintClaimsSchema, type LogoutQueryDTO } from "./logout.schema.js";

// RP-Initiated Logout 1.0 (BR20, ADR 0006 Addendum). Internal types, kept out of the *.schema.ts contract files (BSEC004).
export type LogoutResult = { location: string; audit?: { email: string; description: string } };

export class LogoutRateLimitedError extends Error {
    constructor(public readonly retryAfterSeconds: number) {
        super("Too many logout requests");
    }
}

const RATE_WINDOW_SEC = 60;
// BR20: the hint may be old (its exp may be past) but not older than 24 h.
const HINT_MAX_AGE_SEC = 24 * 3600;
const HINT_FUTURE_SKEW_SEC = 60;

type VerifiedHint = { aud: string; sub: string; sid: string };

// The ERP web login page: the fixed target of every redirect that is not the satellite URI.
export const loginUrl = (): string => `${new URL(env.OIDC_AUTHORIZE_URL).origin}/login`;

const toLogin = (reason: string, ip: string): LogoutResult => {
    // The hint is never logged: it is a signed token of the user (S03, S26).
    logger.warn("OIDC logout hint rejected", { reason, ip });
    return { location: loginUrl() };
};

async function assertLogoutRateLimit(ip: string): Promise<void> {
    const { count, ttl } = await countWithinWindow(`oidc:logout-rate:${ip}`, RATE_WINDOW_SEC);
    if (count > env.OIDC_LOGOUT_RATE_LIMIT_PER_MIN) throw new LogoutRateLimitedError(ttl > 0 ? ttl : RATE_WINDOW_SEC);
}

// Signature, algorithm, and kid first; then iss and the 24 h age. jwtVerify cannot skip the exp check, so the claims
// are read after compactVerify, which also takes only ES256 and a key of the local JWKS.
async function verifyHint(token: string): Promise<VerifiedHint | string> {
    const jwks = oidcSigning.publicJwks();
    let verified: Awaited<ReturnType<typeof compactVerify>>;
    try {
        verified = await compactVerify(token, createLocalJWKSet(jwks), { algorithms: ["ES256"] });
    } catch {
        return "signature";
    }
    const kid = verified.protectedHeader.kid;
    if (typeof kid !== "string" || !jwks.keys.some((key) => key.kid === kid)) return "kid";
    let claims: ReturnType<typeof HintClaimsSchema.safeParse>;
    try {
        claims = HintClaimsSchema.safeParse(JSON.parse(new TextDecoder().decode(verified.payload)));
    } catch {
        return "claims";
    }
    if (!claims.success) return "claims";
    const { iss, iat, aud, sub, sid } = claims.data;
    if (iss !== env.OIDC_ISSUER) return "issuer";
    const now = Math.floor(Date.now() / 1000);
    if (iat < now - HINT_MAX_AGE_SEC || iat > now + HINT_FUTURE_SKEW_SEC) return "age";
    return { aud, sub, sid };
}

// The URI is a target only when its origin equals the origin of the client's sso_launch_url (no new column).
// The state joins the query through URLSearchParams, so it is encoded.
function redirectTarget(uri: string | undefined, state: string | undefined, launchUrl: string | null): string | null {
    if (!uri || !launchUrl) return null;
    try {
        const target = new URL(uri);
        if (target.origin !== new URL(launchUrl).origin) return null;
        if (state !== undefined) target.searchParams.set("state", state);
        return target.toString();
    } catch {
        return null;
    }
}

type Ended = { fid: string; revoked: number; email: string | null };

// N1, D14: the new revocation call site. It takes the account lock, revokes the refresh tokens of the session's
// family, and after the commit queues the end job that ends the SsoSession rows and queues the BR13 logout tokens.
// Returns null when the session is already ended (or gone): nothing changes and no job is queued (AC32).
async function endErpSession(sid: string, subject: string): Promise<Ended | null> {
    const ended = await prisma.$transaction(async (tx) => {
        await lockAccountSessions(tx, subject);
        const session = await tx.ssoSession.findUnique({ where: { sid }, select: { subject: true, erp_family_id: true, ended_at: true } });
        if (!session || session.subject !== subject || session.ended_at !== null) return null;
        const revoked = await tx.refreshToken.updateMany({
            where: { family_id: session.erp_family_id, account_id: subject, revoked_at: null },
            data: { revoked_at: new Date() },
        });
        const account = await tx.account.findUnique({ where: { id: subject }, select: { email: true } });
        return { fid: session.erp_family_id, revoked: revoked.count, email: account?.email ?? null };
    });
    if (!ended) return null;
    await revokeFamilyAccess(ended.fid);
    // A repeat is safe: the job id is the family, and the end update is a no-op for ended rows.
    await enqueueEndSsoSessions({ kind: "family", fid: ended.fid });
    return ended;
}

export async function endSessionByHint(query: LogoutQueryDTO | null, ip: string): Promise<LogoutResult> {
    await assertLogoutRateLimit(ip);
    if (!query) return toLogin("query", ip);

    const hint = await verifyHint(query.id_token_hint);
    if (typeof hint === "string") return toLogin(hint, ip);

    const client = await prisma.integrationClient.findUnique({ where: { code: hint.aud }, select: { id: true, code: true, sso_launch_url: true } });
    if (!client) return toLogin("audience", ip);
    const session = await prisma.ssoSession.findFirst({ where: { sid: hint.sid, client_id: client.id, subject: hint.sub }, select: { sid: true } });
    if (!session) return toLogin("session", ip);

    const ended = await endErpSession(hint.sid, hint.sub);
    const location = redirectTarget(query.post_logout_redirect_uri, query.state, client.sso_launch_url) ?? loginUrl();
    // One activity row only for the call that revoked a live family: a repeat or a parallel call writes none.
    if (!ended || ended.revoked === 0 || !ended.email) return { location };
    return { location, audit: { email: ended.email, description: `SSO sesi diakhiri: ${client.code}, sid ${hint.sid}` } };
}

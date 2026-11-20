import type { MiddlewareHandler } from "hono";
import prisma from "../config/prisma.js";
import { decryptAccess, decryptExpiredActAs, type AccessClaims } from "../lib/paseto.js";
import { ServiceUnavailableError, UnauthorizedError } from "../lib/errors.js";
import { isAccessRevoked } from "../lib/auth-revocation.js";
import { logger } from "../lib/logger.js";
import { isEligibleTarget } from "../lib/rbac/act-as-scope.js";
import { endActAsSessionLogged, readActAsSession } from "../lib/rbac/act-as-session.js";
import type { RequestUser } from "../types/index.js";

const actAsEnded = () => new UnauthorizedError("Sesi act-as telah berakhir", "ACT_AS_ENDED");

/**
 * Resolves an act-as token (ADR 0007, BR6, BR10): the Redis session must exist with the same sid,
 * and the grant, Division, rank, and status checks must still hold. The target's permission keys
 * come from the database; the token's own `perms` and `is_system` are never used.
 * Every failure answers 401 ACT_AS_ENDED. A Redis failure fails closed.
 */
async function resolveActAs(claims: AccessClaims & { act: NonNullable<AccessClaims["act"]> }): Promise<RequestUser> {
    const { act } = claims;
    let session;
    try {
        session = await readActAsSession(act.sub);
    } catch (error) {
        logger.error("Act-as session read failed", { error });
        throw actAsEnded();
    }
    if (!session || session.sid !== act.sid || session.target_account_id !== claims.sub) throw actAsEnded();
    // Past `expires_at`: refuse, but keep the key. The web app ends it and writes the end entry (BR11).
    if (Date.parse(session.expires_at) <= Date.now()) throw actAsEnded();

    const eligible = await isEligibleTarget(act.sub, claims.sub);
    const target = eligible
        ? await prisma.account.findUnique({
            where: { id: claims.sub },
            select: { email: true, role: { select: { slug: true, permissions: true } } },
        })
        : null;
    if (!target) {
        try {
            await endActAsSessionLogged({ actorId: act.sub, actorEmail: act.email, targetEmail: claims.email, sid: act.sid, reason: "tidak berhak lagi" });
        } catch (error) {
            logger.error("Act-as end after a failed check did not complete", { error });
        }
        throw actAsEnded();
    }

    return {
        id: claims.sub,
        role: target.role.slug,
        perms: target.role.permissions,
        is_system: false,
        email: target.email,
        act: { id: act.sub, email: act.email, sid: act.sid },
    };
}

/**
 * BR9, BR11: an act-as token past its `exp` still ends its own session, so the cleanup does not
 * depend on the web app. Only the call whose compare-and-delete wins writes the end entry, and the
 * delete matches the `sid` of this token. A token that is not an expired act-as token falls through
 * to the normal 401. A Redis failure also falls through, to the same 401.
 */
async function endExpiredActAs(token: string): Promise<void> {
    let claims;
    try {
        claims = await decryptExpiredActAs(token);
    } catch {
        return;
    }
    try {
        await endActAsSessionLogged({
            actorId: claims.act.sub, actorEmail: claims.act.email, targetEmail: claims.email, sid: claims.act.sid, reason: "waktu habis",
        });
    } catch (error) {
        logger.error("Act-as end after an expired token did not complete", { error });
    }
    throw actAsEnded();
}

/**
 * A revoked family or account ends the access tokens already issued (issue #387). An act-as token is checked
 * against the real actor's account: the actor's revocation ends the act-as session token too.
 * A Redis failure fails closed.
 */
async function assertNotRevoked(claims: AccessClaims): Promise<void> {
    let revoked: boolean;
    try {
        revoked = await isAccessRevoked({ accountId: claims.act ? claims.act.sub : claims.sub, fid: claims.fid, issuedAt: claims.iat });
    } catch (error) {
        logger.error("Access token revocation check failed", { error });
        throw new ServiceUnavailableError("Sesi tidak dapat diperiksa, coba lagi");
    }
    if (revoked) throw new UnauthorizedError("Invalid or expired access token");
}

export const authenticate: MiddlewareHandler<{
    Variables: { user: RequestUser };
}> = async (c, next) => {
    const authHeader = c.req.header("Authorization");
    if (!authHeader || !authHeader.startsWith("Bearer ")) {
        throw new UnauthorizedError("Bearer token required");
    }

    const token = authHeader.slice(7).trim();
    if (!token) throw new UnauthorizedError("Empty bearer token");

    let claims: AccessClaims;
    try {
        claims = await decryptAccess(token);
    } catch {
        await endExpiredActAs(token);
        throw new UnauthorizedError("Invalid or expired access token");
    }

    await assertNotRevoked(claims);

    if (claims.act) {
        c.set("user", { ...(await resolveActAs({ ...claims, act: claims.act })), ...(claims.iat ? { iat: claims.iat } : {}) });
    } else {
        c.set("user", {
            id: claims.sub,
            role: claims.role,
            perms: claims.perms,
            is_system: claims.is_system,
            email: claims.email,
            ...(claims.fid ? { fid: claims.fid } : {}),
            ...(claims.iat ? { iat: claims.iat } : {}),
        });
    }

    await next();
};

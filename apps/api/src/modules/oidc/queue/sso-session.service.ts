import { randomBytes } from "node:crypto";
import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import prisma from "../../../config/prisma.js";
import { env } from "../../../config/env.js";
import { logger } from "../../../lib/logger.js";
import { oidcSigning } from "../../../lib/oidc-signing.js";
import { enqueueBackchannelLogout, type EndSsoSessionsPayload } from "../../../queues/sso-session.queue.js";

export const LOGOUT_TOKEN_TTL_SEC = 120;
export const DELIVERY_TIMEOUT_MS = 5_000;
export const SESSION_RETENTION_DAYS = 30;
const CLEANUP_BATCH = 1000;
const BACKCHANNEL_LOGOUT_EVENT = "http://schemas.openid.net/event/backchannel-logout";

export type DeliveryResult = { status: "sent" | "skipped" | "failed" };
export type HostResolver = (host: string) => Promise<string[]>;
export type DeliveryAttempt = { attemptsMade: number; maxAttempts: number; timeoutMs?: number; resolve?: HostResolver };

const resolveHost: HostResolver = async (host) => (await lookup(host, { all: true })).map((entry) => entry.address);

// IPv6 text to 16 bytes, or null. Handles "::" and a trailing dotted IPv4.
const ipv6Bytes = (address: string): number[] | null => {
    let text = address.split("%")[0] ?? "";
    const tail = /(\d+\.\d+\.\d+\.\d+)$/.exec(text)?.[1];
    if (tail) {
        const octets = tail.split(".").map(Number);
        text = `${text.slice(0, -tail.length)}${((octets[0] ?? 0) << 8 | (octets[1] ?? 0)).toString(16)}:${((octets[2] ?? 0) << 8 | (octets[3] ?? 0)).toString(16)}`;
    }
    const halves = text.split("::");
    if (halves.length > 2) return null;
    const head = halves[0] ? halves[0].split(":") : [];
    const rest = halves[1] ? halves[1].split(":") : [];
    const fill = halves.length === 2 ? 8 - head.length - rest.length : 0;
    if (fill < 0 || (halves.length === 1 && head.length !== 8)) return null;
    const groups = [...head, ...Array<string>(fill).fill("0"), ...rest].map((group) => parseInt(group, 16));
    if (groups.length !== 8 || groups.some((group) => Number.isNaN(group))) return null;
    return groups.flatMap((group) => [group >> 8, group & 0xff]);
};

/**
 * F2, S21: the addresses that a back-channel logout must never reach: loopback (unless allowed), link-local
 * (169.254.0.0/16 with the cloud metadata address, fe80::/10), 0.0.0.0/8, multicast, and fd00:ec2::254.
 * Other private ranges stay allowed: satellite apps are internal.
 */
export function isBlockedAddress(address: string, options: { allowLoopback: boolean }): boolean {
    const family = isIP(address);
    if (family === 4) {
        const [a = 0, b = 0] = address.split(".").map(Number);
        if (a === 0 || (a === 169 && b === 254) || (a >= 224 && a <= 239)) return true;
        return a === 127 && !options.allowLoopback;
    }
    if (family === 6) {
        const bytes = ipv6Bytes(address);
        if (!bytes) return true;
        const mapped = bytes.slice(0, 10).every((byte) => byte === 0) && bytes[10] === 0xff && bytes[11] === 0xff;
        if (mapped) return isBlockedAddress(bytes.slice(12).join("."), options);
        if (bytes.every((byte) => byte === 0)) return true;
        const isLoopback = bytes.slice(0, 15).every((byte) => byte === 0) && bytes[15] === 1;
        if (isLoopback) return !options.allowLoopback;
        if (bytes[0] === 0xff) return true;
        if (bytes[0] === 0xfe && ((bytes[1] ?? 0) & 0xc0) === 0x80) return true;
        const metadata = [0xfd, 0x00, 0x0e, 0xc2, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0x02, 0x54];
        return metadata.every((byte, index) => bytes[index] === byte);
    }
    return true;
}

// Resolves the host of the logout URI and refuses the attempt when any address is blocked. A literal IP is checked as is.
async function assertDeliverableHost(uri: string, resolve: HostResolver): Promise<string | null> {
    const url = new URL(uri);
    const host = url.hostname.replace(/^\[|\]$/g, "");
    const allowLoopback = url.protocol === "http:" && host === "localhost" && !env.isProduction;
    const addresses = isIP(host) ? [host] : await resolve(host);
    if (addresses.length === 0) return "no address";
    const blocked = addresses.find((address) => isBlockedAddress(address, { allowLoopback }));
    return blocked === undefined ? null : `blocked address ${blocked}`;
}

/**
 * live → ending (flow.md): sets ended_at once and queues one delivery per ended session.
 * The select-then-update runs in one transaction; the where guard on ended_at keeps a second end a no-op.
 */
export async function endSessions(target: EndSsoSessionsPayload): Promise<{ ended: number }> {
    const where = target.kind === "family"
        ? { erp_family_id: target.fid, ended_at: null }
        // A session that the user opened after the revocation belongs to a new ERP session: keep it.
        : { subject: target.subject, ended_at: null, created_at: { lte: new Date(target.revokedAt) } };
    const sids = await prisma.$transaction(async (tx) => {
        const rows = await tx.ssoSession.findMany({ where, select: { sid: true } });
        if (rows.length === 0) return [];
        const claimed = rows.map((row) => row.sid);
        await tx.ssoSession.updateMany({
            where: { sid: { in: claimed }, ended_at: null },
            data: { ended_at: new Date(), logout_status: "PENDING" },
        });
        return claimed;
    });
    // After the commit; the sid job id dedupes a delivery that a parallel end queued as well.
    await Promise.all(sids.map((sid) => enqueueBackchannelLogout(sid)));
    return { ended: sids.length };
}

const isDeliverableUrl = (uri: string): boolean => {
    try {
        const url = new URL(uri);
        return url.protocol === "https:" || (url.protocol === "http:" && url.hostname === "localhost" && !env.isProduction);
    } catch {
        return false;
    }
};

async function recordAttempt(sid: string, final: boolean): Promise<void> {
    await prisma.ssoSession.updateMany({
        where: { sid, logout_status: "PENDING" },
        data: { logout_attempted_at: new Date(), ...(final ? { logout_status: "FAILED" as const } : {}) },
    });
}

/**
 * ending → sent or failed (flow.md). One HTTP attempt: no redirect, 5 s timeout, no retry here (BullMQ retries).
 * A throw makes BullMQ retry; the last attempt also records FAILED (BR14).
 */
export async function deliverBackchannelLogout(sid: string, attempt: DeliveryAttempt): Promise<DeliveryResult> {
    const session = await prisma.ssoSession.findUnique({
        where: { sid },
        select: { sid: true, subject: true, logout_status: true, client: { select: { code: true, sso_backchannel_logout_uri: true } } },
    });
    // Live, SENT, FAILED, or already purged: nothing to send.
    if (!session || session.logout_status !== "PENDING") return { status: "skipped" };

    const uri = session.client.sso_backchannel_logout_uri;
    if (!uri || !isDeliverableUrl(uri)) {
        await recordAttempt(sid, true);
        logger.error("SSO back-channel logout cannot be delivered: no valid logout URI", { client: session.client.code, sid });
        return { status: "failed" };
    }

    const logoutToken = await oidcSigning.sign(
        { sid, sub: session.subject, events: { [BACKCHANNEL_LOGOUT_EVENT]: {} } },
        { issuer: env.OIDC_ISSUER, audience: session.client.code, expiresIn: LOGOUT_TOKEN_TTL_SEC, jti: randomBytes(16).toString("base64url") },
    );

    let failure: string | null = null;
    try {
        // No request leaves for a blocked address. DNS can still change between this lookup and the connect: fetch
        // cannot pin the address, so a rebinding attack stays a residual risk of an admin-set URI.
        const refused = await assertDeliverableHost(uri, attempt.resolve ?? resolveHost);
        if (refused) {
            logger.warn("SSO back-channel logout refused: host address not allowed", { client: session.client.code, sid, reason: refused });
            throw new Error(refused);
        }
        const response = await fetch(uri, {
            method: "POST",
            redirect: "manual",
            signal: AbortSignal.timeout(attempt.timeoutMs ?? DELIVERY_TIMEOUT_MS),
            headers: { "Content-Type": "application/x-www-form-urlencoded", "Cache-Control": "no-store" },
            body: new URLSearchParams({ logout_token: logoutToken }).toString(),
        });
        // OIDC Back-Channel Logout 1.0 §2.8: 200 is success. A 3xx is a failure: the redirect is never followed.
        if (response.status !== 200 && response.status !== 204) failure = `status ${response.status}`;
        await response.body?.cancel();
    } catch (error) {
        failure = error instanceof Error ? error.name : "UnknownError";
    }

    if (failure === null) {
        await prisma.ssoSession.updateMany({
            where: { sid, logout_status: "PENDING" },
            data: { logout_status: "SENT", logout_attempted_at: new Date() },
        });
        return { status: "sent" };
    }

    const final = attempt.attemptsMade + 1 >= attempt.maxAttempts;
    await recordAttempt(sid, final);
    if (final) logger.error("SSO back-channel logout failed for good", { client: session.client.code, sid, reason: failure });
    throw new Error(`SSO back-channel logout to ${session.client.code} failed: ${failure}`);
}

/** Deletes rows ended more than 30 days ago, in batches (data.md → Delete strategy). */
export async function cleanupSessions(now = new Date()): Promise<{ deleted: number }> {
    const cutoff = new Date(now.getTime() - SESSION_RETENTION_DAYS * 86_400_000);
    let deleted = 0;
    for (;;) {
        const rows = await prisma.ssoSession.findMany({ where: { ended_at: { lt: cutoff } }, select: { id: true }, take: CLEANUP_BATCH });
        if (rows.length === 0) break;
        const result = await prisma.ssoSession.deleteMany({ where: { id: { in: rows.map((row) => row.id) }, ended_at: { lt: cutoff } } });
        deleted += result.count;
        if (rows.length < CLEANUP_BATCH) break;
    }
    return { deleted };
}

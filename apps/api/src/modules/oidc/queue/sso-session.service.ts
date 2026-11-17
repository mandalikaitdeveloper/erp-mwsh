import { randomBytes } from "node:crypto";
import { UnrecoverableError } from "bullmq";
import http from "node:http";
import https from "node:https";
import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import prisma from "../../../config/prisma.js";
import { env } from "../../../config/env.js";
import { logger } from "../../../lib/logger.js";
import { oidcSigning } from "../../../lib/oidc-signing.js";
import { enqueueBackchannelLogout, type EndSsoSessionsPayload } from "../../../queues/sso-session.queue.js";

export const LOGOUT_TOKEN_TTL_SEC = 120;
export const DELIVERY_TIMEOUT_MS = 5_000;
// The most checked addresses that one delivery tries. Every resolved address is still checked.
export const MAX_DELIVERY_ADDRESSES = 2;
export const SESSION_RETENTION_DAYS = 30;
const CLEANUP_BATCH = 1000;
const ENQUEUE_CHUNK = 100;
const BACKCHANNEL_LOGOUT_EVENT = "http://schemas.openid.net/event/backchannel-logout";

export type DeliveryResult = { status: "sent" | "skipped" | "failed" };
export type HostResolver = (host: string) => Promise<string[]>;
export type PostTarget = { uri: string; address: string; body: string; timeoutMs: number };
export type PinnedPost = (target: PostTarget) => Promise<{ status: number }>;
export type DeliveryAttempt = {
    attemptsMade: number;
    maxAttempts: number;
    timeoutMs?: number;
    resolve?: HostResolver;
    post?: PinnedPost;
};

const resolveHost: HostResolver = async (host) => (await lookup(host, { all: true })).map((entry) => entry.address);

const withTimeout = <T>(work: Promise<T>, ms: number, what: string): Promise<T> =>
    new Promise<T>((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error(`${what} timed out`)), ms);
        work.then(
            (value) => { clearTimeout(timer); resolve(value); },
            (error: unknown) => { clearTimeout(timer); reject(error instanceof Error ? error : new Error(String(error))); },
        );
    });

/** OIDC_BACKCHANNEL_ALLOWED_HOSTS: a comma list of host names, trimmed and lower-case. */
export const parseAllowedHosts = (raw: string): string[] =>
    raw.split(",").map((host) => host.trim().toLowerCase()).filter(Boolean);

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

// IPv4 inside IPv6 (W-F2): NAT64 64:ff9b::/96 (RFC 6052, the IPv4 is the last 32 bits), NAT64 64:ff9b:1::/48 (RFC 8215; per
// RFC 6052 §2.2 the IPv4 is octets 6, 7, 9, and 10, octet 8 is zero), and the old IPv4-compatible form ::a.b.c.d.
// The ::ffff: mapped form is handled by the caller.
const embeddedIpv4 = (bytes: number[]): string | null => {
    const zero = (from: number, to: number) => bytes.slice(from, to).every((byte) => byte === 0);
    const nat64 = bytes[0] === 0x00 && bytes[1] === 0x64 && bytes[2] === 0xff && bytes[3] === 0x9b;
    if (nat64 && zero(4, 12)) return bytes.slice(12, 16).join(".");
    if (nat64 && bytes[4] === 0x00 && bytes[5] === 0x01) return [bytes[6], bytes[7], bytes[9], bytes[10]].join(".");
    if (zero(0, 12)) return bytes.slice(12, 16).join(".");
    return null;
};

/**
 * S21 with the exception of code review be r1 (b5-F3). Always refused: loopback (unless the caller allows it),
 * link-local (169.254.0.0/16 with the cloud metadata address, fe80::/10), 0.0.0.0/8, multicast, fd00:ec2::254.
 * Private ranges (10/8, 172.16/12, 192.168/16, 100.64/10, fc00::/7) are refused unless `allowPrivate` is set,
 * which the caller sets only for a host in OIDC_BACKCHANNEL_ALLOWED_HOSTS.
 */
export function isBlockedAddress(address: string, options: { allowLoopback: boolean; allowPrivate: boolean }): boolean {
    const family = isIP(address);
    if (family === 4) {
        const [a = 0, b = 0] = address.split(".").map(Number);
        if (a === 0 || (a === 169 && b === 254) || (a >= 224 && a <= 239)) return true;
        if (a === 127) return !options.allowLoopback;
        const isPrivate = a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127);
        return isPrivate && !options.allowPrivate;
    }
    if (family === 6) {
        const bytes = ipv6Bytes(address);
        if (!bytes) return true;
        const mapped = bytes.slice(0, 10).every((byte) => byte === 0) && bytes[10] === 0xff && bytes[11] === 0xff;
        if (mapped) return isBlockedAddress(bytes.slice(12).join("."), options);
        if (bytes.every((byte) => byte === 0)) return true;
        const isLoopback = bytes.slice(0, 15).every((byte) => byte === 0) && bytes[15] === 1;
        if (isLoopback) return !options.allowLoopback;
        // An IPv4 address that rides inside an IPv6 address is judged by the IPv4 rules. Loopback never passes this way.
        const embedded = embeddedIpv4(bytes);
        if (embedded) return isBlockedAddress(embedded, { allowLoopback: false, allowPrivate: options.allowPrivate });
        if (bytes[0] === 0xff) return true;
        if (bytes[0] === 0xfe && ((bytes[1] ?? 0) & 0xc0) === 0x80) return true;
        const metadata = [0xfd, 0x00, 0x0e, 0xc2, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0x02, 0x54];
        if (metadata.every((byte, index) => bytes[index] === byte)) return true;
        return ((bytes[0] ?? 0) & 0xfe) === 0xfc && !options.allowPrivate;
    }
    return true;
}

// Resolves the host of the logout URI once and checks every address. The caller connects to the returned addresses in order.
// IPv4 comes first, and at most MAX_DELIVERY_ADDRESSES are returned. A literal IP is checked as is, without a lookup.
// One blocked address refuses all of them, also one beyond the cap.
async function checkDeliveryHost(uri: string, resolve: HostResolver, timeoutMs: number): Promise<{ addresses: string[] } | { refused: string }> {
    const url = new URL(uri);
    const host = url.hostname.replace(/^\[|\]$/g, "");
    const allowLoopback = url.protocol === "http:" && host === "localhost" && !env.isProduction;
    const allowPrivate = parseAllowedHosts(env.OIDC_BACKCHANNEL_ALLOWED_HOSTS).includes(host.toLowerCase());
    const found = isIP(host) ? [host] : await withTimeout(resolve(host), timeoutMs, "DNS lookup");
    if (found.length === 0) return { refused: "no address" };
    const blocked = found.find((address) => isBlockedAddress(address, { allowLoopback, allowPrivate }));
    if (blocked !== undefined) return { refused: `blocked address ${blocked}` };
    const ordered = [...found.filter((address) => isIP(address) === 4), ...found.filter((address) => isIP(address) === 6)];
    return { addresses: ordered.slice(0, MAX_DELIVERY_ADDRESSES) };
}

// The errors that mean no server answered at this address: the next checked address may still work. An error after the
// connect (reset, slow answer) and an HTTP status are not in this list: the server was reached.
const CONNECTION_ERROR_CODES = new Set(["ECONNREFUSED", "EHOSTUNREACH", "ENETUNREACH", "ETIMEDOUT"]);
const isConnectionError = (error: unknown): boolean =>
    error instanceof Error && CONNECTION_ERROR_CODES.has((error as NodeJS.ErrnoException).code ?? "");

// Posts to each checked address in order and moves on only after a connection error. The last connection error is thrown
// when every address fails. All attempts share one deadline: each attempt gets the time that remains.
async function postToCheckedAddresses(uri: string, addresses: string[], body: string, deadline: number, post: PinnedPost): Promise<{ status: number }> {
    let lastError: unknown = new Error("no address");
    for (const address of addresses) {
        const timeoutMs = deadline - Date.now();
        if (timeoutMs <= 0) throw new Error("delivery timed out");
        try {
            return await post({ uri, address, body, timeoutMs });
        } catch (error) {
            if (!isConnectionError(error)) throw error;
            lastError = error;
        }
    }
    throw lastError;
}

type LookupCallback = (error: Error | null, address: string | Array<{ address: string; family: number }>, family?: number) => void;

/** The options of the pinned request: the URL host stays the Host header and the TLS server name; `lookup` returns the checked address. */
export function pinnedRequestOptions(target: PostTarget) {
    const url = new URL(target.uri);
    const host = url.hostname.replace(/^\[|\]$/g, "");
    const family = isIP(target.address) === 6 ? 6 : 4;
    return {
        host,
        port: url.port ? Number(url.port) : url.protocol === "https:" ? 443 : 80,
        path: `${url.pathname}${url.search}`,
        method: "POST" as const,
        headers: {
            "Content-Type": "application/x-www-form-urlencoded",
            "Content-Length": String(Buffer.byteLength(target.body)),
            "Cache-Control": "no-store",
        },
        // TLS checks the certificate against the original host name; an IP literal has no server name.
        servername: isIP(host) ? undefined : host,
        lookup: (_hostname: string, options: { all?: boolean }, callback: LookupCallback) => {
            if (options.all) callback(null, [{ address: target.address, family }]);
            else callback(null, target.address, family);
        },
    };
}

/**
 * One POST over node:http(s) to the checked address. No redirect is followed. One timer covers connect and answer.
 * A timeout before the TCP connect is an ETIMEDOUT connection error; a timeout after it is a plain error.
 */
export const postPinned: PinnedPost = (target) =>
    new Promise((resolve, reject) => {
        const options = pinnedRequestOptions(target);
        const send = new URL(target.uri).protocol === "https:" ? https.request : http.request;
        let connected = false;
        const request = send(options, (response) => {
            clearTimeout(timer);
            response.resume();
            resolve({ status: response.statusCode ?? 0 });
        });
        const timer = setTimeout(() => {
            request.destroy(connected
                ? new Error("request timed out")
                : Object.assign(new Error("connect timed out"), { code: "ETIMEDOUT" }));
        }, target.timeoutMs);
        request.on("socket", (socket) => {
            if (socket.connecting) socket.once("connect", () => { connected = true; });
            else connected = true;
        });
        request.on("error", (error) => { clearTimeout(timer); reject(error); });
        request.end(target.body);
    });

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
    // C05: at most ENQUEUE_CHUNK Redis calls at the same time; an account with many sessions cannot spike Redis.
    for (let start = 0; start < sids.length; start += ENQUEUE_CHUNK) {
        await Promise.all(sids.slice(start, start + ENQUEUE_CHUNK).map((sid) => enqueueBackchannelLogout(sid)));
    }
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
 * ending → sent or failed (flow.md). One HTTP attempt per checked address, in order, and only after a connection error:
 * no redirect, 5 s timeout per address, no retry here (BullMQ retries).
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
    let permanent = false;
    const timeoutMs = attempt.timeoutMs ?? DELIVERY_TIMEOUT_MS;
    // One deadline covers the DNS lookup and every POST attempt.
    const deadline = Date.now() + timeoutMs;
    try {
        const checked = await checkDeliveryHost(uri, attempt.resolve ?? resolveHost, timeoutMs);
        if ("refused" in checked) {
            logger.warn("SSO back-channel logout refused: host address not allowed", { client: session.client.code, sid, reason: checked.refused });
            throw new Error(checked.refused);
        }
        // The connection goes to an address that was checked: DNS cannot change between the check and the connect (b5-F4).
        const response = await postToCheckedAddresses(
            uri, checked.addresses, new URLSearchParams({ logout_token: logoutToken }).toString(), deadline, attempt.post ?? postPinned,
        );
        // OIDC Back-Channel Logout 1.0 §2.8: 200 is success. A 3xx is a failure: the redirect is never followed.
        if (response.status !== 200 && response.status !== 204) failure = `status ${response.status}`;
        // b2-F1: a 4xx answer is not a temporary fault (Back-Channel Logout 1.0 §2.5): record FAILED and do not retry.
        permanent = response.status >= 400 && response.status < 500;
    } catch (error) {
        failure = error instanceof Error ? error.message : "UnknownError";
    }

    if (failure === null) {
        await prisma.ssoSession.updateMany({
            where: { sid, logout_status: "PENDING" },
            data: { logout_status: "SENT", logout_attempted_at: new Date() },
        });
        return { status: "sent" };
    }

    const final = permanent || attempt.attemptsMade + 1 >= attempt.maxAttempts;
    await recordAttempt(sid, final);
    if (final) logger.error("SSO back-channel logout failed for good", { client: session.client.code, sid, reason: failure });
    const message = `SSO back-channel logout to ${session.client.code} failed: ${failure}`;
    // UnrecoverableError makes BullMQ skip the remaining attempts.
    throw permanent ? new UnrecoverableError(message) : new Error(message);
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

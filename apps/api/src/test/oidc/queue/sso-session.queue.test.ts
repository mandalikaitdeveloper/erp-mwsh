import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, setSystemTime, spyOn, test } from "bun:test";
import { createLocalJWKSet, jwtVerify } from "jose";
import { Queue, UnrecoverableError } from "bullmq";
import prisma from "../../../config/prisma.js";
import { env } from "../../../config/env.js";
import { bullConnection, QUEUES } from "../../../config/queue.js";
import { logger } from "../../../lib/logger.js";
import { oidcSigning } from "../../../lib/oidc-signing.js";
import {
    bootstrapSsoSessionCleanup, enqueueBackchannelLogout, enqueueEndSsoSessions, getSsoCleanupQueue, getSsoEndQueue, getSsoLogoutQueue,
} from "../../../queues/sso-session.queue.js";
import { MAX_DELIVERY_ADDRESSES, isBlockedAddress, parseAllowedHosts, pinnedRequestOptions, postPinned, type PinnedPost } from "../../../modules/oidc/queue/sso-session.service.js";
import { processEndSsoSessionsJob } from "../../../modules/oidc/queue/sso-end.worker.js";
import { processBackchannelLogoutJob } from "../../../modules/oidc/queue/sso-logout.worker.js";
import { processSsoCleanupJob } from "../../../modules/oidc/queue/sso-cleanup.worker.js";
import { flushRedis } from "../../setup.js";
import { OIDC_CLIENT_PREFIX, cleanupOidc, createOidcClient, type OidcClientFixture } from "../oidc.fixture.js";

const PREFIX = `ssoq${Date.now()}`;
const DAY_MS = 86_400_000;
const FAMILY = "a".repeat(32);
const OTHER_FAMILY = "b".repeat(32);
const SUBJECT = "00000000-0000-4000-8000-0000000000a1";

let drp: OidcClientFixture;
let appX: OidcClientFixture;

type Received = { path: string; contentType: string | null; body: string };
let received: Received[] = [];
let respond: (req: Request) => Response | Promise<Response> = () => new Response("ok");
const server = Bun.serve({
    port: 0,
    fetch: async (req) => {
        received.push({ path: new URL(req.url).pathname, contentType: req.headers.get("Content-Type"), body: await req.text() });
        return respond(req);
    },
});
const logoutUri = (path = "/logout") => `http://localhost:${server.port}${path}`;

const makeSession = (client: OidcClientFixture, patch: Record<string, unknown> = {}) =>
    prisma.ssoSession.create({
        data: { sid: `sid-${crypto.randomUUID()}`, client_id: client.clientId, subject: SUBJECT, erp_family_id: FAMILY, ...patch },
    });

const deliveryJob = (sid: string, attemptsMade = 0, attempts = 5) => ({ data: { sid }, attemptsMade, opts: { attempts } });
const queueOf = (name: string) => new Queue(name, { connection: bullConnection });

beforeAll(async () => {
    drp = await createOidcClient("qdrp", { sso_backchannel_logout_uri: logoutUri() });
    appX = await createOidcClient("qx", { sso_backchannel_logout_uri: logoutUri("/x-logout") });
});
beforeEach(async () => {
    await flushRedis();
    received = [];
    respond = () => new Response("ok");
});
afterEach(async () => {
    await prisma.ssoSession.deleteMany({ where: { client: { code: { startsWith: OIDC_CLIENT_PREFIX } } } });
});
afterAll(async () => {
    await server.stop(true);
    await cleanupOidc(PREFIX);
    await Promise.all([getSsoEndQueue().close(), getSsoLogoutQueue().close(), getSsoCleanupQueue().close()]);
});

describe("producer", () => {
    test("queues three queues with their own names", () => {
        expect(QUEUES.SSO_SESSION_END).toContain("sso-session-end");
        expect(QUEUES.SSO_BACKCHANNEL_LOGOUT).toContain("sso-backchannel-logout");
        expect(QUEUES.SSO_SESSION_CLEANUP).toContain("sso-session-cleanup");
    });

    test("a family target gets a deterministic job id, so a second enqueue adds no job", async () => {
        await enqueueEndSsoSessions({ kind: "family", fid: FAMILY });
        await enqueueEndSsoSessions({ kind: "family", fid: FAMILY });

        const jobs = await getSsoEndQueue().getJobs(["waiting", "delayed", "active"]);
        expect(jobs.map((job) => job.id)).toEqual([`fid-${FAMILY}`]);
        expect(jobs[0]?.data).toEqual({ kind: "family", fid: FAMILY });
        expect(jobs[0]?.opts).toMatchObject({ attempts: 3, backoff: { type: "exponential" } });
    });

    test("an account target includes the revoke time in the job id, so a later revoke queues a new job", async () => {
        const first = new Date("2026-11-16T05:00:00.000Z");
        await enqueueEndSsoSessions({ kind: "account", subject: SUBJECT, revokedAt: first });
        await enqueueEndSsoSessions({ kind: "account", subject: SUBJECT, revokedAt: first });
        await enqueueEndSsoSessions({ kind: "account", subject: SUBJECT, revokedAt: new Date(first.getTime() + 1000) });

        const jobs = await getSsoEndQueue().getJobs(["waiting", "delayed", "active"]);
        expect(jobs.length).toBe(2);
        expect(jobs.every((job) => String(job.id).startsWith(`account-${SUBJECT}-`))).toBe(true);
    });

    test("a failed enqueue is logged and never thrown (AC17c)", async () => {
        const add = spyOn(getSsoEndQueue(), "add").mockRejectedValueOnce(new Error("redis down"));
        const logged = spyOn(logger, "error");

        await expect(enqueueEndSsoSessions({ kind: "family", fid: FAMILY })).resolves.toBeUndefined();

        expect(logged).toHaveBeenCalled();
        add.mockRestore();
        logged.mockRestore();
    });

    test("a delivery job has the sid as job id, 5 attempts, and exponential backoff from 10 s", async () => {
        await enqueueBackchannelLogout("sid-abc");
        await enqueueBackchannelLogout("sid-abc");

        const jobs = await getSsoLogoutQueue().getJobs(["waiting", "delayed", "active"]);
        expect(jobs.length).toBe(1);
        expect(jobs[0]?.id).toBe("sid-sid-abc");
        expect(jobs[0]?.opts).toMatchObject({ attempts: 5, backoff: { type: "exponential", delay: 10_000 } });
    });
});

describe("end sessions job (AC17, AC17b)", () => {
    test("a family target ends only the sessions of that ERP session and queues one delivery each", async () => {
        const laptop = await makeSession(drp);
        const laptopX = await makeSession(appX);
        const phone = await makeSession(drp, { erp_family_id: OTHER_FAMILY });

        const result = await processEndSsoSessionsJob({ data: { kind: "family", fid: FAMILY } });

        expect(result.ended).toBe(2);
        const rows = await prisma.ssoSession.findMany({ where: { sid: { in: [laptop.sid, laptopX.sid, phone.sid] } } });
        const bySid = Object.fromEntries(rows.map((row) => [row.sid, row]));
        expect(bySid[laptop.sid]).toMatchObject({ logout_status: "PENDING" });
        expect(bySid[laptop.sid]?.ended_at).not.toBeNull();
        expect(bySid[laptopX.sid]?.logout_status).toBe("PENDING");
        expect(bySid[phone.sid]).toMatchObject({ ended_at: null, logout_status: "NONE" });
        const jobs = await getSsoLogoutQueue().getJobs(["waiting", "delayed", "active"]);
        expect(jobs.map((job) => job.data).sort((a, b) => a.sid.localeCompare(b.sid))).toEqual(
            [{ sid: laptop.sid }, { sid: laptopX.sid }].sort((a, b) => a.sid.localeCompare(b.sid)),
        );
    });

    test("an account target ends the sessions of every app of the account, even for an account that no longer exists", async () => {
        const inDrp = await makeSession(drp);
        const inX = await makeSession(appX, { erp_family_id: OTHER_FAMILY });
        const stranger = await makeSession(drp, { subject: "00000000-0000-4000-8000-0000000000b2" });

        const result = await processEndSsoSessionsJob({ data: { kind: "account", subject: SUBJECT, revokedAt: new Date().toISOString() } });

        expect(result.ended).toBe(2);
        const ended = await prisma.ssoSession.findMany({ where: { sid: { in: [inDrp.sid, inX.sid] } } });
        expect(ended.every((row) => row.logout_status === "PENDING" && row.ended_at !== null)).toBe(true);
        expect((await prisma.ssoSession.findUniqueOrThrow({ where: { sid: stranger.sid } })).ended_at).toBeNull();
        expect((await getSsoLogoutQueue().getJobs(["waiting", "delayed", "active"])).length).toBe(2);
    });

    test("b7-F3: queues the deliveries in chunks of at most 100 at the same time (C05)", async () => {
        const total = 250;
        await prisma.ssoSession.createMany({
            data: Array.from({ length: total }, (_, index) => ({
                sid: `chunk-${index}-${crypto.randomUUID()}`, client_id: drp.clientId, subject: SUBJECT, erp_family_id: FAMILY,
            })),
        });
        let inFlight = 0;
        let peak = 0;
        let added = 0;
        const add = spyOn(getSsoLogoutQueue(), "add").mockImplementation((async () => {
            inFlight += 1;
            peak = Math.max(peak, inFlight);
            await Bun.sleep(5);
            inFlight -= 1;
            added += 1;
            return undefined;
        }) as never);

        const result = await processEndSsoSessionsJob({ data: { kind: "family", fid: FAMILY } });

        add.mockRestore();
        expect(result.ended).toBe(total);
        expect(added).toBe(total);
        expect(peak).toBeLessThanOrEqual(100);
        expect(peak).toBeGreaterThan(1);
    });

    test("an account target keeps a session that the user opened after the revocation", async () => {
        const revokedAt = new Date(Date.now() - 60_000);
        const before = await makeSession(drp, { created_at: new Date(revokedAt.getTime() - 1000) });
        const after = await makeSession(drp, { created_at: new Date(revokedAt.getTime() + 1000), erp_family_id: OTHER_FAMILY });

        const result = await processEndSsoSessionsJob({ data: { kind: "account", subject: SUBJECT, revokedAt: revokedAt.toISOString() } });

        expect(result.ended).toBe(1);
        expect((await prisma.ssoSession.findUniqueOrThrow({ where: { sid: before.sid } })).ended_at).not.toBeNull();
        expect(await prisma.ssoSession.findUniqueOrThrow({ where: { sid: after.sid } })).toMatchObject({ ended_at: null, logout_status: "NONE" });
    });

    test("a second end is a no-op: ended_at stays and no delivery is queued again (AB9 retention rule)", async () => {
        const session = await makeSession(drp);
        await processEndSsoSessionsJob({ data: { kind: "family", fid: FAMILY } });
        const first = await prisma.ssoSession.findUniqueOrThrow({ where: { sid: session.sid } });
        const queued = (await getSsoLogoutQueue().getJobs(["waiting", "delayed", "active"])).length;

        const again = await processEndSsoSessionsJob({ data: { kind: "family", fid: FAMILY } });

        expect(again.ended).toBe(0);
        const second = await prisma.ssoSession.findUniqueOrThrow({ where: { sid: session.sid } });
        expect(second.ended_at?.getTime()).toBe(first.ended_at?.getTime());
        expect((await getSsoLogoutQueue().getJobs(["waiting", "delayed", "active"])).length).toBe(queued);
    });

    test("rejects a payload that does not match the schema before any write", async () => {
        const session = await makeSession(drp);

        await expect(processEndSsoSessionsJob({ data: { kind: "everything" } })).rejects.toThrow();
        await expect(processEndSsoSessionsJob({ data: { kind: "family" } })).rejects.toThrow();

        expect((await prisma.ssoSession.findUniqueOrThrow({ where: { sid: session.sid } })).ended_at).toBeNull();
    });
});

describe("back-channel logout delivery (AC17, AC18, AB9)", () => {
    const pending = (client: OidcClientFixture, patch: Record<string, unknown> = {}) =>
        makeSession(client, { ended_at: new Date(), logout_status: "PENDING", ...patch });

    test("posts a signed logout token that verifies with the JWKS, then marks the session SENT", async () => {
        const session = await pending(drp);

        const result = await processBackchannelLogoutJob(deliveryJob(session.sid));

        expect(result).toEqual({ status: "sent" });
        expect(received.length).toBe(1);
        expect(received[0]?.path).toBe("/logout");
        expect(received[0]?.contentType).toContain("application/x-www-form-urlencoded");
        const token = new URLSearchParams(received[0]?.body).get("logout_token") ?? "";
        const { payload, protectedHeader } = await jwtVerify(token, createLocalJWKSet(oidcSigning.publicJwks()), {
            issuer: env.OIDC_ISSUER, audience: drp.code,
        });
        expect(protectedHeader).toMatchObject({ alg: "ES256", kid: oidcSigning.kid });
        expect(payload).toMatchObject({ sid: session.sid, sub: SUBJECT, events: { "http://schemas.openid.net/event/backchannel-logout": {} } });
        expect(payload["jti"]).toBeString();
        expect(payload).not.toHaveProperty("nonce");
        expect((payload.exp ?? 0) - (payload.iat ?? 0)).toBe(120);
        const row = await prisma.ssoSession.findUniqueOrThrow({ where: { sid: session.sid } });
        expect(row.logout_status).toBe("SENT");
        expect(row.logout_attempted_at).not.toBeNull();
    });

    test("a satellite that answers 500 fails the attempt and keeps the session PENDING for the retry", async () => {
        respond = () => new Response("down", { status: 500 });
        const session = await pending(drp);

        await expect(processBackchannelLogoutJob(deliveryJob(session.sid, 0))).rejects.toThrow();

        const row = await prisma.ssoSession.findUniqueOrThrow({ where: { sid: session.sid } });
        expect(row.logout_status).toBe("PENDING");
        expect(row.logout_attempted_at).not.toBeNull();
    });

    test("the last failed attempt records FAILED and logs the client and the sid; the ERP side is untouched (AC18)", async () => {
        respond = () => new Response("down", { status: 503 });
        const session = await pending(drp);
        const logged = spyOn(logger, "error");

        await expect(processBackchannelLogoutJob(deliveryJob(session.sid, 4, 5))).rejects.toThrow();

        expect((await prisma.ssoSession.findUniqueOrThrow({ where: { sid: session.sid } })).logout_status).toBe("FAILED");
        const meta = JSON.stringify(logged.mock.calls);
        expect(meta).toContain(drp.code);
        expect(meta).toContain(session.sid);
        logged.mockRestore();
    });

    test.each([400, 401, 404, 410])("b2-F1: a %i answer ends the delivery as FAILED at once, with no retry", async (status) => {
        respond = () => new Response("no", { status });
        const session = await pending(drp);
        const logged = spyOn(logger, "error");

        const failure = await processBackchannelLogoutJob(deliveryJob(session.sid, 0)).catch((error: unknown) => error);

        expect(failure).toBeInstanceOf(UnrecoverableError);
        expect((await prisma.ssoSession.findUniqueOrThrow({ where: { sid: session.sid } })).logout_status).toBe("FAILED");
        expect(JSON.stringify(logged.mock.calls)).toContain(session.sid);
        logged.mockRestore();
    });

    test("b2-F1: 5xx, a timeout, and a network error keep the retry (not unrecoverable)", async () => {
        const session = await pending(drp);

        respond = () => new Response("down", { status: 502 });
        const serverError = await processBackchannelLogoutJob(deliveryJob(session.sid, 0)).catch((error: unknown) => error);
        const timeout = await processBackchannelLogoutJob(deliveryJob(session.sid, 1), { post: async () => { throw new Error("request timed out"); } }).catch((error: unknown) => error);
        const refused = await processBackchannelLogoutJob(deliveryJob(session.sid, 2), { post: async () => { throw new Error("ECONNREFUSED"); } }).catch((error: unknown) => error);

        for (const failure of [serverError, timeout, refused]) {
            expect(failure).toBeInstanceOf(Error);
            expect(failure).not.toBeInstanceOf(UnrecoverableError);
        }
        expect((await prisma.ssoSession.findUniqueOrThrow({ where: { sid: session.sid } })).logout_status).toBe("PENDING");
    });

    test("a retry that succeeds after a failure ends as SENT", async () => {
        const session = await pending(drp);
        respond = () => new Response("down", { status: 500 });
        await expect(processBackchannelLogoutJob(deliveryJob(session.sid, 0))).rejects.toThrow();
        respond = () => new Response("ok");

        await processBackchannelLogoutJob(deliveryJob(session.sid, 1));

        expect((await prisma.ssoSession.findUniqueOrThrow({ where: { sid: session.sid } })).logout_status).toBe("SENT");
    });

    test("never follows a redirect: the target of a 302 gets no request and the attempt fails", async () => {
        let followed = false;
        const trap = Bun.serve({ port: 0, fetch: () => { followed = true; return new Response("trap"); } });
        respond = () => new Response(null, { status: 302, headers: { Location: `http://localhost:${trap.port}/steal` } });
        const session = await pending(drp);

        await expect(processBackchannelLogoutJob(deliveryJob(session.sid))).rejects.toThrow();

        await trap.stop(true);
        expect(followed).toBe(false);
        expect((await prisma.ssoSession.findUniqueOrThrow({ where: { sid: session.sid } })).logout_status).toBe("PENDING");
    });

    test("a slow satellite hits the timeout instead of holding the worker", async () => {
        respond = () => new Promise((resolve) => setTimeout(() => resolve(new Response("late")), 1500));
        const session = await pending(drp);

        const started = Date.now();
        await expect(processBackchannelLogoutJob(deliveryJob(session.sid), { timeoutMs: 100 })).rejects.toThrow();

        expect(Date.now() - started).toBeLessThan(1400);
    });

    test("a session that is live, SENT, or FAILED gets no request (second end is a no-op)", async () => {
        const live = await makeSession(drp);
        const sent = await pending(drp, { logout_status: "SENT" });
        const failed = await pending(drp, { logout_status: "FAILED" });

        for (const session of [live, sent, failed]) {
            expect(await processBackchannelLogoutJob(deliveryJob(session.sid))).toEqual({ status: "skipped" });
        }
        expect(await processBackchannelLogoutJob(deliveryJob("sid-missing"))).toEqual({ status: "skipped" });

        expect(received.length).toBe(0);
    });

    test("a client without a logout URI cannot be reached: the session is FAILED and the job does not retry", async () => {
        const noUri = await createOidcClient("qnouri", { sso_backchannel_logout_uri: null });
        const session = await pending(noUri);

        const result = await processBackchannelLogoutJob(deliveryJob(session.sid));

        expect(result).toEqual({ status: "failed" });
        expect((await prisma.ssoSession.findUniqueOrThrow({ where: { sid: session.sid } })).logout_status).toBe("FAILED");
        expect(received.length).toBe(0);
    });

    test("rejects a payload that does not match the schema", async () => {
        await expect(processBackchannelLogoutJob({ data: { sid: 5 }, attemptsMade: 0, opts: { attempts: 5 } })).rejects.toThrow();
        await expect(processBackchannelLogoutJob({ data: {}, attemptsMade: 0, opts: { attempts: 5 } })).rejects.toThrow();
    });
});

describe("outbound address check before a delivery (S21 exception, b5-F3 and b5-F4)", () => {
    const pending = (client: OidcClientFixture) => makeSession(client, { ended_at: new Date(), logout_status: "PENDING" });
    const resolveTo = (...addresses: string[]) => async () => addresses;
    const strict = { allowLoopback: false, allowPrivate: false };
    type Target = { uri: string; address: string; body: string; timeoutMs: number };
    let posts: Target[] = [];
    const okPost: PinnedPost = async (target) => { posts.push(target); return { status: 200 }; };

    beforeEach(() => { posts = []; });
    afterEach(() => { env.OIDC_BACKCHANNEL_ALLOWED_HOSTS = ""; });

    test.each([
        "169.254.169.254", "169.254.0.1", "0.0.0.0", "0.1.2.3", "224.0.0.1", "239.255.255.250",
        "127.0.0.1", "::1", "::", "fe80::1", "febf::1", "ff02::1", "fd00:ec2::254", "::ffff:169.254.169.254", "::ffff:127.0.0.1",
    ])("refuses %s always", (address) => {
        expect(isBlockedAddress(address, strict)).toBe(true);
        expect(isBlockedAddress(address, { allowLoopback: false, allowPrivate: true })).toBe(true);
    });

    test.each([
        "10.0.0.5", "10.255.255.255", "172.16.4.9", "172.31.255.255", "192.168.1.20", "100.64.0.1", "100.127.255.255",
        "fc00::1", "fd12:3456::1", "::ffff:10.0.0.5", "::ffff:192.168.0.1",
    ])("refuses the private address %s unless the host is listed", (address) => {
        expect(isBlockedAddress(address, strict)).toBe(true);
        expect(isBlockedAddress(address, { allowLoopback: false, allowPrivate: true })).toBe(false);
    });

    test.each(["8.8.8.8", "169.253.1.1", "172.15.0.1", "172.32.0.1", "100.63.255.255", "100.128.0.1", "223.255.255.255", "2606:4700::1111", "fec0::1"])(
        "allows the public address %s", (address) => {
            expect(isBlockedAddress(address, strict)).toBe(false);
        },
    );

    test.each([
        ["64:ff9b::a9fe:a9fe", "metadata through NAT64 /96"],
        ["64:ff9b::169.254.169.254", "metadata through NAT64 /96, dotted form"],
        ["64:ff9b::7f00:1", "loopback through NAT64 /96"],
        ["64:ff9b::e000:1", "multicast through NAT64 /96"],
        ["64:ff9b::", "0.0.0.0 through NAT64 /96"],
        ["64:ff9b:1:a9fe:a9:fe00:0:0", "metadata through NAT64 /48"],
        ["64:ff9b:1:7f00:0:100:0:0", "loopback through NAT64 /48"],
        ["::a9fe:a9fe", "metadata as an IPv4-compatible address"],
        ["::7f00:2", "loopback as an IPv4-compatible address"],
    ])("refuses %s always (%s)", (address) => {
        expect(isBlockedAddress(address, strict)).toBe(true);
        expect(isBlockedAddress(address, { allowLoopback: true, allowPrivate: true })).toBe(true);
    });

    test.each([
        ["64:ff9b::a00:5", "10.0.0.5 through NAT64 /96"],
        ["64:ff9b::c0a8:101", "192.168.1.1 through NAT64 /96"],
        ["64:ff9b::100.64.0.1", "100.64.0.1 through NAT64 /96"],
        ["64:ff9b:1:a00:0:500:0:0", "10.0.0.5 through NAT64 /48"],
        ["::a00:5", "10.0.0.5 as an IPv4-compatible address"],
    ])("refuses %s unless the host is listed (%s)", (address) => {
        expect(isBlockedAddress(address, strict)).toBe(true);
        expect(isBlockedAddress(address, { allowLoopback: false, allowPrivate: true })).toBe(false);
    });

    test.each([
        ["64:ff9b::808:808", "8.8.8.8 through NAT64 /96"],
        ["64:ff9b:1:808:8:800:0:0", "8.8.8.8 through NAT64 /48"],
        ["64:ff9b:2::1", "another prefix is an ordinary public address"],
        ["64:ff9b::1:0:0:1", "not a /96 address (bits 64 to 95 are not zero)"],
    ])("allows %s (%s)", (address) => {
        expect(isBlockedAddress(address, strict)).toBe(false);
    });

    test("loopback passes only when the caller allows it, and link-local never does", () => {
        expect(isBlockedAddress("127.0.0.1", { allowLoopback: true, allowPrivate: false })).toBe(false);
        expect(isBlockedAddress("::1", { allowLoopback: true, allowPrivate: false })).toBe(false);
        expect(isBlockedAddress("169.254.169.254", { allowLoopback: true, allowPrivate: true })).toBe(true);
        expect(isBlockedAddress("fe80::1", { allowLoopback: true, allowPrivate: true })).toBe(true);
    });

    test("the allowlist is a comma list, trimmed, case-insensitive, and empty by default", () => {
        expect(parseAllowedHosts("")).toEqual([]);
        expect(parseAllowedHosts(" Drp.Internal , qc.internal,,")).toEqual(["drp.internal", "qc.internal"]);
    });

    test("a private address is refused when the host is not listed: no request, the attempt fails, a warn names the client and the sid", async () => {
        const session = await pending(drp);
        const warned = spyOn(logger, "warn");

        await expect(processBackchannelLogoutJob(deliveryJob(session.sid), { resolve: resolveTo("10.20.30.40"), post: okPost })).rejects.toThrow();

        expect(posts).toEqual([]);
        const row = await prisma.ssoSession.findUniqueOrThrow({ where: { sid: session.sid } });
        expect(row.logout_status).toBe("PENDING");
        expect(row.logout_attempted_at).not.toBeNull();
        const meta = JSON.stringify(warned.mock.calls);
        expect(meta).toContain(drp.code);
        expect(meta).toContain(session.sid);
        warned.mockRestore();
    });

    test("the same private address is delivered to when the host is listed, and the request goes to that checked address", async () => {
        env.OIDC_BACKCHANNEL_ALLOWED_HOSTS = "LocalHost";
        const session = await pending(drp);

        // Pin the clock: the service reads Date.now() for the deadline and again for each attempt. A tick between them gives 4999.
        setSystemTime(new Date());
        try {
            expect(await processBackchannelLogoutJob(deliveryJob(session.sid), { resolve: resolveTo("10.20.30.40"), post: okPost })).toEqual({ status: "sent" });
        } finally {
            setSystemTime();
        }

        expect(posts.length).toBe(1);
        expect(posts[0]).toMatchObject({ uri: drp.logoutUri, address: "10.20.30.40", timeoutMs: 5000 });
        expect(posts[0]?.body).toContain("logout_token=");
    });

    test("the metadata, link-local, and multicast addresses are refused even when the host is listed", async () => {
        env.OIDC_BACKCHANNEL_ALLOWED_HOSTS = "localhost";
        for (const address of ["169.254.169.254", "fd00:ec2::254", "fe80::1", "224.0.0.1", "0.0.0.0"]) {
            const session = await pending(drp);
            await expect(processBackchannelLogoutJob(deliveryJob(session.sid), { resolve: resolveTo(address), post: okPost })).rejects.toThrow();
        }
        expect(posts).toEqual([]);
    });

    test("one blocked address among several refuses the attempt, and the first public address is the one used otherwise", async () => {
        const blocked = await pending(drp);
        await expect(processBackchannelLogoutJob(deliveryJob(blocked.sid), { resolve: resolveTo("8.8.8.8", "fe80::1"), post: okPost })).rejects.toThrow();
        expect(posts).toEqual([]);

        const fine = await pending(drp);
        await processBackchannelLogoutJob(deliveryJob(fine.sid), { resolve: resolveTo("2606:4700::1111", "8.8.8.8"), post: okPost });
        expect(posts[0]?.address).toBe("8.8.8.8");
    });

    test("the last refused attempt records FAILED", async () => {
        const session = await pending(drp);

        await expect(processBackchannelLogoutJob(deliveryJob(session.sid, 4, 5), { resolve: resolveTo("169.254.169.254"), post: okPost })).rejects.toThrow();

        expect((await prisma.ssoSession.findUniqueOrThrow({ where: { sid: session.sid } })).logout_status).toBe("FAILED");
    });

    test("http://localhost may resolve to loopback outside production, and IPv4 is preferred", async () => {
        const session = await pending(drp);

        expect(await processBackchannelLogoutJob(deliveryJob(session.sid), { resolve: resolveTo("::1", "127.0.0.1"), post: okPost })).toEqual({ status: "sent" });

        expect(posts[0]?.address).toBe("127.0.0.1");
    });

    test("an IP literal in loopback is refused when the host is not localhost, and a metadata literal is refused without a lookup", async () => {
        const literal = await createOidcClient("qloop", { sso_backchannel_logout_uri: `https://127.0.0.1:${server.port}/logout` });
        const meta = await createOidcClient("qmeta", { sso_backchannel_logout_uri: "https://169.254.169.254/logout" });
        let lookedUp = false;
        const resolve = async () => { lookedUp = true; return ["8.8.8.8"]; };

        for (const client of [literal, meta]) {
            const session = await pending(client);
            await expect(processBackchannelLogoutJob(deliveryJob(session.sid), { resolve, post: okPost })).rejects.toThrow();
        }

        expect(lookedUp).toBe(false);
        expect(posts).toEqual([]);
    });

    test("a failed or slow lookup fails the attempt without a request", async () => {
        const session = await pending(drp);

        await expect(processBackchannelLogoutJob(deliveryJob(session.sid), { resolve: async () => { throw new Error("ENOTFOUND"); }, post: okPost })).rejects.toThrow();
        const started = Date.now();
        await expect(processBackchannelLogoutJob(deliveryJob(session.sid), { timeoutMs: 100, resolve: () => new Promise<string[]>(() => undefined), post: okPost })).rejects.toThrow();

        expect(Date.now() - started).toBeLessThan(1000);
        expect(posts).toEqual([]);
        expect((await prisma.ssoSession.findUniqueOrThrow({ where: { sid: session.sid } })).logout_status).toBe("PENDING");
    });
});

describe("pinned transport (b5-F4)", () => {
    test("connects to the checked address and keeps the original Host header", async () => {
        const seen: string[] = [];
        respond = (req) => { seen.push(req.headers.get("host") ?? ""); return new Response("ok"); };

        const result = await postPinned({ uri: `http://pinned.example.test:${server.port}/logout`, address: "127.0.0.1", body: "logout_token=x", timeoutMs: 2000 });

        expect(result.status).toBe(200);
        expect(seen).toEqual([`pinned.example.test:${server.port}`]);
        expect(received[0]).toMatchObject({ path: "/logout", body: "logout_token=x" });
        expect(received[0]?.contentType).toContain("application/x-www-form-urlencoded");
    });

    test("does not follow a redirect", async () => {
        let followed = false;
        const trap = Bun.serve({ port: 0, fetch: () => { followed = true; return new Response("trap"); } });
        respond = () => new Response(null, { status: 302, headers: { Location: `http://127.0.0.1:${trap.port}/steal` } });

        const result = await postPinned({ uri: `http://pinned.example.test:${server.port}/logout`, address: "127.0.0.1", body: "a=1", timeoutMs: 2000 });

        await trap.stop(true);
        expect(result.status).toBe(302);
        expect(followed).toBe(false);
    });

    test("times out", async () => {
        respond = () => new Promise((resolve) => setTimeout(() => resolve(new Response("late")), 1500));

        const started = Date.now();
        await expect(postPinned({ uri: `http://pinned.example.test:${server.port}/logout`, address: "127.0.0.1", body: "a=1", timeoutMs: 100 })).rejects.toThrow();

        expect(Date.now() - started).toBeLessThan(1400);
    });

    test("the connection options carry the checked address in both lookup forms and the TLS server name", () => {
        const https = pinnedRequestOptions({ uri: "https://drp.internal.test:8443/logout?x=1", address: "10.0.0.5", body: "a=1", timeoutMs: 5000 });
        expect(https).toMatchObject({ host: "drp.internal.test", port: 8443, path: "/logout?x=1", method: "POST", servername: "drp.internal.test" });
        const answers: unknown[] = [];
        https.lookup("drp.internal.test", { all: true }, (...args: unknown[]) => answers.push(args));
        https.lookup("drp.internal.test", {}, (...args: unknown[]) => answers.push(args));
        expect(answers).toEqual([[null, [{ address: "10.0.0.5", family: 4 }]], [null, "10.0.0.5", 4]]);

        const literal = pinnedRequestOptions({ uri: "https://[2606:4700::1111]/logout", address: "2606:4700::1111", body: "a=1", timeoutMs: 5000 });
        expect(literal.servername).toBeUndefined();
        const v6: unknown[] = [];
        literal.lookup("2606:4700::1111", {}, (...args: unknown[]) => v6.push(args));
        expect(v6).toEqual([[null, "2606:4700::1111", 6]]);
    });
});

describe("delivery tries every checked address (T21, S22)", () => {
    const pending = (client: OidcClientFixture) => makeSession(client, { ended_at: new Date(), logout_status: "PENDING" });
    const connectError = (code: string) => Object.assign(new Error(`connect ${code}`), { code });
    const bodies: string[] = [];
    const listener = (hostname: string) => Bun.serve({ port: 0, hostname, fetch: async (req) => { bodies.push(await req.text()); return new Response("ok"); } });
    const clientOn = (port: number | undefined, label: string) => createOidcClient(label, { sso_backchannel_logout_uri: `http://localhost:${port}/logout` });
    let tried: string[] = [];

    beforeEach(() => { bodies.length = 0; tried = []; });
    afterEach(() => { env.OIDC_BACKCHANNEL_ALLOWED_HOSTS = ""; });

    // Only ::1 listens on the port. A port that 127.0.0.1 also uses would let the IPv4 attempt reach another server.
    const listenOnlyOnIpv6 = () => {
        for (let attempt = 0; attempt < 20; attempt++) {
            const v6 = listener("::1");
            try {
                Bun.serve({ port: v6.port, hostname: "127.0.0.1", fetch: () => new Response("probe") }).stop(true);
                return v6;
            } catch {
                void v6.stop(true);
            }
        }
        throw new Error("no port is free on both 127.0.0.1 and ::1");
    };

    test("localhost whose server listens only on ::1 receives the token", async () => {
        const v6 = listenOnlyOnIpv6();
        const client = await clientOn(v6.port, "qv6");
        const session = await pending(client);

        // The host decides what `localhost` resolves to (/etc/hosts). Resolve both loopback addresses here,
        // IPv4 first, so the test runs the same on every host. The IPv4 attempt is refused, then ::1 answers.
        const result = await processBackchannelLogoutJob(deliveryJob(session.sid), { resolve: async () => ["127.0.0.1", "::1"] });

        await v6.stop(true);
        expect(result).toEqual({ status: "sent" });
        expect(new URLSearchParams(bodies[0]).get("logout_token")).toBeString();
        expect((await prisma.ssoSession.findUniqueOrThrow({ where: { sid: session.sid } })).logout_status).toBe("SENT");
    });

    test("localhost whose server listens only on 127.0.0.1 still receives the token", async () => {
        const v4 = listener("127.0.0.1");
        const client = await clientOn(v4.port, "qv4");
        const session = await pending(client);

        const result = await processBackchannelLogoutJob(deliveryJob(session.sid));

        await v4.stop(true);
        expect(result).toEqual({ status: "sent" });
        expect(bodies.length).toBe(1);
    });

    test("every address refusing the connection fails the attempt, keeps PENDING for the BullMQ retry, and tries each address once", async () => {
        const closed = listener("127.0.0.1");
        const port = closed.port;
        await closed.stop(true);
        const client = await clientOn(port, "qdead");
        const session = await pending(client);

        await expect(processBackchannelLogoutJob(deliveryJob(session.sid, 0))).rejects.toThrow(/ECONNREFUSED/);

        const row = await prisma.ssoSession.findUniqueOrThrow({ where: { sid: session.sid } });
        expect(row.logout_status).toBe("PENDING");
        expect(row.logout_attempted_at).not.toBeNull();
    });

    test("the last attempt with every address refusing records FAILED", async () => {
        const session = await pending(drp);
        const post: PinnedPost = async (target) => { tried.push(target.address); throw connectError("ECONNREFUSED"); };

        await expect(processBackchannelLogoutJob(deliveryJob(session.sid, 4, 5), { resolve: async () => ["127.0.0.1", "::1"], post })).rejects.toThrow();

        expect(tried).toEqual(["127.0.0.1", "::1"]);
        expect((await prisma.ssoSession.findUniqueOrThrow({ where: { sid: session.sid } })).logout_status).toBe("FAILED");
    });

    test.each(["ECONNREFUSED", "EHOSTUNREACH", "ENETUNREACH", "ETIMEDOUT"])("a %s on one address moves on to the next, IPv4 first", async (code) => {
        const session = await pending(drp);
        const post: PinnedPost = async (target) => {
            tried.push(target.address);
            if (target.address === "127.0.0.1") throw connectError(code);
            return { status: 200 };
        };

        const result = await processBackchannelLogoutJob(deliveryJob(session.sid), { resolve: async () => ["::1", "127.0.0.1"], post });

        expect(result).toEqual({ status: "sent" });
        expect(tried).toEqual(["127.0.0.1", "::1"]);
    });

    test("an HTTP error status from a reached server does not move on", async () => {
        const session = await pending(drp);
        const post: PinnedPost = async (target) => { tried.push(target.address); return { status: 500 }; };

        await expect(processBackchannelLogoutJob(deliveryJob(session.sid), { resolve: async () => ["127.0.0.1", "::1"], post })).rejects.toThrow(/status 500/);

        expect(tried).toEqual(["127.0.0.1"]);
    });

    test("a 4xx answer from a reached server stays permanent and does not move on", async () => {
        const session = await pending(drp);
        const post: PinnedPost = async (target) => { tried.push(target.address); return { status: 400 }; };

        await expect(processBackchannelLogoutJob(deliveryJob(session.sid), { resolve: async () => ["127.0.0.1", "::1"], post })).rejects.toBeInstanceOf(UnrecoverableError);

        expect(tried).toEqual(["127.0.0.1"]);
    });

    test("an error that is not a connection error does not move on", async () => {
        const session = await pending(drp);
        const post: PinnedPost = async (target) => { tried.push(target.address); throw connectError("ECONNRESET"); };

        await expect(processBackchannelLogoutJob(deliveryJob(session.sid), { resolve: async () => ["127.0.0.1", "::1"], post })).rejects.toThrow();

        expect(tried).toEqual(["127.0.0.1"]);
    });

    test("a resolved blocked address refuses the whole delivery before any connection, even when an earlier address is fine", async () => {
        const session = await pending(drp);
        const post: PinnedPost = async (target) => { tried.push(target.address); return { status: 200 }; };

        await expect(processBackchannelLogoutJob(deliveryJob(session.sid), { resolve: async () => ["127.0.0.1", "169.254.169.254"], post })).rejects.toThrow(/blocked address 169\.254\.169\.254/);

        expect(tried).toEqual([]);
        expect((await prisma.ssoSession.findUniqueOrThrow({ where: { sid: session.sid } })).logout_status).toBe("PENDING");
    });

    test("a real listener behind a blocked address (loopback over https) is never reached", async () => {
        const trap = listener("127.0.0.1");
        const client = await createOidcClient("qtrap", { sso_backchannel_logout_uri: `https://localhost:${trap.port}/logout` });
        const session = await pending(client);

        await expect(processBackchannelLogoutJob(deliveryJob(session.sid), { resolve: async () => ["::1", "127.0.0.1"] })).rejects.toThrow(/blocked address/);

        await trap.stop(true);
        expect(bodies).toEqual([]);
    });

    test("every attempt keeps the original Host header, the TLS server name, and the 5 s deadline", async () => {
        const session = await pending(drp);
        const seen: Array<{ uri: string; timeoutMs: number }> = [];
        const post: PinnedPost = async (target) => {
            seen.push({ uri: target.uri, timeoutMs: target.timeoutMs });
            if (target.address === "127.0.0.1") throw connectError("ECONNREFUSED");
            return { status: 200 };
        };

        await processBackchannelLogoutJob(deliveryJob(session.sid), { resolve: async () => ["::1", "127.0.0.1"], post });

        const uri = drp.logoutUri ?? "";
        expect(seen.map((entry) => entry.uri)).toEqual([uri, uri]);
        // The attempts share one 5 s deadline: each gets the time that remains.
        for (const entry of seen) expect(entry.timeoutMs).toBeWithin(4000, 5001);
        expect(pinnedRequestOptions({ uri, address: "::1", body: "a=1", timeoutMs: 5000 })).toMatchObject({ host: "localhost" });
    });

    test("only the first MAX_DELIVERY_ADDRESSES addresses are tried, in order, IPv4 first", async () => {
        const session = await pending(drp);
        const post: PinnedPost = async (target) => { tried.push(target.address); throw connectError("ECONNREFUSED"); };
        const resolved = ["2001:db8::1", "93.184.216.34", "2001:db8::2", "93.184.216.35"];

        await expect(processBackchannelLogoutJob(deliveryJob(session.sid), { resolve: async () => resolved, post })).rejects.toThrow(/ECONNREFUSED/);

        expect(tried).toEqual(["93.184.216.34", "93.184.216.35", "2001:db8::1", "2001:db8::2"].slice(0, MAX_DELIVERY_ADDRESSES));
        expect(tried.length).toBe(MAX_DELIVERY_ADDRESSES);
    });

    test("a blocked address beyond the cap still refuses the whole delivery", async () => {
        const session = await pending(drp);
        const post: PinnedPost = async (target) => { tried.push(target.address); return { status: 200 }; };
        const resolved = ["93.184.216.34", "93.184.216.35", "93.184.216.36", "169.254.169.254"];

        await expect(processBackchannelLogoutJob(deliveryJob(session.sid), { resolve: async () => resolved, post })).rejects.toThrow(/blocked address 169\.254\.169\.254/);

        expect(tried).toEqual([]);
    });

    test("one deadline covers all attempts: a later attempt gets only the remaining time", async () => {
        const session = await pending(drp);
        const budget = 400;
        const seen: number[] = [];
        const post: PinnedPost = async (target) => {
            seen.push(target.timeoutMs);
            if (seen.length === 1) {
                await new Promise((resolve) => setTimeout(resolve, 250));
                throw connectError("ECONNREFUSED");
            }
            return { status: 200 };
        };

        const result = await processBackchannelLogoutJob(deliveryJob(session.sid), { resolve: async () => ["127.0.0.1", "::1"], post, timeoutMs: budget });

        expect(result).toEqual({ status: "sent" });
        expect(seen[0]).toBeLessThanOrEqual(budget);
        expect(seen[1]).toBeLessThan(budget - 200);
        expect(seen[1]).toBeGreaterThan(0);
    });

    test("no time left after a slow connection error stops the delivery as a retryable timeout", async () => {
        const session = await pending(drp);
        const budget = 100;
        const post: PinnedPost = async (target) => {
            tried.push(target.address);
            await new Promise((resolve) => setTimeout(resolve, 150));
            throw connectError("ETIMEDOUT");
        };
        const started = Date.now();

        await expect(processBackchannelLogoutJob(deliveryJob(session.sid, 0), { resolve: async () => ["127.0.0.1", "::1"], post, timeoutMs: budget })).rejects.toThrow(/timed out/);

        expect(tried).toEqual(["127.0.0.1"]);
        expect(Date.now() - started).toBeLessThan(budget + 400);
        expect((await prisma.ssoSession.findUniqueOrThrow({ where: { sid: session.sid } })).logout_status).toBe("PENDING");
    });

    test("postPinned reports a connect refusal with its code, and a slow answer after the connect is not a connect error", async () => {
        const closed = listener("127.0.0.1");
        const port = closed.port;
        await closed.stop(true);
        await expect(postPinned({ uri: `http://localhost:${port}/logout`, address: "127.0.0.1", body: "a=1", timeoutMs: 2000 })).rejects.toMatchObject({ code: "ECONNREFUSED" });

        respond = () => new Promise((resolve) => setTimeout(() => resolve(new Response("late")), 1500));
        const error = await postPinned({ uri: `http://localhost:${server.port}/logout`, address: "127.0.0.1", body: "a=1", timeoutMs: 100 }).catch((caught: unknown) => caught);
        expect(error).toBeInstanceOf(Error);
        expect((error as { code?: string }).code).not.toBe("ETIMEDOUT");
    });
});

describe("cleanup job", () => {
    test("removes rows ended more than 30 days ago and keeps newer and live rows", async () => {
        const old = await makeSession(drp, { ended_at: new Date(Date.now() - 31 * DAY_MS), logout_status: "SENT" });
        const oldFailed = await makeSession(appX, { ended_at: new Date(Date.now() - 45 * DAY_MS), logout_status: "FAILED" });
        const recent = await makeSession(drp, { ended_at: new Date(Date.now() - 29 * DAY_MS), logout_status: "SENT" });
        const live = await makeSession(drp, { created_at: new Date(Date.now() - 90 * DAY_MS) });

        const result = await processSsoCleanupJob({ id: "job-1", data: {} });

        expect(result).toEqual({ deleted: 2, skipped: false });
        const left = await prisma.ssoSession.findMany({ where: { sid: { in: [old.sid, oldFailed.sid, recent.sid, live.sid] } } });
        expect(left.map((row) => row.sid).sort()).toEqual([recent.sid, live.sid].sort());
    });

    test("skips when another run holds the lock, and rejects a payload with data", async () => {
        const old = await makeSession(drp, { ended_at: new Date(Date.now() - 40 * DAY_MS), logout_status: "SENT" });
        const { redisClient } = await import("../../../config/redis.js");
        await redisClient.set("sso-session:cleanup:lock", "other", "EX", 60);

        expect(await processSsoCleanupJob({ id: "job-2", data: {} })).toEqual({ deleted: 0, skipped: true });
        expect(await prisma.ssoSession.count({ where: { sid: old.sid } })).toBe(1);
        await expect(processSsoCleanupJob({ id: "job-3", data: { x: 1 } })).rejects.toThrow();
    });

    test("bootstrap adds one daily repeatable job in Asia/Jakarta, however often it runs", async () => {
        await bootstrapSsoSessionCleanup();
        await bootstrapSsoSessionCleanup();

        const repeatables = await queueOf(QUEUES.SSO_SESSION_CLEANUP).getRepeatableJobs();
        expect(repeatables.length).toBe(1);
        expect(repeatables[0]).toMatchObject({ tz: "Asia/Jakarta" });
    });
});

import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, spyOn, test } from "bun:test";
import { Queue } from "bullmq";
import app from "../../../app.js";
import prisma from "../../../config/prisma.js";
import { bullConnection, QUEUES } from "../../../config/queue.js";
import { redisClient } from "../../../config/redis.js";
import { decryptRefresh } from "../../../lib/paseto.js";
import { hashPassword } from "../../../lib/password.js";
import { login } from "../../../modules/auth/auth.service.js";
import { updateRolePermissions } from "../../../modules/application/rbac/role/role.service.js";
import { reconcileSsoSessions } from "../../../modules/oidc/queue/sso-session.service.js";
import {
    SSO_RECONCILE_LOCK_KEY, SSO_RECONCILE_LOCK_RENEW_MS, SSO_RECONCILE_LOCK_TTL_SECONDS,
    processSsoReconcileJob, renewSsoReconcileLock,
} from "../../../modules/oidc/queue/sso-reconcile.worker.js";
import {
    bootstrapSsoSessionReconcile, getSsoEndQueue, getSsoLogoutQueue, getSsoReconcileQueue, SSO_RECONCILE_JOB_ID,
} from "../../../queues/sso-session.queue.js";
import { cleanupRbacFixtures, createAccountFixture, createRoleFixture } from "../../fixtures/rbac.js";
import { flushRedis } from "../../setup.js";
import { TEST_SUPERADMIN_ID } from "../../setup.js";
import { FID, cleanupOidc, createOidcClient, oidcAccessKey, type OidcClientFixture } from "../oidc.fixture.js";

// BR6, BR6a–BR6d (docs/plans/2026-11-24-auth-credential-hardening.md): the reconciler delivers the end of an open SSO
// session that a lost end job did not deliver. The end jobs stay the fast path; this suite drives the slow path only.
// AC11, AC12, AC13, AC21, AC22, AC24, AC25, AC27, AC28, AC29.
const PREFIX = `ssorec${Date.now()}`;
const PASSWORD = "Password1!";
const DAY_MS = 86_400_000;
const MINUTE_MS = 60_000;
const FID_B = "b".repeat(32);
const device = { ip: "127.0.0.1", userAgent: "bun-test/1.0" };

let drp: OidcClientFixture;
let counter = 0;

type Fixture = { id: string; email: string; roleId: string };

async function newAccount(permissions: string[] = []): Promise<Fixture> {
    counter += 1;
    const role = await createRoleFixture(PREFIX, `role${counter}`, { permissions });
    const id = await createAccountFixture(PREFIX, `u${counter}`, role.roleId);
    const email = `${PREFIX}-u${counter}@test.local`;
    await prisma.account.update({ where: { id }, data: { password: await hashPassword(PASSWORD), status: "ACTIVE" } });
    return { id, email, roleId: role.roleId };
}

const sessionOf = (accountId: string, patch: Record<string, unknown> = {}) =>
    prisma.ssoSession.create({
        data: { sid: `sid-${crypto.randomUUID()}`, client_id: drp.clientId, subject: accountId, erp_family_id: FID, ...patch },
    });

/** A refresh row of the family: the liveness of the ERP session behind the SSO session. */
const familyRow = (accountId: string, patch: Record<string, unknown> = {}) =>
    prisma.refreshToken.create({
        data: {
            jti: crypto.randomUUID(), family_id: FID, account_id: accountId,
            expires_at: new Date(Date.now() + 3_600_000), ...patch,
        },
    });

/** The account revocation time of BR3, read back from Postgres. `ageMs` puts the stamp in the past (a revocation of a moment ago). */
const stampAccountRevocation = async (accountId: string, ageMs = 0): Promise<Date> => {
    const [row] = await prisma.$queryRaw<Array<{ t: Date }>>`
        UPDATE accounts SET sessions_revoked_at = clock_timestamp() - make_interval(secs => ${ageMs / 1_000})
        WHERE id = ${accountId} RETURNING sessions_revoked_at AS t`;
    return row!.t;
};

const isOpen = async (sid: string) => (await prisma.ssoSession.findUniqueOrThrow({ where: { sid }, select: { ended_at: true } })).ended_at === null;

/** Every delivery job of the test app, in any live state. */
const logoutJobs = async () => {
    const jobs = [
        ...(await getSsoLogoutQueue().getJobs(["waiting", "delayed", "active", "prioritized", "waiting-children"])),
    ];
    return jobs.filter((job) => String(job.id).startsWith("sid-sid-"));
};

beforeAll(async () => {
    drp = await createOidcClient("qrec");
});
beforeEach(async () => {
    await flushRedis();
});
afterEach(() => {
    spies.forEach((spy) => spy.mockRestore());
    spies.length = 0;
});
afterEach(async () => {
    await prisma.ssoSession.deleteMany({ where: { client: { code: { startsWith: "it_oidc" } } } });
    await prisma.refreshToken.deleteMany({ where: { account: { email: { startsWith: PREFIX } } } });
});
afterAll(async () => {
    await prisma.refreshToken.deleteMany({ where: { account: { email: { startsWith: PREFIX } } } });
    await cleanupOidc(PREFIX);
    await prisma.account.deleteMany({ where: { email: { startsWith: PREFIX } } });
    await cleanupRbacFixtures(PREFIX);
    await Promise.all([getSsoEndQueue().close(), getSsoLogoutQueue().close(), getSsoReconcileQueue().close()]);
});

const spies: Array<{ mockRestore: () => void }> = [];

describe("the reconciler ends a session that lost its end job (AC11, AC12, AC24, AC25, AC27)", () => {
    test("AC11: an account revocation with no end job ends the open session and queues one delivery", async () => {
        const account = await newAccount();
        const session = await sessionOf(account.id);
        await stampAccountRevocation(account.id);

        const result = await reconcileSsoSessions();

        expect(result.ended).toBe(1);
        const row = await prisma.ssoSession.findUniqueOrThrow({ where: { sid: session.sid } });
        expect(row.ended_at).not.toBeNull();
        expect(row.logout_status).toBe("PENDING");
        const jobs = await logoutJobs();
        expect(jobs.map((job) => job.id)).toEqual([`sid-${session.sid}`]);
    });

    test("AC12: a session created after the revocation time stays open", async () => {
        const account = await newAccount();
        await stampAccountRevocation(account.id, MINUTE_MS);
        const after = await sessionOf(account.id);

        const result = await reconcileSsoSessions();

        expect(result.ended).toBe(0);
        expect(await isOpen(after.sid)).toBe(true);
        expect(await logoutJobs()).toEqual([]);
    });

    test("AC24: a revoked family with a lost end job ends its open session and queues one delivery", async () => {
        const account = await newAccount();
        await familyRow(account.id, { revoked_at: new Date(Date.now() - MINUTE_MS) });
        const session = await sessionOf(account.id);

        const result = await reconcileSsoSessions();

        expect(result.ended).toBe(1);
        expect(await isOpen(session.sid)).toBe(false);
        expect((await logoutJobs()).map((job) => job.id)).toEqual([`sid-${session.sid}`]);
    });

    test("AC25: a family whose rows only expired keeps its session open", async () => {
        const account = await newAccount();
        await familyRow(account.id, { expires_at: new Date(Date.now() - MINUTE_MS) });
        const session = await sessionOf(account.id);

        const result = await reconcileSsoSessions();

        expect(result.ended).toBe(0);
        expect(await isOpen(session.sid)).toBe(true);
        expect(await logoutJobs()).toEqual([]);
    });

    test("AC27: the session of a hard-deleted account ends, because no account row matches its subject", async () => {
        const account = await newAccount();
        const session = await sessionOf(account.id);
        await prisma.refreshToken.deleteMany({ where: { account_id: account.id } });
        await prisma.account.delete({ where: { id: account.id } });

        const result = await reconcileSsoSessions();

        expect(result.ended).toBe(1);
        expect((await prisma.ssoSession.findUniqueOrThrow({ where: { sid: session.sid } })).ended_at).not.toBeNull();
    });

    test("a session with no cause stays open: a live account, a live family, and no role revocation", async () => {
        const account = await newAccount();
        await familyRow(account.id);
        const session = await sessionOf(account.id);

        const result = await reconcileSsoSessions();

        expect(result).toEqual({ ended: 0, redelivered: 0 });
        expect(await isOpen(session.sid)).toBe(true);
    });
});

describe("one session, one end, one delivery (AC13, AC22)", () => {
    test("AC13: two runs at the same time end each session once and queue one delivery", async () => {
        const account = await newAccount();
        const session = await sessionOf(account.id);
        await stampAccountRevocation(account.id);

        const [first, second] = await Promise.all([reconcileSsoSessions(), reconcileSsoSessions()]);

        expect(first.ended + second.ended).toBe(1);
        expect((await logoutJobs()).map((job) => job.id)).toEqual([`sid-${session.sid}`]);
    });

    test("AC22: a run that cannot take the lock ends as skipped and ends no session", async () => {
        const account = await newAccount();
        const session = await sessionOf(account.id);
        await stampAccountRevocation(account.id);
        await redisClient.set(SSO_RECONCILE_LOCK_KEY, "other-run", "EX", 120);

        const result = await processSsoReconcileJob({ id: "second", data: {} });

        expect(result).toEqual({ ended: 0, redelivered: 0, skipped: true });
        expect(await isOpen(session.sid)).toBe(true);
        await redisClient.del(SSO_RECONCILE_LOCK_KEY);
    });

    test("the lock is released in finally: an immediate second run does its own work", async () => {
        const account = await newAccount();
        await sessionOf(account.id);
        await stampAccountRevocation(account.id);

        expect(await processSsoReconcileJob({ id: "one", data: {} })).toEqual({ ended: 1, redelivered: 0, skipped: false });
        expect(await redisClient.get(SSO_RECONCILE_LOCK_KEY)).toBeNull();

        const again = await processSsoReconcileJob({ id: "two", data: {} });
        expect(again.skipped).toBe(false);
        expect(again.ended).toBe(0);
    });
});

describe("the reconciler and a Jabatan edit (AC21, BR6a)", () => {
    test("AC21: a lost end job of a removed app key is delivered, and the ERP access token still answers 200", async () => {
        const accessKey = oidcAccessKey("qrec");
        const account = await newAccount([accessKey]);
        const signedIn = await login({ email: account.email, password: PASSWORD }, device);
        const fid = (await decryptRefresh(signedIn.refreshToken)).fid;
        const session = await sessionOf(account.id, { erp_family_id: fid });
        // The end queue is down, so the fast path of the edit queues nothing (BR14).
        const add = spyOn(getSsoEndQueue(), "add").mockImplementation(() => Promise.reject(new Error("redis down")));
        spies.push(add);

        await updateRolePermissions(account.roleId, [], TEST_SUPERADMIN_ID);

        add.mockRestore();
        spies.splice(spies.indexOf(add), 1);
        expect(await prisma.ssoSession.findUniqueOrThrow({ where: { sid: session.sid }, select: { ended_at: true } })).toMatchObject({ ended_at: null });
        expect((await prisma.role.findUniqueOrThrow({ where: { id: account.roleId } })).sso_revoked_at).not.toBeNull();

        const result = await reconcileSsoSessions();

        expect(result.ended).toBe(1);
        expect(await isOpen(session.sid)).toBe(false);
        expect((await logoutJobs()).map((job) => job.id)).toEqual([`sid-${session.sid}`]);
        // BR6a: the Jabatan edit ends the satellite session only. The ERP access token of the family stays valid.
        const me = await app.request("/api/app/me", { headers: { Authorization: `Bearer ${signedIn.accessToken}` } });
        expect(me.status).toBe(200);
    });
});

describe("redelivery of a pending back-channel logout (AC28, AC29, BR6c)", () => {
    test("AC28: a session ended 11 minutes ago with no delivery job gets the job once", async () => {
        const account = await newAccount();
        const session = await sessionOf(account.id, {
            ended_at: new Date(Date.now() - 11 * MINUTE_MS), logout_status: "PENDING", logout_attempted_at: null,
        });

        const first = await processSsoReconcileJob({ id: "one", data: {} });
        expect(first.redelivered).toBe(1);
        expect((await logoutJobs()).map((job) => job.id)).toEqual([`sid-${session.sid}`]);

        const second = await processSsoReconcileJob({ id: "two", data: {} });
        expect(second.redelivered).toBe(1);
        expect((await logoutJobs()).length).toBe(1);
    });

    test("AC29: a session ended 2 minutes ago, or attempted 2 minutes ago, gets no job", async () => {
        const account = await newAccount();
        await sessionOf(account.id, {
            ended_at: new Date(Date.now() - 2 * MINUTE_MS), logout_status: "PENDING", logout_attempted_at: null,
        });
        await sessionOf(account.id, {
            ended_at: new Date(Date.now() - 11 * MINUTE_MS), logout_status: "PENDING", logout_attempted_at: new Date(Date.now() - 2 * MINUTE_MS),
        });

        const result = await reconcileSsoSessions();

        expect(result.redelivered).toBe(0);
        expect(await logoutJobs()).toEqual([]);
    });

    test("a SENT or FAILED session is not redelivered", async () => {
        const account = await newAccount();
        for (const status of ["SENT", "FAILED"] as const) {
            await sessionOf(account.id, {
                ended_at: new Date(Date.now() - 11 * MINUTE_MS), logout_status: status, logout_attempted_at: null,
            });
        }

        const result = await reconcileSsoSessions();

        expect(result.redelivered).toBe(0);
    });
});

describe("the job registration and the payload (J06, J09, BR6b)", () => {
    test("the queue, the repeatable job, and its lock follow BR6b", async () => {
        expect(QUEUES.SSO_SESSION_RECONCILE).toContain("sso-session-reconcile");
        expect(SSO_RECONCILE_LOCK_KEY).toBe("sso:reconcile:lock");
        expect(SSO_RECONCILE_JOB_ID).toBe("sso-session-reconcile-cron");

        await bootstrapSsoSessionReconcile();
        await bootstrapSsoSessionReconcile();

        const queue = new Queue(QUEUES.SSO_SESSION_RECONCILE, { connection: bullConnection });
        const repeatables = await queue.getRepeatableJobs();
        await queue.close();
        // One schedule after two bootstraps: the fixed job id keeps it across worker restarts (J09).
        expect(repeatables.length).toBe(1);
        expect(repeatables[0]).toMatchObject({ name: "reconcile", pattern: "* * * * *" });
    });

    test("rejects a payload with data before any read", async () => {
        await expect(processSsoReconcileJob({ id: "bad", data: { x: 1 } })).rejects.toThrow();
    });
});

// S1 of docs/reviews/2026-11-24-auth-credential-hardening-be-security.md: a run longer than the lock TTL keeps its lock.
describe("the run lock covers a long run (S1)", () => {
    test("S1: the renewal extends this run's lock and leaves another run's lock alone", async () => {
        const token = "run-1";
        await redisClient.set(SSO_RECONCILE_LOCK_KEY, token, "EX", SSO_RECONCILE_LOCK_TTL_SECONDS);
        // A TTL about to expire.
        await redisClient.pexpire(SSO_RECONCILE_LOCK_KEY, 1_000);

        expect(await renewSsoReconcileLock(token)).toBe(true);
        const renewed = await redisClient.pttl(SSO_RECONCILE_LOCK_KEY);
        expect(renewed).toBeGreaterThan(SSO_RECONCILE_LOCK_TTL_SECONDS * 1_000 - 5_000);
        expect(renewed).toBeLessThanOrEqual(SSO_RECONCILE_LOCK_TTL_SECONDS * 1_000);

        // Compare-and-set: a run never extends the lock that another run holds.
        expect(await renewSsoReconcileLock("other-run")).toBe(false);
        expect(await redisClient.pttl(SSO_RECONCILE_LOCK_KEY)).toBeLessThanOrEqual(renewed);
        await redisClient.del(SSO_RECONCILE_LOCK_KEY);
    });

    test("S1: a run arms the renewal before the TTL ends and clears it before the release", async () => {
        const account = await newAccount();
        await sessionOf(account.id);
        await stampAccountRevocation(account.id);
        expect(SSO_RECONCILE_LOCK_RENEW_MS).toBeLessThan(SSO_RECONCILE_LOCK_TTL_SECONDS * 1_000);

        const armed = spyOn(globalThis, "setInterval");
        const cleared = spyOn(globalThis, "clearInterval");
        try {
            const result = await processSsoReconcileJob({ id: "armed", data: {} });
            expect(result).toEqual({ ended: 1, redelivered: 0, skipped: false });
            expect(armed.mock.calls.some((call) => call[1] === SSO_RECONCILE_LOCK_RENEW_MS)).toBe(true);
            expect(cleared.mock.calls.length).toBeGreaterThan(0);
        } finally {
            armed.mockRestore();
            cleared.mockRestore();
        }
        // The renewal timer never outlives the run, and the lock is still released.
        expect(await redisClient.get(SSO_RECONCILE_LOCK_KEY)).toBeNull();
    });
});

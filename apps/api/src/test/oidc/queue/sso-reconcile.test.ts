import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, spyOn, test } from "bun:test";
import { Queue } from "bullmq";
import app from "../../../app.js";
import prisma from "../../../config/prisma.js";
import { bullConnection, QUEUES } from "../../../config/queue.js";
import { redisClient } from "../../../config/redis.js";
import { logger } from "../../../lib/logger.js";
import { decryptRefresh } from "../../../lib/paseto.js";
import { hashPassword } from "../../../lib/password.js";
import { login } from "../../../modules/auth/auth.service.js";
import { updateRolePermissions } from "../../../modules/application/rbac/role/role.service.js";
import {
    RECONCILE_BATCH, RECONCILE_MAX_BATCHES, cleanupSessions, reconcileSsoSessions,
} from "../../../modules/oidc/queue/sso-session.service.js";
import {
    SSO_RECONCILE_LOCK_KEY, SSO_RECONCILE_LOCK_TTL_SECONDS,
    processSsoReconcileJob, releaseSsoReconcileLock, renewSsoReconcileLock,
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
// AC11, AC12, AC13, AC21, AC22, AC24, AC25 (superseded by AC57), AC27, AC28, AC29.
// BR31 (docs/plans/2026-11-24-data-retention.md): AC57–AC60 end a session whose family has no live refresh row.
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

/**
 * F1, F2: qualifying open sessions with no account row (BR6, the cause "no account row"), inserted in one statement.
 * The subject names no account, so `openSessionsWithCauseSql` selects every row without any fixture. The client is the
 * suite's own, so the afterEach of this file deletes the rows.
 */
const orphanSessions = async (count: number): Promise<void> => {
    await prisma.$executeRaw`
        INSERT INTO sso_sessions (id, sid, client_id, subject, erp_family_id, created_at)
        SELECT 'orphan-' || ${PREFIX} || '-' || g, 'orphan-' || ${PREFIX} || '-' || g, ${drp.clientId},
               'ghost-' || ${PREFIX} || '-' || g, ${FID_B}, now() AT TIME ZONE 'UTC'
        FROM generate_series(1, ${count}) AS g`;
};

const openOrphans = async (): Promise<number> => {
    const [row] = await prisma.$queryRaw<Array<{ n: bigint }>>`
        SELECT count(*) AS n FROM sso_sessions
        WHERE sid LIKE ${`orphan-${PREFIX}-%`} AND ended_at IS NULL`;
    return Number(row?.n ?? 0);
};

/**
 * F4: ended sessions that await redelivery (11 minutes ago, PENDING, never attempted), inserted in one statement.
 * The `sid-` prefix keeps them visible to `logoutJobs`.
 */
const endedPendingSessions = async (accountId: string, count: number): Promise<void> => {
    await prisma.$executeRaw`
        INSERT INTO sso_sessions (id, sid, client_id, subject, erp_family_id, created_at, ended_at, logout_status,
                                  logout_attempted_at)
        SELECT 'chunk-' || ${PREFIX} || '-' || g, 'sid-chunk-' || ${PREFIX} || '-' || g, ${drp.clientId}, ${accountId},
               ${FID_B}, now() AT TIME ZONE 'UTC', now() AT TIME ZONE 'UTC' - make_interval(mins => 11), 'PENDING', NULL
        FROM generate_series(1, ${count}) AS g`;
};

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

describe("the reconciler ends a session that lost its end job (AC11, AC12, AC24, AC57–AC60, AC27)", () => {
    test("AC11: an account revocation with no end job ends the open session and queues one delivery", async () => {
        const account = await newAccount();
        // BR31: a live family row, so only the account revocation time can end the session. Without one
        // the missing family cause ends it (AC58), and this test would no longer guard the revocation.
        await familyRow(account.id);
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
        // BR31: a live family row, so only the account revocation time decides. Without one the family
        // cause ends the session (AC58), which is a different case.
        await familyRow(account.id);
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

    // BR31, user decision Q3 (2026-11-24 data retention): the family's last refresh row expired a minute
    // ago and was not revoked, so the ERP session behind the SSO session is gone. AC25 of
    // 2026-11-24-auth-credential-hardening expected the session to stay open; this plan supersedes it.
    test("AC25 → AC57: a family whose rows only expired ends the session and queues one delivery", async () => {
        const account = await newAccount();
        await familyRow(account.id, { expires_at: new Date(Date.now() - MINUTE_MS) });
        const session = await sessionOf(account.id);

        const result = await reconcileSsoSessions();

        expect(result.ended).toBe(1);
        expect(await isOpen(session.sid)).toBe(false);
        expect((await logoutJobs()).map((job) => job.id)).toEqual([`sid-${session.sid}`]);
    });

    test("AC58: a family with no refresh row left ends the session and queues one delivery", async () => {
        const account = await newAccount();
        const session = await sessionOf(account.id);

        const result = await reconcileSsoSessions();

        expect(result.ended).toBe(1);
        expect(await isOpen(session.sid)).toBe(false);
        expect((await logoutJobs()).map((job) => job.id)).toEqual([`sid-${session.sid}`]);
    });

    test("AC59: a family with one live refresh row keeps the session open", async () => {
        const account = await newAccount();
        await familyRow(account.id);
        const session = await sessionOf(account.id);

        const result = await reconcileSsoSessions();

        expect(result.ended).toBe(0);
        expect(await isOpen(session.sid)).toBe(true);
        expect(await logoutJobs()).toEqual([]);
    });

    // BR9, ADR 0011: the SSO cleanup still removes an ended row after its own window, so the reconciler
    // leaves no endless row behind.
    test("AC60: the SSO cleanup removes a session ended 31 days ago", async () => {
        const account = await newAccount();
        const session = await prisma.ssoSession.create({
            data: {
                sid: `sid-${crypto.randomUUID()}`,
                client_id: drp.clientId,
                subject: account.id,
                erp_family_id: FID,
                ended_at: new Date(Date.now() - 31 * DAY_MS),
                logout_status: "SENT",
            },
        });

        const result = await cleanupSessions();

        expect(result.deleted).toBeGreaterThanOrEqual(1);
        expect(await prisma.ssoSession.findUnique({ where: { sid: session.sid } })).toBeNull();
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
        // BR31: a live family row, so only the account revocation is a cause here.
        await familyRow(account.id);
        const session = await sessionOf(account.id);
        await stampAccountRevocation(account.id);

        const [first, second] = await Promise.all([reconcileSsoSessions(), reconcileSsoSessions()]);

        expect(first.ended + second.ended).toBe(1);
        expect((await logoutJobs()).map((job) => job.id)).toEqual([`sid-${session.sid}`]);
    });

    test("AC22: a run that cannot take the lock ends as skipped and ends no session", async () => {
        const account = await newAccount();
        // BR31: a live family row, so the skipped run's "still open" answer is not explained by a missing family.
        await familyRow(account.id);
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
        // BR31: a live family row, so only the account revocation is a cause here.
        await familyRow(account.id);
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

    test("S1: a run renews its lock before each batch, so the TTL cannot lapse during the run", async () => {
        await orphanSessions(1);
        const evalSpy = spyOn(redisClient, "eval");
        spies.push(evalSpy);

        const result = await processSsoReconcileJob({ id: "renew", data: {} });

        expect(result).toEqual({ ended: 1, redelivered: 0, skipped: false });
        const scripts = evalSpy.mock.calls.map((call) => String(call[0]));
        // The renewal is a compare-and-set on this run's token, and the release follows it.
        expect(scripts.filter((script) => script.includes("pexpire")).length).toBeGreaterThanOrEqual(1);
        expect(scripts.some((script) => script.includes("del"))).toBe(true);
        expect(await redisClient.get(SSO_RECONCILE_LOCK_KEY)).toBeNull();
    });
});

// F1 of the CODE review r1 (slice C), rule T01/S22/C05: BR6b bounds one run, and the next run continues.
describe("one run is bounded and the next run continues (F1, BR6b)", () => {
    test("F1: a run ends at most RECONCILE_MAX_BATCHES x batchSize sessions, and the next run ends the rest", async () => {
        const total = RECONCILE_MAX_BATCHES + 1;
        await orphanSessions(total);
        expect(await openOrphans()).toBe(total);

        // Only the batch size is lowered for this test; production keeps RECONCILE_BATCH, and the batch count stays real.
        const first = await reconcileSsoSessions({ batchSize: 1 });
        expect(first.ended).toBe(RECONCILE_MAX_BATCHES);
        expect(await openOrphans()).toBe(total - RECONCILE_MAX_BATCHES);

        const second = await reconcileSsoSessions({ batchSize: 1 });
        expect(second.ended).toBe(total - RECONCILE_MAX_BATCHES);
        expect(await openOrphans()).toBe(0);
    });

    test("F1: the production bound is the plan's 10 batches of 1,000", () => {
        expect(RECONCILE_BATCH).toBe(1_000);
        expect(RECONCILE_MAX_BATCHES).toBe(10);
    });
});

// F2 of the CODE review r1 (slice C), rule J01/J03/S22: a run that no longer owns its lock stops before its next batch.
describe("a run that loses its lock stops before the next batch (F2)", () => {
    test("F2: a gate that is false at the start ends nothing", async () => {
        await orphanSessions(2);

        const result = await reconcileSsoSessions({ keepLock: () => false });

        expect(result).toEqual({ ended: 0, redelivered: 0 });
        expect(await openOrphans()).toBe(2);
    });

    test("F2: a gate that fails after the second batch stops before the third, and a later run finishes", async () => {
        await orphanSessions(5);
        let calls = 0;
        const result = await reconcileSsoSessions({
            batchSize: 1,
            keepLock: () => {
                calls += 1;
                return calls <= 2;
            },
        });

        expect(calls).toBe(3);
        expect(result.ended).toBe(2);
        expect(await openOrphans()).toBe(3);

        const next = await reconcileSsoSessions({ batchSize: 1 });
        expect(next.ended).toBe(3);
        expect(await openOrphans()).toBe(0);
    });

    test("F2: a gate that throws stops the run instead of failing it", async () => {
        await orphanSessions(1);

        const result = await reconcileSsoSessions({
            keepLock: () => {
                throw new Error("renewal failed");
            },
        });

        expect(result).toEqual({ ended: 0, redelivered: 0 });
        expect(await openOrphans()).toBe(1);
    });

    test("F2: a renewal that answers false stops the worker's run before its first batch", async () => {
        await orphanSessions(2);
        // The renewal answers "the lock is not ours"; the release still answers, and the test removes its own key.
        const evalSpy = spyOn(redisClient, "eval").mockImplementation(
            (async (script: string) => (String(script).includes("pexpire") ? 0 : 1)) as never,
        );
        spies.push(evalSpy);
        try {
            const result = await processSsoReconcileJob({ id: "lost", data: {} });

            expect(result).toEqual({ ended: 0, redelivered: 0, skipped: false });
            expect(await openOrphans()).toBe(2);
            expect(evalSpy.mock.calls.some((call) => String(call[0]).includes("pexpire"))).toBe(true);
        } finally {
            evalSpy.mockRestore();
            spies.splice(spies.indexOf(evalSpy), 1);
            await redisClient.del(SSO_RECONCILE_LOCK_KEY);
        }
    });

    test("F2: the release removes only this run's lock", async () => {
        await redisClient.set(SSO_RECONCILE_LOCK_KEY, "other-run", "EX", SSO_RECONCILE_LOCK_TTL_SECONDS);
        expect(await releaseSsoReconcileLock("this-run")).toBe(false);
        expect(await redisClient.get(SSO_RECONCILE_LOCK_KEY)).toBe("other-run");

        await redisClient.set(SSO_RECONCILE_LOCK_KEY, "this-run", "EX", SSO_RECONCILE_LOCK_TTL_SECONDS);
        expect(await releaseSsoReconcileLock("this-run")).toBe(true);
        expect(await redisClient.get(SSO_RECONCILE_LOCK_KEY)).toBeNull();
    });
});

// F4 of the CODE review r2 (slice C), rule J01/J03/S22: the redelivery phase is work too, so it takes the same gate.
describe("the redelivery phase takes the lock gate (F4)", () => {
    test("F4: a gate that fails after the open-session loop adds no redelivery job", async () => {
        const account = await newAccount();
        const session = await sessionOf(account.id, {
            ended_at: new Date(Date.now() - 11 * MINUTE_MS), logout_status: "PENDING", logout_attempted_at: null,
        });
        let calls = 0;
        const result = await reconcileSsoSessions({
            keepLock: () => {
                calls += 1;
                return calls <= 1;
            },
        });

        // One gate call for the batch loop, one before the redelivery statement.
        expect(calls).toBe(2);
        expect(result).toEqual({ ended: 0, redelivered: 0 });
        expect(await logoutJobs()).toEqual([]);

        // The next run, which owns the lock, delivers it.
        const next = await processSsoReconcileJob({ id: "after", data: {} });
        expect(next.redelivered).toBe(1);
        expect((await logoutJobs()).map((job) => job.id)).toEqual([`sid-${session.sid}`]);
    });

    test("F4: a gate that fails before the second enqueue chunk keeps the first chunk", async () => {
        const account = await newAccount();
        await endedPendingSessions(account.id, 101);
        let calls = 0;
        const result = await reconcileSsoSessions({
            keepLock: () => {
                calls += 1;
                return calls <= 3;
            },
        });

        // The batch loop, before the statement, the first chunk, then the second chunk refuses.
        expect(calls).toBe(4);
        expect(result).toEqual({ ended: 0, redelivered: 100 });
        expect((await logoutJobs()).length).toBe(100);
    });
});

// F3 of the CODE review r1 (slice C), rule J05: one info line per run (docs/modules/sso/flow.md: "ended n (worker log)").
describe("the run writes one log line with the counts (F3)", () => {
    test("F3: a completed run logs the ended and redelivered counts", async () => {
        await orphanSessions(1);
        const info = spyOn(logger, "info");
        info.mockClear();
        spies.push(info);

        const result = await processSsoReconcileJob({ id: "logged", data: {} });

        expect(result).toEqual({ ended: 1, redelivered: 0, skipped: false });
        const line = info.mock.calls.find((call) => String(call[0]).includes("reconcile"));
        expect(line).toBeDefined();
        // winston types `info` with one parameter, so the meta argument is read past the declared tuple.
        expect((line as unknown[] | undefined)?.[1]).toEqual({ ended: 1, redelivered: 0 });
    });

    test("F3: a skipped run logs that it skipped", async () => {
        await redisClient.set(SSO_RECONCILE_LOCK_KEY, "other-run", "EX", SSO_RECONCILE_LOCK_TTL_SECONDS);
        const info = spyOn(logger, "info");
        info.mockClear();
        spies.push(info);

        const result = await processSsoReconcileJob({ id: "skipped", data: {} });

        expect(result.skipped).toBe(true);
        expect(info.mock.calls.some((call) => /skipped/i.test(String(call[0])))).toBe(true);
        await redisClient.del(SSO_RECONCILE_LOCK_KEY);
    });
});

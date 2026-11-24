import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { decodeJwt } from "jose";
import prisma from "../../config/prisma.js";
import { lockAccountSessions } from "../../lib/account-session-lock.js";
import { RBAC_GRANT, takeLock } from "../../lib/rbac/locks.js";
import { hashPassword } from "../../lib/password.js";
import { decryptRefresh } from "../../lib/paseto.js";
import { login } from "../../modules/auth/auth.service.js";
import { exchangeCode } from "../../modules/oidc/token/token.service.js";
import { processEndSsoSessionsJob } from "../../modules/oidc/queue/sso-end.worker.js";
import { updateRolePermissions } from "../../modules/application/rbac/role/role.service.js";
import { getSsoEndQueue } from "../../queues/sso-session.queue.js";
import { cleanupRbacFixtures, createAccountFixture, createRoleFixture } from "../fixtures/rbac.js";
import { flushRedis } from "../setup.js";
import { basicAuth, cleanupOidc, createOidcClient, issueCode, oidcAccessKey, oidcKey, VERIFIER, REDIRECT_URI, type OidcClientFixture } from "./oidc.fixture.js";

// Code review be r1, F1 (D14, BR21): a Jabatan edit that removes a satellite key and a code exchange of an account of
// that Jabatan cannot leave a session that holds the old key. Either the ID token has no old key, or the BR21 job
// (created_at <= revokedAt) ends the session. A test transaction holds the account lock, so the order is the order of
// the calls.
const PREFIX = `roleexch${Date.now()}`;
const PASSWORD = "Password1!";
const ACCESS = oidcAccessKey("roleexch");
const KEY = oidcKey("roleexch", "integration:read");
const ACCOUNT_SESSION_LOCK_NAMESPACE = 7_302_001; // classid of lib/account-session-lock.ts
const WAIT_ATTEMPTS = 250;
const WAIT_STEP_MS = 20;
const device = { ip: "127.0.0.1", userAgent: "bun-test/1.0" };

let actorId = "";
let drp: OidcClientFixture;
let counter = 0;

async function newAccountOfRole(roleId: string) {
    const account = await prisma.account.create({
        data: { email: `${PREFIX}-${++counter}@example.com`, password: await hashPassword(PASSWORD), status: "ACTIVE", role_id: roleId },
    });
    const result = await login({ email: account.email, password: PASSWORD }, device);
    return { id: account.id, fid: (await decryptRefresh(result.refreshToken)).fid };
}

const newRole = (permissions: string[]) => createRoleFixture(PREFIX, `role${++counter}`, { permissions });
const removeKey = (roleId: string) => updateRolePermissions(roleId, [ACCESS], actorId);
// AC16: the Jabatan loses the app access key itself.
const removeAccessKey = (roleId: string) => updateRolePermissions(roleId, [], actorId);

const exchange = (code: string) =>
    exchangeCode(basicAuth(drp.code, drp.clientSecret), {
        grant_type: "authorization_code", code, redirect_uri: REDIRECT_URI, code_verifier: VERIFIER,
    }, "127.0.0.1");

const runEndJobs = async () => {
    for (const job of await getSsoEndQueue().getJobs(["waiting", "delayed", "active"])) await processEndSsoSessionsJob({ data: job.data });
};

const keysOf = (result: Awaited<ReturnType<typeof exchange>>): unknown[] => {
    const claim = decodeJwt(result.response.id_token)["app_permissions"];
    return Array.isArray(claim) ? claim : [];
};

const lockWaiters = async (accountId: string): Promise<number> => {
    const [row] = await prisma.$queryRaw<Array<{ waiting: number }>>`
        SELECT COUNT(*)::int AS waiting FROM pg_locks
        WHERE locktype = 'advisory' AND NOT granted
          AND database = (SELECT oid FROM pg_database WHERE datname = current_database())
          AND classid = ${ACCOUNT_SESSION_LOCK_NAMESPACE}::oid
          AND objid::bigint = (hashtext(${accountId})::bigint & 4294967295)`;
    return row?.waiting ?? 0;
};

/** Bounded wait until a backend is blocked on the account lock. It never waits on a timer alone. */
async function waitForLockWaiter(accountId: string): Promise<void> {
    for (let attempt = 0; attempt < WAIT_ATTEMPTS; attempt += 1) {
        if ((await lockWaiters(accountId)) >= 1) return;
        await Bun.sleep(WAIT_STEP_MS);
    }
    throw new Error("race setup timed out: the exchange never waited for the account lock");
}

/** Bounded wait for the holder callback. A holder that fails or ends before its callback fails the test with its own error. */
async function waitForLockTaken(lockTaken: Promise<void>, holder: Promise<void>): Promise<void> {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error("race setup timed out: the holder never took the account lock")), WAIT_ATTEMPTS * WAIT_STEP_MS);
    });
    const holderEnded = holder.then(() => { throw new Error("race setup failed: the holder ended before it took the account lock"); });
    try {
        await Promise.race([lockTaken, holderEnded, timeout]);
    } finally {
        clearTimeout(timer);
        holderEnded.catch(() => undefined);
    }
}

/** The invariant of F1: the session holds the old key only while it is live and was created after the end job's cut. */
async function expectNoLiveSessionWithOldKey(accountId: string, tokenKeys: unknown[]) {
    const sessions = await prisma.ssoSession.findMany({ where: { subject: accountId } });
    expect(sessions).toHaveLength(1);
    if (tokenKeys.includes(KEY)) expect(sessions[0]?.ended_at).not.toBeNull();
}

beforeAll(async () => {
    const actorRole = await createRoleFixture(PREFIX, "actor", { permissions: [ACCESS] });
    actorId = await createAccountFixture(PREFIX, "actor", actorRole.roleId);
});
beforeEach(async () => {
    await flushRedis();
    drp = await createOidcClient("roleexch", {}, ["integration:read"]);
});
afterEach(async () => {
    await prisma.ssoSession.deleteMany({ where: { client: { code: { startsWith: "it_oidc" } } } });
    await prisma.integrationSsoSecret.deleteMany({ where: { client: { code: { startsWith: "it_oidc" } } } });
    await prisma.integrationSsoPermission.deleteMany({ where: { client: { code: { startsWith: "it_oidc" } } } });
    await prisma.integrationClient.deleteMany({ where: { code: { startsWith: "it_oidc" } } });
});
afterAll(async () => {
    await prisma.refreshToken.deleteMany({ where: { account: { email: { startsWith: PREFIX } } } });
    await cleanupOidc(PREFIX);
    await prisma.account.deleteMany({ where: { email: { startsWith: PREFIX } } });
    await cleanupRbacFixtures(PREFIX);
});

describe("F1: a Jabatan key edit and a code exchange cannot leave a session with the old key", () => {
    test("the exchange waits for the account lock, the edit commits meanwhile: no session holds the old key", async () => {
        const role = await newRole([ACCESS, KEY]);
        const account = await newAccountOfRole(role.roleId);
        const code = await issueCode(drp.code, account.id, { fid: account.fid });
        let release!: () => void;
        const released = new Promise<void>((resolve) => { release = resolve; });
        let taken!: () => void;
        const lockTaken = new Promise<void>((resolve) => { taken = resolve; });
        const holder = prisma.$transaction(async (tx) => {
            await lockAccountSessions(tx, account.id);
            taken();
            await released;
        }, { timeout: 20_000 });
        holder.catch(() => undefined);
        await waitForLockTaken(lockTaken, holder);

        // `.then()` starts the query now; a stored promise would never reach the database.
        const exchanged = exchange(code).then((value) => value);
        exchanged.catch(() => undefined);
        try {
            await waitForLockWaiter(account.id);
            await removeKey(role.roleId);
            // Under the held lock: the old order has read the old keys and has no session yet, the new order has not read.
            await runEndJobs();
        } finally {
            release();
            await holder;
        }
        const result = await exchanged;

        await expectNoLiveSessionWithOldKey(account.id, keysOf(result));
    });

    test("the edit commits first, then the exchange: the ID token has no old key", async () => {
        const role = await newRole([ACCESS, KEY]);
        const account = await newAccountOfRole(role.roleId);
        const code = await issueCode(drp.code, account.id, { fid: account.fid });

        await removeKey(role.roleId);
        const result = await exchange(code);
        await runEndJobs();

        expect(keysOf(result)).not.toContain(KEY);
        await expectNoLiveSessionWithOldKey(account.id, keysOf(result));
    });

    test("the exchange completes first, then the edit: the end job ends the session", async () => {
        const role = await newRole([ACCESS, KEY]);
        const account = await newAccountOfRole(role.roleId);
        const code = await issueCode(drp.code, account.id, { fid: account.fid });

        const result = await exchange(code);
        await removeKey(role.roleId);
        await runEndJobs();

        expect(keysOf(result)).toContain(KEY);
        await expectNoLiveSessionWithOldKey(account.id, keysOf(result));
    });

    test("parallel runs: every outcome satisfies the invariant", async () => {
        const role = await newRole([ACCESS, KEY]);
        const accounts = await Promise.all(Array.from({ length: 12 }, () => newAccountOfRole(role.roleId)));
        const codes = await Promise.all(accounts.map((account) => issueCode(drp.code, account.id, { fid: account.fid })));

        const [results] = await Promise.all([
            Promise.all(codes.map((code) => exchange(code))),
            removeKey(role.roleId),
        ]);
        await runEndJobs();

        for (const [index, account] of accounts.entries()) await expectNoLiveSessionWithOldKey(account.id, keysOf(results[index]!));
    });
});

// AC16 (BR7): the exchange holds the account lock and RBAC_GRANT shared; a Jabatan edit holds RBAC_GRANT exclusively.
const RBAC_GRANT_OBJID = RBAC_GRANT;

/** Waits until `count` backends wait on the RBAC_GRANT advisory lock (one bigint key: classid 0). */
async function waitForRbacGrantWaiters(count: number): Promise<void> {
    for (let attempt = 0; attempt < WAIT_ATTEMPTS; attempt += 1) {
        const [row] = await prisma.$queryRaw<Array<{ waiting: number }>>`
            SELECT COUNT(*)::int AS waiting FROM pg_locks
            WHERE locktype = 'advisory' AND NOT granted
              AND database = (SELECT oid FROM pg_database WHERE datname = current_database())
              AND classid = 0 AND objid = ${RBAC_GRANT_OBJID}`;
        if ((row?.waiting ?? 0) >= count) return;
        await Bun.sleep(WAIT_STEP_MS);
    }
    throw new Error(`race setup timed out: fewer than ${count} backends wait on RBAC_GRANT`);
}

/** Holds RBAC_GRANT exclusively until `release()`. The exchange and the edit queue behind it. */
async function holdRbacGrant(): Promise<{ release: () => void; holder: Promise<void> }> {
    let release!: () => void;
    const released = new Promise<void>((resolve) => { release = resolve; });
    let taken!: () => void;
    const lockTaken = new Promise<void>((resolve) => { taken = resolve; });
    const holder = prisma.$transaction(async (tx) => {
        await takeLock(tx, RBAC_GRANT);
        taken();
        await released;
    }, { timeout: 20_000 });
    holder.catch(() => undefined);
    await waitForLockTaken(lockTaken, holder);
    return { release, holder };
}

describe("AC16: the lock order of the code exchange and the Jabatan edit", () => {
    test("the exchange holds both locks first: it commits, and the edit's end job ends its session", async () => {
        const role = await newRole([ACCESS]);
        const account = await newAccountOfRole(role.roleId);
        const code = await issueCode(drp.code, account.id, { fid: account.fid });
        const held = await holdRbacGrant();

        const exchanged = exchange(code).then((value) => value);
        exchanged.catch(() => undefined);
        await waitForRbacGrantWaiters(1);
        const edited = removeAccessKey(role.roleId);
        await waitForRbacGrantWaiters(2);
        held.release();
        await held.holder;
        const result = await exchanged;
        await edited;
        await runEndJobs();

        expect(result.response.token_type).toBe("Bearer");
        const sessions = await prisma.ssoSession.findMany({ where: { subject: account.id } });
        expect(sessions).toHaveLength(1);
        expect(sessions[0]?.ended_at).not.toBeNull();
    });

    test("the edit holds RBAC_GRANT first: the exchange waits and is refused with invalid_grant", async () => {
        const role = await newRole([ACCESS]);
        const account = await newAccountOfRole(role.roleId);
        const code = await issueCode(drp.code, account.id, { fid: account.fid });
        const held = await holdRbacGrant();

        const edited = removeAccessKey(role.roleId);
        await waitForRbacGrantWaiters(1);
        const exchanged = exchange(code).then((value) => value);
        exchanged.catch(() => undefined);
        await waitForRbacGrantWaiters(2);
        held.release();
        await held.holder;
        await edited;

        await expect(exchanged).rejects.toMatchObject({ error: "invalid_grant" });
        expect(await prisma.ssoSession.count({ where: { subject: account.id } })).toBe(0);
    });
});

import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../config/prisma.js";
import { lockAccountSessions } from "../../lib/account-session-lock.js";
import { hashPassword } from "../../lib/password.js";
import { decryptRefresh } from "../../lib/paseto.js";
import { login, logout, refresh } from "../../modules/auth/auth.service.js";
import { exchangeCode } from "../../modules/oidc/token/token.service.js";
import { processEndSsoSessionsJob } from "../../modules/oidc/queue/sso-end.worker.js";
import * as UserService from "../../modules/application/user/user.service.js";
import * as RbacAccountService from "../../modules/application/rbac/account/account.service.js";
import * as MeService from "../../modules/application/me/me.service.js";
import { getSsoEndQueue, getSsoLogoutQueue } from "../../queues/sso-session.queue.js";
import { cleanupRbacFixtures, createAccountFixture, createRoleFixture, type RoleFixture } from "../fixtures/rbac.js";
import { flushRedis } from "../setup.js";
import { basicAuth, cleanupOidc, createOidcClient, issueCode, oidcAccessKey, VERIFIER, REDIRECT_URI, type OidcClientFixture } from "./oidc.fixture.js";

// Code review be r1, b6-F1 and b5-F1/b7-F1 (D14): every writer of the refresh tokens of an account and the token
// exchange take the same transaction-scoped account lock. A test transaction holds that lock, so the order of the
// two calls is the order in which they queued; the calls cannot interleave.
const PREFIX = `sesslock${Date.now()}`;
const device = { ip: "127.0.0.1", userAgent: "bun-test/1.0" };
const PASSWORD = "Password1!";
const STEP_MS = 250;

let regular: RoleFixture;
let other: RoleFixture;
let actorId = "";
let drp: OidcClientFixture;
let counter = 0;

async function newAccount() {
    const account = await prisma.account.create({
        data: { email: `${PREFIX}-${++counter}@example.com`, password: await hashPassword(PASSWORD), status: "ACTIVE", role_id: regular.roleId },
    });
    return account;
}

async function newSession(accountId: string, email: string) {
    const result = await login({ email, password: PASSWORD }, device);
    return { ...result, fid: (await decryptRefresh(result.refreshToken)).fid, accountId };
}

const liveTokens = (accountId: string) => prisma.refreshToken.count({ where: { account_id: accountId, revoked_at: null } });
const liveSessions = (subject: string) => prisma.ssoSession.count({ where: { subject, ended_at: null } });

/** Holds the account lock, starts the calls in order, and reports which were still waiting when the lock was released. */
async function runBehindAccountLock(accountId: string, calls: Array<() => Promise<unknown>>) {
    const settled: boolean[] = calls.map(() => false);
    const started: Array<Promise<PromiseSettledResult<unknown>>> = [];
    let pending: boolean[] = [];
    await prisma.$transaction(async (tx) => {
        await lockAccountSessions(tx, accountId);
        for (const [index, call] of calls.entries()) {
            started.push(call().then(
                (value) => ({ status: "fulfilled", value }) as const,
                (reason: unknown) => ({ status: "rejected", reason }) as const,
            ).finally(() => { settled[index] = true; }));
            await Bun.sleep(STEP_MS);
        }
        pending = settled.map((done) => !done);
    });
    return { pending, results: await Promise.all(started) };
}

const runEndJobs = async () => {
    for (const job of await getSsoEndQueue().getJobs(["waiting", "delayed", "active"])) await processEndSsoSessionsJob({ data: job.data });
};

beforeAll(async () => {
    regular = await createRoleFixture(PREFIX, "regular", { permissions: ["supplier:read", oidcAccessKey("lockdrp")] });
    other = await createRoleFixture(PREFIX, "other", { permissions: ["supplier:read"] });
    actorId = await createAccountFixture(PREFIX, "actor", regular.roleId);
});
beforeEach(async () => {
    await flushRedis();
    drp = await createOidcClient("lockdrp");
});
afterEach(async () => {
    await prisma.ssoSession.deleteMany({ where: { client: { code: { startsWith: "it_oidc" } } } });
    await prisma.integrationSsoSecret.deleteMany({ where: { client: { code: { startsWith: "it_oidc" } } } });
    await prisma.integrationClient.deleteMany({ where: { code: { startsWith: "it_oidc" } } });
});
afterAll(async () => {
    await prisma.refreshToken.deleteMany({ where: { account: { email: { startsWith: PREFIX } } } });
    await cleanupOidc(PREFIX);
    await prisma.account.deleteMany({ where: { email: { startsWith: PREFIX } } });
    await cleanupRbacFixtures(PREFIX);
});

describe("b6-F1: refresh and logout of one token cannot interleave", () => {
    test("refresh first, then logout: both wait for the lock, and no token of the family is live after the logout", async () => {
        const account = await newAccount();
        const session = await newSession(account.id, account.email);

        const { pending, results } = await runBehindAccountLock(account.id, [
            () => refresh(session.refreshToken, device),
            () => logout(session.refreshToken),
        ]);

        expect(pending).toEqual([true, true]);
        expect(results.map((result) => result.status)).toEqual(["fulfilled", "fulfilled"]);
        expect(await liveTokens(account.id)).toBe(0);
    });

    test("logout first, then refresh: the refresh is refused and no token of the family is live", async () => {
        const account = await newAccount();
        const session = await newSession(account.id, account.email);

        const { pending, results } = await runBehindAccountLock(account.id, [
            () => logout(session.refreshToken),
            () => refresh(session.refreshToken, device),
        ]);

        expect(pending).toEqual([true, true]);
        expect(results.map((result) => result.status)).toEqual(["fulfilled", "rejected"]);
        expect(await liveTokens(account.id)).toBe(0);
    });

    test("a logout with a token that was already rotated at the start still changes nothing", async () => {
        const account = await newAccount();
        const session = await newSession(account.id, account.email);
        const next = await refresh(session.refreshToken, device);

        await logout(session.refreshToken);

        expect(await liveTokens(account.id)).toBe(1);
        await expect(refresh(next.refreshToken, device)).resolves.toBeDefined();
    });
});

describe("every revocation by account waits for the account lock", () => {
    const writers: Array<[string, (accountId: string) => Promise<unknown>]> = [
        ["suspend", (id) => UserService.changeStatus(id, { status: "SUSPENDED" }, actorId)],
        ["role change (user)", (id) => UserService.changeRole(id, { role_id: other.roleId }, actorId)],
        ["password reset", (id) => UserService.resetPassword(id, "NewPassword1!", actorId)],
        ["role assignment (rbac)", (id) => RbacAccountService.assignRole(id, other.roleId, actorId)],
        ["own password change", (id) => MeService.changePassword(id, { current_password: PASSWORD, new_password: "AnotherPass2!" })],
    ];

    test.each(writers)("%s waits, then leaves no live refresh token even when a refresh ran first", async (_name, writer) => {
        const account = await newAccount();
        const session = await newSession(account.id, account.email);

        const { pending, results } = await runBehindAccountLock(account.id, [
            () => refresh(session.refreshToken, device),
            () => writer(account.id),
        ]);

        expect(pending).toEqual([true, true]);
        expect(results[1]).toMatchObject({ status: "fulfilled" });
        expect(await liveTokens(account.id)).toBe(0);
    });
});

describe("b5-F1/b7-F1: the token exchange and a revocation of its family cannot interleave", () => {
    const exchange = (code: string) =>
        exchangeCode(basicAuth(drp.code, drp.clientSecret), {
            grant_type: "authorization_code", code, redirect_uri: REDIRECT_URI, code_verifier: VERIFIER,
        }, "127.0.0.1");

    test("exchange first, then logout: the session exists and the end job ends it", async () => {
        const account = await newAccount();
        const session = await newSession(account.id, account.email);
        const code = await issueCode(drp.code, account.id, { fid: session.fid });

        const { pending, results } = await runBehindAccountLock(account.id, [
            () => exchange(code),
            () => logout(session.refreshToken),
        ]);
        await runEndJobs();

        expect(pending).toEqual([true, true]);
        expect(results[0]?.status).toBe("fulfilled");
        expect(await prisma.ssoSession.count({ where: { subject: account.id } })).toBe(1);
        expect(await liveSessions(account.id)).toBe(0);
        expect(await liveTokens(account.id)).toBe(0);
    });

    test("logout first, then exchange: the exchange is refused and no session is created", async () => {
        const account = await newAccount();
        const session = await newSession(account.id, account.email);
        const code = await issueCode(drp.code, account.id, { fid: session.fid });

        const { pending, results } = await runBehindAccountLock(account.id, [
            () => logout(session.refreshToken),
            () => exchange(code),
        ]);
        await runEndJobs();

        expect(pending).toEqual([true, true]);
        expect(results[1]).toMatchObject({ status: "rejected", reason: { error: "invalid_grant" } });
        expect(await prisma.ssoSession.count({ where: { subject: account.id } })).toBe(0);
        expect(await liveSessions(account.id)).toBe(0);
    });

    test("exchange first, then an account-wide revocation: no live session after the end job", async () => {
        const account = await newAccount();
        const session = await newSession(account.id, account.email);
        const code = await issueCode(drp.code, account.id, { fid: session.fid });

        const { pending } = await runBehindAccountLock(account.id, [
            () => exchange(code),
            () => UserService.resetPassword(account.id, "NewPassword1!", actorId),
        ]);
        await runEndJobs();

        expect(pending).toEqual([true, true]);
        expect(await liveSessions(account.id)).toBe(0);
        expect(await liveTokens(account.id)).toBe(0);
    });

    test("an account-wide revocation first, then the exchange: refused, no session", async () => {
        const account = await newAccount();
        const session = await newSession(account.id, account.email);
        const code = await issueCode(drp.code, account.id, { fid: session.fid });

        const { pending, results } = await runBehindAccountLock(account.id, [
            () => UserService.resetPassword(account.id, "NewPassword1!", actorId),
            () => exchange(code),
        ]);

        expect(pending).toEqual([true, true]);
        expect(results[1]).toMatchObject({ status: "rejected", reason: { error: "invalid_grant" } });
        expect(await prisma.ssoSession.count({ where: { subject: account.id } })).toBe(0);
    });
});

describe("W-F1: a replayed code and the first exchange cannot interleave", () => {
    const exchange = (code: string) =>
        exchangeCode(basicAuth(drp.code, drp.clientSecret), {
            grant_type: "authorization_code", code, redirect_uri: REDIRECT_URI, code_verifier: VERIFIER,
        }, "127.0.0.1");
    const settle = (work: Promise<unknown>) => work.then(
        (value) => ({ status: "fulfilled", value }) as const,
        (reason: unknown) => ({ status: "rejected", reason }) as const,
    );

    test("a replay that arrives while the first exchange waits for the lock ends the session that the first exchange creates", async () => {
        const account = await newAccount();
        const session = await newSession(account.id, account.email);
        const code = await issueCode(drp.code, account.id, { fid: session.fid });
        let first: Promise<PromiseSettledResult<unknown>> | undefined;
        let replay: Promise<PromiseSettledResult<unknown>> | undefined;
        const done = [false, false];

        await prisma.$transaction(async (tx) => {
            await lockAccountSessions(tx, account.id);
            // The first exchange has consumed the code and waits for the lock; its session does not exist yet.
            first = settle(exchange(code)).finally(() => { done[0] = true; });
            await Bun.sleep(STEP_MS);
            replay = settle(exchange(code)).finally(() => { done[1] = true; });
            await Bun.sleep(STEP_MS);
            expect(done).toEqual([false, false]);
            expect(await prisma.ssoSession.count({ where: { subject: account.id } })).toBe(0);
        });
        const [firstResult, replayResult] = await Promise.all([first, replay]);

        expect(firstResult).toMatchObject({ status: "fulfilled" });
        expect(replayResult).toMatchObject({ status: "rejected", reason: { error: "invalid_grant" } });
        const created = await prisma.ssoSession.findFirstOrThrow({ where: { subject: account.id } });
        expect(created.ended_at).not.toBeNull();
        expect(created.logout_status).toBe("PENDING");
        expect((await getSsoLogoutQueue().getJob(`sid-${created.sid}`))?.data).toEqual({ sid: created.sid });
    });

    test("a replay long after the first exchange still ends its session and queues the logout", async () => {
        const account = await newAccount();
        const session = await newSession(account.id, account.email);
        const code = await issueCode(drp.code, account.id, { fid: session.fid });
        await exchange(code);

        await expect(exchange(code)).rejects.toMatchObject({ error: "invalid_grant" });

        const created = await prisma.ssoSession.findFirstOrThrow({ where: { subject: account.id } });
        expect(created.ended_at).not.toBeNull();
        expect(await getSsoLogoutQueue().getJob(`sid-${created.sid}`)).toBeDefined();
    });
});

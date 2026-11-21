import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import app from "../../app.js";
import prisma from "../../config/prisma.js";
import { lockAccountSessions } from "../../lib/account-session-lock.js";
import { hashPassword } from "../../lib/password.js";
import { decryptRefresh } from "../../lib/paseto.js";
import { login, refresh } from "../../modules/auth/auth.service.js";
import { getSsoEndQueue } from "../../queues/sso-session.queue.js";
import { cleanupRbacFixtures, createRoleFixture, type RoleFixture } from "../fixtures/rbac.js";
import { flushRedis } from "../setup.js";
import { cleanupOidc, createOidcClient, oidcAccessKey, signIdTokenHint, type OidcClientFixture } from "./oidc.fixture.js";

// D14 for the logout endpoint: it takes the account lock like every other revocation, so a refresh of the same family
// that runs in parallel cannot leave a live token behind.
const PREFIX = `logoutrace${Date.now()}`;
const device = { ip: "127.0.0.1", userAgent: "bun-test/1.0" };
const PASSWORD = "Password1!";
const STEP_MS = 250;
const DRP_URI = "https://drp.example.test/logged-out";

let regular: RoleFixture;
let drp: OidcClientFixture;
let counter = 0;

async function newSession() {
    counter += 1;
    const account = await prisma.account.create({
        data: { email: `${PREFIX}-${counter}@example.com`, password: await hashPassword(PASSWORD), status: "ACTIVE", role_id: regular.roleId },
    });
    const result = await login({ email: account.email, password: PASSWORD }, device);
    const fid = (await decryptRefresh(result.refreshToken)).fid;
    const sid = `sid-${PREFIX}-${counter}`;
    await prisma.ssoSession.create({ data: { sid, client_id: drp.clientId, subject: account.id, erp_family_id: fid } });
    return { account, refreshToken: result.refreshToken, fid, sid };
}

const liveTokens = (accountId: string) => prisma.refreshToken.count({ where: { account_id: accountId, revoked_at: null } });

const logoutOf = async (accountId: string, sid: string) =>
    app.request(
        `/api/oidc/logout?${new URLSearchParams({ id_token_hint: await signIdTokenHint({ sub: accountId, sid, aud: drp.code }), post_logout_redirect_uri: DRP_URI })}`,
        { redirect: "manual" },
    );

async function runBehindAccountLock(accountId: string, calls: Array<() => Promise<unknown>>) {
    const settled = calls.map(() => false);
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

beforeAll(async () => {
    regular = await createRoleFixture(PREFIX, "regular", { permissions: ["supplier:read", oidcAccessKey("logoutrace")] });
});
beforeEach(async () => {
    await flushRedis();
    drp = await createOidcClient("logoutrace");
});
afterEach(async () => {
    await prisma.ssoSession.deleteMany({ where: { client: { code: { startsWith: "it_oidc" } } } });
    await prisma.integrationSsoSecret.deleteMany({ where: { client: { code: { startsWith: "it_oidc" } } } });
    await prisma.integrationClient.deleteMany({ where: { code: { startsWith: "it_oidc" } } });
});
afterAll(async () => {
    await prisma.refreshToken.deleteMany({ where: { account: { email: { startsWith: PREFIX } } } });
    await prisma.loggingActivity.deleteMany({ where: { email: { startsWith: PREFIX } } });
    await cleanupOidc(PREFIX);
    await prisma.account.deleteMany({ where: { email: { startsWith: PREFIX } } });
    await cleanupRbacFixtures(PREFIX);
});

describe("D14: the logout endpoint and a refresh of the same family", () => {
    test("refresh first, then logout: both wait for the lock, and no token of the family is live after the logout", async () => {
        const session = await newSession();

        const { pending, results } = await runBehindAccountLock(session.account.id, [
            () => refresh(session.refreshToken, device),
            () => logoutOf(session.account.id, session.sid),
        ]);

        expect(pending).toEqual([true, true]);
        expect(results.map((result) => result.status)).toEqual(["fulfilled", "fulfilled"]);
        expect(await liveTokens(session.account.id)).toBe(0);
        expect((await getSsoEndQueue().getJob(`fid-${session.fid}`))?.data).toEqual({ kind: "family", fid: session.fid });
    });

    test("logout first, then refresh: the refresh is refused and no token of the family is live", async () => {
        const session = await newSession();

        const { pending, results } = await runBehindAccountLock(session.account.id, [
            () => logoutOf(session.account.id, session.sid),
            () => refresh(session.refreshToken, device),
        ]);

        expect(pending).toEqual([true, true]);
        expect(results.map((result) => result.status)).toEqual(["fulfilled", "rejected"]);
        expect(await liveTokens(session.account.id)).toBe(0);
    });

    test("two parallel logouts of one sid give one end job and one activity row", async () => {
        const session = await newSession();

        const [a, b] = await Promise.all([logoutOf(session.account.id, session.sid), logoutOf(session.account.id, session.sid)]);

        expect([a.status, b.status]).toEqual([302, 302]);
        expect(await liveTokens(session.account.id)).toBe(0);
        expect(await prisma.loggingActivity.count({ where: { email: session.account.email, activity: "LOGOUT" } })).toBe(1);
    });
});

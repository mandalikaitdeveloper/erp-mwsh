import { createHash } from "node:crypto";
import { afterAll, afterEach, beforeAll, describe, expect, spyOn, test } from "bun:test";
import app from "../../app.js";
import prisma from "../../config/prisma.js";
import { redisClient } from "../../config/redis.js";
import { lockAccountSessions } from "../../lib/account-session-lock.js";
import { hashPassword } from "../../lib/password.js";
import { decryptAccess, decryptRefresh, encryptAccess } from "../../lib/paseto.js";
import { REVOCATION_TTL_SEC, isAccessRevoked, revokeAccountAccess, revokeFamilyAccess } from "../../lib/auth-revocation.js";
import { cleanupRbacFixtures, createAccountFixture, createRoleFixture, type RoleFixture } from "../fixtures/rbac.js";
import { FID, cleanupOidc, createOidcAccount, createOidcClient, signIdTokenHint } from "../oidc/oidc.fixture.js";
import { ACT_AS_SESSION_MAX_MS } from "../../lib/rbac/act-as-session.js";
import { TEST_SUPERADMIN_ID } from "../setup.js";

// Issue #387: an access token ends at once when its refresh-token family or its account is revoked.
const PREFIX = `accrev${Date.now()}`;
const PASSWORD = "Password1!";
const json = { "Content-Type": "application/json" };
let counter = 0;
let roleA: RoleFixture;
let roleB: RoleFixture;
let superToken: string;

beforeAll(async () => {
    roleA = await createRoleFixture(PREFIX, "a", { permissions: ["supplier:read"] });
    roleB = await createRoleFixture(PREFIX, "b", { permissions: ["supplier:read"] });
    superToken = await encryptAccess({ sub: TEST_SUPERADMIN_ID, role: "superadmin", perms: [], is_system: true, email: "superadmin@test.local" });
});
afterEach(() => {
    spies.forEach((spy) => spy.mockRestore());
    spies.length = 0;
});
afterAll(async () => {
    await cleanupRbacFixtures(PREFIX);
    await cleanupOidc(PREFIX);
});
const spies: Array<{ mockRestore: () => void }> = [];

async function newAccount(roleId = roleA.roleId) {
    counter += 1;
    const id = await createAccountFixture(PREFIX, `u${counter}`, roleId);
    const email = `${PREFIX}-u${counter}@test.local`;
    await prisma.account.update({ where: { id }, data: { password: await hashPassword(PASSWORD), status: "ACTIVE" } });
    return { id, email };
}
const post = (path: string, body: object, headers: Record<string, string> = {}) =>
    app.request(`/api/auth${path}`, { method: "POST", headers: { ...json, ...headers }, body: JSON.stringify(body) });
async function login(email: string) {
    const res = await post("/login", { email, password: PASSWORD });
    expect(res.status).toBe(200);
    const { data } = (await res.json()) as { data: { accessToken: string } };
    const refreshToken = /REFRESH-TOKEN=([^;]+)/.exec(res.headers.get("set-cookie") ?? "")?.[1] ?? "";
    return { accessToken: data.accessToken, refreshToken };
}
const protectedCall = (token: string) => app.request("/api/app/me", { headers: { Authorization: `Bearer ${token}` } });

describe("access token revocation (#387)", () => {
    test("200 before and 401 at once after POST /api/auth/logout", async () => {
        const { email } = await newAccount();
        const session = await login(email);
        expect((await protectedCall(session.accessToken)).status).toBe(200);

        expect((await post("/logout", { refreshToken: session.refreshToken })).status).toBe(200);

        expect((await protectedCall(session.accessToken)).status).toBe(401);
    });

    test("another family of the same account keeps working after the first family logs out", async () => {
        const { email } = await newAccount();
        const first = await login(email);
        const second = await login(email);

        await post("/logout", { refreshToken: first.refreshToken });

        expect((await protectedCall(first.accessToken)).status).toBe(401);
        expect((await protectedCall(second.accessToken)).status).toBe(200);
    });

    test("refresh token reuse detection ends the access tokens of that family", async () => {
        const { email } = await newAccount();
        const session = await login(email);
        const cookie = (token: string) => ({ Cookie: `REFRESH-TOKEN=${token}` });
        expect((await post("/refresh", {}, cookie(session.refreshToken))).status).toBe(200);

        expect((await post("/refresh", {}, cookie(session.refreshToken))).status).toBe(401);

        expect((await protectedCall(session.accessToken)).status).toBe(401);
        expect(await redisClient.exists(`auth:revoked:family:${(await decryptRefresh(session.refreshToken)).fid}`)).toBe(1);
    });

    test("a role change through the RBAC account route ends the earlier tokens; a new login works", async () => {
        const { id, email } = await newAccount();
        const session = await login(email);
        expect((await protectedCall(session.accessToken)).status).toBe(200);

        const res = await app.request(`/api/app/rbac/accounts/${id}/role`, {
            method: "PATCH", headers: { Authorization: `Bearer ${superToken}`, ...json }, body: JSON.stringify({ role_id: roleB.roleId }),
        });
        expect(res.status).toBe(200);

        expect((await protectedCall(session.accessToken)).status).toBe(401);
        const fresh = await login(email);
        expect((await protectedCall(fresh.accessToken)).status).toBe(200);
    });

    test("a password change of the account ends the earlier tokens", async () => {
        const { email } = await newAccount();
        const session = await login(email);

        const res = await app.request("/api/app/me/password", {
            method: "PATCH", headers: { Authorization: `Bearer ${session.accessToken}`, ...json },
            body: JSON.stringify({ current_password: PASSWORD, new_password: "NewPassword2!", confirm_password: "NewPassword2!" }),
        });
        expect([200, 204]).toContain(res.status);

        expect((await protectedCall(session.accessToken)).status).toBe(401);
    });

    test("OIDC logout ends the access tokens of the session family", async () => {
        const client = await createOidcClient("rev");
        const account = await createOidcAccount(PREFIX, "oidc");
        await prisma.ssoSession.create({ data: { sid: `${PREFIX}-sid`, client_id: client.clientId, subject: account.id, erp_family_id: FID } });
        const token = await encryptAccess({ sub: account.id, role: `${PREFIX}-oidc`, perms: [], is_system: false, email: account.email, fid: FID });
        expect((await protectedCall(token)).status).toBe(200);

        const hint = await signIdTokenHint({ sub: account.id, sid: `${PREFIX}-sid`, aud: client.code });
        const res = await app.request(`/api/oidc/logout?${new URLSearchParams({ id_token_hint: hint })}`, { redirect: "manual" });
        expect(res.status).toBe(302);

        expect((await protectedCall(token)).status).toBe(401);
        await prisma.ssoSession.deleteMany({ where: { sid: `${PREFIX}-sid` } });
        await prisma.integrationSsoSecret.deleteMany({ where: { client_id: client.clientId } });
        await prisma.integrationClient.deleteMany({ where: { id: client.clientId } });
    });

    test("a token issued after the account revocation stays valid; an older one ends", async () => {
        const { id, email } = await newAccount();
        const older = await encryptAccess({ sub: id, role: "a", perms: [], is_system: false, email });
        await Bun.sleep(5);
        await revokeAccountAccess(id, Date.now());
        await Bun.sleep(5);
        const newer = await encryptAccess({ sub: id, role: "a", perms: [], is_system: false, email });

        expect((await protectedCall(older)).status).toBe(401);
        expect((await protectedCall(newer)).status).toBe(200);
    });

    test("a token without fid is checked by account only", async () => {
        const { id, email } = await newAccount();
        await revokeFamilyAccess("some-other-family");
        const token = await encryptAccess({ sub: id, role: "a", perms: [], is_system: false, email });
        expect((await protectedCall(token)).status).toBe(200);
    });

    test("the account entry never goes down when an older revocation writes late", async () => {
        const { id } = await newAccount();
        await revokeAccountAccess(id, 2_000_000_000_000);
        await revokeAccountAccess(id, 1_000_000_000_000);
        expect(Number(await redisClient.get(`auth:revoked:account:${id}`))).toBe(2_000_000_000_000);
        expect(await isAccessRevoked({ accountId: id, issuedAt: new Date(1_500_000_000_000).toISOString() })).toBe(true);
    });

    test("a Redis error during the check refuses the request (fail closed)", async () => {
        const { email } = await newAccount();
        const session = await login(email);
        spies.push(spyOn(redisClient, "mget").mockRejectedValue(new Error("redis down")));

        const res = await protectedCall(session.accessToken);

        expect(res.status).toBe(503);
    });

    test("a logout retry after a failed Redis write writes the family entry and ends the access token (r4-f1-F1)", async () => {
        const { email } = await newAccount();
        const session = await login(email);
        const { fid } = await decryptRefresh(session.refreshToken);
        const failing = spyOn(redisClient, "eval").mockRejectedValue(new Error("redis down"));
        expect((await post("/logout", { refreshToken: session.refreshToken })).status).toBe(503);
        failing.mockRestore();
        expect(await redisClient.exists(`auth:revoked:family:${fid}`)).toBe(0);
        expect((await protectedCall(session.accessToken)).status).toBe(200);

        const retry = await post("/logout", { refreshToken: session.refreshToken });

        expect(retry.status).toBe(200);
        expect(await redisClient.exists(`auth:revoked:family:${fid}`)).toBe(1);
        expect((await protectedCall(session.accessToken)).status).toBe(401);
    });

    test("a logout retry writes no second LOGOUT activity entry (r4-f1-F1)", async () => {
        const { email } = await newAccount();
        const session = await login(email);
        const count = () => prisma.loggingActivity.count({ where: { email, activity: "LOGOUT" } });
        await post("/logout", { refreshToken: session.refreshToken });
        const before = await count();

        await post("/logout", { refreshToken: session.refreshToken });

        expect(await count()).toBe(before);
    });

    test("a logout never writes the family entry of a family the token does not belong to (r4-f1-F1)", async () => {
        const first = await newAccount();
        const second = await newAccount();
        const a = await login(first.email);
        const b = await login(second.email);
        await post("/logout", { refreshToken: a.refreshToken });
        const { fid: fidB } = await decryptRefresh(b.refreshToken);

        await post("/logout", { refreshToken: a.refreshToken });

        expect(await redisClient.exists(`auth:revoked:family:${fidB}`)).toBe(0);
        expect((await protectedCall(b.accessToken)).status).toBe(200);
    });

    test("every revocation key outlives the longest access token, act-as included (r4-f1-F2)", async () => {
        const { id } = await newAccount();
        const fid = `${PREFIX}-ttl-family`;
        await revokeFamilyAccess(fid);
        await revokeAccountAccess(id, Date.now());

        const familyTtl = await redisClient.ttl(`auth:revoked:family:${fid}`);
        const accountTtl = await redisClient.ttl(`auth:revoked:account:${id}`);

        const actAsSec = ACT_AS_SESSION_MAX_MS / 1000;
        expect(REVOCATION_TTL_SEC).toBeGreaterThan(actAsSec);
        expect(familyTtl).toBeGreaterThan(actAsSec);
        expect(accountTtl).toBeGreaterThan(actAsSec);
    });

    test("a Redis error during the revocation write fails the logout request", async () => {
        const { email } = await newAccount();
        const session = await login(email);
        spies.push(spyOn(redisClient, "eval").mockRejectedValue(new Error("redis down")));

        const res = await post("/logout", { refreshToken: session.refreshToken });

        expect(res.status).toBe(503);
        expect(await prisma.refreshToken.count({ where: { account: { email }, revoked_at: null } })).toBe(0);
    });

    // D14, L168: the revocation time and the token issue time are both taken under the account session lock.
    describe("ordering under the account session lock", () => {
        // The route tests log in from 127.0.0.1; these tests add logins, so they reset that IP counter for later files.
        afterAll(async () => {
            await redisClient.del(`login_attempts:ip:${createHash("sha256").update("127.0.0.1").digest("hex")}`);
        });
        // Holds the account session lock until `release()`. The callers queue behind it.
        async function holdLock(accountId: string) {
            let release!: () => void;
            const gate = new Promise<void>((resolve) => { release = resolve; });
            let locked!: () => void;
            const ready = new Promise<void>((resolve) => { locked = resolve; });
            const held = prisma.$transaction(async (tx) => {
                await lockAccountSessions(tx, accountId);
                locked();
                await gate;
            }, { timeout: 30_000 });
            await ready;
            return { release, done: held };
        }
        // Waits until `count` requests queue on the advisory lock of the account (pg_locks, not granted).
        // The classid is ACCOUNT_SESSION_LOCK_NAMESPACE of lib/account-session-lock.ts. Postgres grants waiters in order.
        async function waitForLockWaiters(accountId: string, count: number) {
            for (let attempt = 0; attempt < 200; attempt += 1) {
                const rows = await prisma.$queryRaw<Array<{ waiting: bigint }>>`
                    SELECT count(*) AS waiting FROM pg_locks
                    WHERE locktype = 'advisory' AND NOT granted AND classid = 7302001
                      AND objid::bigint = (hashtext(${accountId}) & x'7fffffff'::int)::bigint + CASE WHEN hashtext(${accountId}) < 0 THEN 2147483648 ELSE 0 END`;
                if (Number(rows[0]?.waiting ?? 0) >= count) return;
                await Bun.sleep(25);
            }
            throw new Error(`Fewer than ${count} requests wait on the account session lock`);
        }
        const changeRole = (id: string, roleId: string) =>
            app.request(`/api/app/rbac/accounts/${id}/role`, {
                method: "PATCH", headers: { Authorization: `Bearer ${superToken}`, ...json }, body: JSON.stringify({ role_id: roleId }),
            });

        test("a refresh that read the old Role before a waiting role change gets a token that ends with the role change", async () => {
            const { id, email } = await newAccount(roleA.roleId);
            const session = await login(email);
            const lock = await holdLock(id);

            const refreshing = post("/refresh", {}, { Cookie: `REFRESH-TOKEN=${session.refreshToken}` });
            await waitForLockWaiters(id, 1);
            const changing = changeRole(id, roleB.roleId);
            await waitForLockWaiters(id, 2);
            lock.release();
            await lock.done;
            const refreshed = await refreshing;
            const changed = await changing;

            expect(refreshed.status).toBe(200);
            expect(changed.status).toBe(200);
            const { data } = (await refreshed.json()) as { data: { accessToken: string } };
            expect((await decryptAccess(data.accessToken)).role).toBe(`${PREFIX}-a`);
            expect((await protectedCall(data.accessToken)).status).toBe(401);
            const fresh = await login(email);
            expect((await protectedCall(fresh.accessToken)).status).toBe(200);
            const claims = await decryptAccess(fresh.accessToken);
            expect(claims.role).toBe(`${PREFIX}-b`);
        });

        test("a logout retry with a token rotated by a refresh that won the lock writes the family entry (r5-g1-F1)", async () => {
            const { id, email } = await newAccount();
            const session = await login(email);
            const { fid } = await decryptRefresh(session.refreshToken);
            const lock = await holdLock(id);

            // The refresh queues first and wins the lock; the logout read R1 as current before it queued.
            const refreshing = post("/refresh", {}, { Cookie: `REFRESH-TOKEN=${session.refreshToken}` });
            await waitForLockWaiters(id, 1);
            const failing = spyOn(redisClient, "eval").mockRejectedValue(new Error("redis down"));
            const loggingOut = post("/logout", { refreshToken: session.refreshToken });
            await waitForLockWaiters(id, 2);
            lock.release();
            await lock.done;
            const refreshed = await refreshing;
            const firstLogout = await loggingOut;
            failing.mockRestore();

            expect(refreshed.status).toBe(200);
            expect(firstLogout.status).toBe(503);
            const { data } = (await refreshed.json()) as { data: { accessToken: string } };
            expect(await redisClient.exists(`auth:revoked:family:${fid}`)).toBe(0);
            expect((await protectedCall(data.accessToken)).status).toBe(200);
            expect(await prisma.refreshToken.count({ where: { family_id: fid, revoked_at: null } })).toBe(0);

            const retry = await post("/logout", { refreshToken: session.refreshToken });

            expect(retry.status).toBe(200);
            expect(await redisClient.exists(`auth:revoked:family:${fid}`)).toBe(1);
            expect((await protectedCall(data.accessToken)).status).toBe(401);
        });

        test("a logout with a stale rotated token of a live family changes nothing (r5-g1-F1)", async () => {
            const { email } = await newAccount();
            const session = await login(email);
            const { fid } = await decryptRefresh(session.refreshToken);
            const refreshed = await post("/refresh", {}, { Cookie: `REFRESH-TOKEN=${session.refreshToken}` });
            const { data } = (await refreshed.json()) as { data: { accessToken: string } };
            const count = () => prisma.loggingActivity.count({ where: { email, activity: "LOGOUT" } });
            const before = await count();

            const res = await post("/logout", { refreshToken: session.refreshToken });

            expect(res.status).toBe(200);
            expect(await redisClient.exists(`auth:revoked:family:${fid}`)).toBe(0);
            expect(await prisma.refreshToken.count({ where: { family_id: fid, revoked_at: null } })).toBe(1);
            expect((await protectedCall(data.accessToken)).status).toBe(200);
            expect(await count()).toBe(before);
        });

        test("a login that read the old Role before a waiting role change gets a token that ends with the role change", async () => {
            const { id, email } = await newAccount(roleA.roleId);
            const lock = await holdLock(id);

            const loggingIn = post("/login", { email, password: PASSWORD });
            await waitForLockWaiters(id, 1);
            const changing = changeRole(id, roleB.roleId);
            await waitForLockWaiters(id, 2);
            lock.release();
            await lock.done;
            const loggedIn = await loggingIn;
            const changed = await changing;

            expect(loggedIn.status).toBe(200);
            expect(changed.status).toBe(200);
            const { data } = (await loggedIn.json()) as { data: { accessToken: string } };
            expect((await decryptAccess(data.accessToken)).role).toBe(`${PREFIX}-a`);
            expect((await protectedCall(data.accessToken)).status).toBe(401);
            const fresh = await login(email);
            expect((await protectedCall(fresh.accessToken)).status).toBe(200);
            expect((await decryptAccess(fresh.accessToken)).role).toBe(`${PREFIX}-b`);
        });
    });
});

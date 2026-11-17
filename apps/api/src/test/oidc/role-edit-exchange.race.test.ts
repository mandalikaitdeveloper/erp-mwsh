import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { decodeJwt } from "jose";
import prisma from "../../config/prisma.js";
import { lockAccountSessions } from "../../lib/account-session-lock.js";
import { hashPassword } from "../../lib/password.js";
import { decryptRefresh } from "../../lib/paseto.js";
import { login } from "../../modules/auth/auth.service.js";
import { exchangeCode } from "../../modules/oidc/token/token.service.js";
import { processEndSsoSessionsJob } from "../../modules/oidc/queue/sso-end.worker.js";
import { updateRolePermissions } from "../../modules/application/rbac/role/role.service.js";
import { getSsoEndQueue } from "../../queues/sso-session.queue.js";
import { cleanupRbacFixtures, createAccountFixture, createRoleFixture } from "../fixtures/rbac.js";
import { flushRedis } from "../setup.js";
import { basicAuth, cleanupOidc, createOidcClient, issueCode, VERIFIER, REDIRECT_URI, type OidcClientFixture } from "./oidc.fixture.js";

// Code review be r1, F1 (D14, BR21): a Jabatan edit that removes a satellite key and a code exchange of an account of
// that Jabatan cannot leave a session that holds the old key. Either the ID token has no old key, or the BR21 job
// (created_at <= revokedAt) ends the session. A test transaction holds the account lock, so the order is the order of
// the calls.
const PREFIX = `roleexch${Date.now()}`;
const PASSWORD = "Password1!";
const KEY = "drp:integration:read";
const STEP_MS = 250;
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
const removeKey = (roleId: string) => updateRolePermissions(roleId, ["sso:drp:access"], actorId);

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

/** The invariant of F1: the session holds the old key only while it is live and was created after the end job's cut. */
async function expectNoLiveSessionWithOldKey(accountId: string, tokenKeys: unknown[]) {
    const sessions = await prisma.ssoSession.findMany({ where: { subject: accountId } });
    expect(sessions).toHaveLength(1);
    if (tokenKeys.includes(KEY)) expect(sessions[0]?.ended_at).not.toBeNull();
}

beforeAll(async () => {
    const actorRole = await createRoleFixture(PREFIX, "actor", { permissions: ["sso:drp:access"] });
    actorId = await createAccountFixture(PREFIX, "actor", actorRole.roleId);
});
beforeEach(async () => {
    await flushRedis();
    drp = await createOidcClient("roleexch");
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

describe("F1: a Jabatan key edit and a code exchange cannot leave a session with the old key", () => {
    test("the exchange waits for the account lock, the edit commits meanwhile: no session holds the old key", async () => {
        const role = await newRole(["sso:drp:access", KEY]);
        const account = await newAccountOfRole(role.roleId);
        const code = await issueCode(drp.code, account.id, { fid: account.fid });
        let exchanged: ReturnType<typeof exchange> | undefined;

        await prisma.$transaction(async (tx) => {
            await lockAccountSessions(tx, account.id);
            exchanged = exchange(code);
            exchanged.catch(() => undefined);
            await Bun.sleep(STEP_MS);
            await removeKey(role.roleId);
        });
        const result = await exchanged!;
        await runEndJobs();

        await expectNoLiveSessionWithOldKey(account.id, keysOf(result));
    });

    test("the edit commits first, then the exchange: the ID token has no old key", async () => {
        const role = await newRole(["sso:drp:access", KEY]);
        const account = await newAccountOfRole(role.roleId);
        const code = await issueCode(drp.code, account.id, { fid: account.fid });

        await removeKey(role.roleId);
        const result = await exchange(code);
        await runEndJobs();

        expect(keysOf(result)).not.toContain(KEY);
        await expectNoLiveSessionWithOldKey(account.id, keysOf(result));
    });

    test("the exchange completes first, then the edit: the end job ends the session", async () => {
        const role = await newRole(["sso:drp:access", KEY]);
        const account = await newAccountOfRole(role.roleId);
        const code = await issueCode(drp.code, account.id, { fid: account.fid });

        const result = await exchange(code);
        await removeKey(role.roleId);
        await runEndJobs();

        expect(keysOf(result)).toContain(KEY);
        await expectNoLiveSessionWithOldKey(account.id, keysOf(result));
    });

    test("parallel runs: every outcome satisfies the invariant", async () => {
        const role = await newRole(["sso:drp:access", KEY]);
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

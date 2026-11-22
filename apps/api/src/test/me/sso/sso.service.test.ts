import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, spyOn, test } from "bun:test";
import { createHash, randomUUID } from "node:crypto";
import prisma from "../../../config/prisma.js";
import { redisClient } from "../../../config/redis.js";
import { authCodeKey, AuthCodePayloadSchema, AUTH_CODE_TTL_SEC } from "../../../lib/oidc-code.js";
import { authorize, listApps } from "../../../modules/application/me/sso/sso.service.js";
import type { RequestSsoAuthorizeDTO } from "../../../modules/application/me/sso/sso.schema.js";
import { cleanupIntegrationClients } from "../../integration/integration.fixture.js";
import { cleanupRbacFixtures, createAccountFixture, createRoleFixture } from "../../fixtures/rbac.js";
import { flushRedis } from "../../setup.js";

const PREFIX = `ssosvc${Date.now()}`;
const ACCESS_KEY = "sso:drp:access";
const CLIENT = "it_ssosvc";
const REDIRECT = "https://drp.example.test/callback";
const FID = "fam0123456789abcdef0123456789abc";
const CHALLENGE = createHash("sha256").update("verifier").digest("base64url");
const IP = "203.0.113.9";

let withKey = "";
let withoutKey = "";
let system = "";
let withKeyRole = "";

const request = (patch: Partial<RequestSsoAuthorizeDTO> = {}): RequestSsoAuthorizeDTO => ({
    client_id: CLIENT,
    redirect_uri: REDIRECT,
    response_type: "code",
    scope: "openid email",
    state: "state-1",
    nonce: "nonce-1",
    code_challenge: CHALLENGE,
    code_challenge_method: "S256",
    ...patch,
});

const makeClient = (patch: Record<string, unknown> = {}) =>
    prisma.integrationClient.create({
        data: {
            code: CLIENT, name: "DRP", scopes: [], created_by: "fixture@test.local",
            sso_enabled: true, sso_access_permission: ACCESS_KEY, sso_redirect_uris: [REDIRECT], sso_launch_url: "https://drp.example.test/",
            ...patch,
        },
    });

const liveFamily = (accountId: string, fid = FID) =>
    prisma.refreshToken.create({
        data: { jti: randomUUID(), family_id: fid, account_id: accountId, expires_at: new Date(Date.now() + 3_600_000) },
    });

const codeKeys = () => redisClient.keys("oidc:code:*");
const logsOf = (email: string) => prisma.loggingActivity.findMany({ where: { email, description: { contains: "SSO" } } });

beforeAll(async () => {
    const keyed = await createRoleFixture(PREFIX, "keyed", { permissions: [ACCESS_KEY] });
    withKeyRole = keyed.roleId;
    withKey = await createAccountFixture(PREFIX, "keyed", keyed.roleId);
    const plain = await createRoleFixture(PREFIX, "plain", { permissions: ["system:integration:read"] });
    withoutKey = await createAccountFixture(PREFIX, "plain", plain.roleId);
    const sys = await createRoleFixture(PREFIX, "sys", { isSystem: true });
    system = await createAccountFixture(PREFIX, "sys", sys.roleId);
});
beforeEach(async () => {
    await flushRedis();
    await makeClient();
    for (const id of [withKey, withoutKey, system]) await liveFamily(id);
});
afterEach(async () => {
    await prisma.loggingActivity.deleteMany({ where: { email: { startsWith: PREFIX } } });
    await prisma.refreshToken.deleteMany({ where: { account_id: { in: [withKey, withoutKey, system] } } });
    await prisma.integrationClient.deleteMany({ where: { code: { startsWith: CLIENT } } });
    await prisma.account.updateMany({ where: { id: { in: [withKey, withoutKey, system] } }, data: { status: "ACTIVE" } });
    await prisma.role.update({ where: { id: withKeyRole }, data: { permissions: [ACCESS_KEY] } });
});
afterAll(async () => {
    await cleanupIntegrationClients();
    await cleanupRbacFixtures(PREFIX);
});

describe("authorize: a code is issued (AC1, AC8, AC10, AC11)", () => {
    test("stores the code hashed in Redis for 60 s and returns the redirect with code and state", async () => {
        const result = await authorize({ id: withKey, fid: FID }, request(), IP);

        const url = new URL(result.redirect_to);
        expect(`${url.origin}${url.pathname}`).toBe(REDIRECT);
        expect(url.searchParams.get("state")).toBe("state-1");
        const code = url.searchParams.get("code") ?? "";
        expect(code).toMatch(/^[A-Za-z0-9_-]{43}$/);
        const keys = await codeKeys();
        expect(keys).toEqual([authCodeKey(code)]);
        expect(keys[0]).not.toContain(code);
        const ttl = await redisClient.ttl(authCodeKey(code));
        expect(ttl).toBeGreaterThan(0);
        expect(ttl).toBeLessThanOrEqual(AUTH_CODE_TTL_SEC);
        const payload = AuthCodePayloadSchema.parse(JSON.parse((await redisClient.get(authCodeKey(code))) ?? ""));
        expect(payload).toEqual({
            client_code: CLIENT, account_id: withKey, fid: FID, redirect_uri: REDIRECT,
            code_challenge: CHALLENGE, nonce: "nonce-1", is_system: false,
        });
    });

    test("keeps a query string that the registered URI already has", async () => {
        const uri = "https://drp.example.test/callback?tenant=a";
        await prisma.integrationClient.update({ where: { code: CLIENT }, data: { sso_redirect_uris: [uri] } });

        const result = await authorize({ id: withKey, fid: FID }, request({ redirect_uri: uri }), IP);

        const url = new URL(result.redirect_to);
        expect(url.searchParams.get("tenant")).toBe("a");
        expect(url.searchParams.get("code")).toBeString();
    });

    test("an is_system Jabatan passes without the key and the payload says so (AC10)", async () => {
        const result = await authorize({ id: system, fid: FID }, request(), IP);

        const code = new URL(result.redirect_to).searchParams.get("code") ?? "";
        const payload = AuthCodePayloadSchema.parse(JSON.parse((await redisClient.get(authCodeKey(code))) ?? ""));
        expect(payload.is_system).toBe(true);
    });

    test("returns the audit text of the issued code with account scope, app, is_system, and IP (AC11); the controller logs it", async () => {
        const result = await authorize({ id: system, fid: FID }, request(), IP);

        expect(result.audit).toContain(CLIENT);
        expect(result.audit).toContain("is_system true");
        expect(result.audit).toContain(IP);
        expect(result.audit).not.toContain(new URL(result.redirect_to).searchParams.get("code") ?? "x");
        expect((await logsOf(`${PREFIX}-sys@test.local`)).length).toBe(0);
    });
});

describe("authorize: the request is refused", () => {
    test("AB3/AC2: no challenge, plain method, or another response_type: 422 and no code", async () => {
        const bad = [
            { code_challenge: "" },
            { code_challenge_method: "plain" },
            { response_type: "token" },
        ] as unknown as Array<Partial<RequestSsoAuthorizeDTO>>;
        for (const patch of bad) {
            await expect(authorize({ id: withKey, fid: FID }, request(patch), IP)).rejects.toMatchObject({
                statusCode: 422, code: "SSO_INVALID_REQUEST",
            });
        }
        expect(await codeKeys()).toEqual([]);
    });

    test("AB1/AC3: a redirect_uri that is not an exact match gives 422 and no code", async () => {
        for (const uri of [`${REDIRECT}/x`, `${REDIRECT}?a=1`, "https://evil.example.test/callback", REDIRECT.toUpperCase()]) {
            await expect(authorize({ id: withKey, fid: FID }, request({ redirect_uri: uri }), IP)).rejects.toMatchObject({
                statusCode: 422, code: "SSO_INVALID_REQUEST",
            });
        }
        expect(await codeKeys()).toEqual([]);
    });

    test("an unknown client_id gives 422 and no code", async () => {
        await expect(authorize({ id: withKey, fid: FID }, request({ client_id: "it_nobody" }), IP)).rejects.toMatchObject({
            statusCode: 422, code: "SSO_INVALID_REQUEST",
        });
    });

    test("AC4/AB5: a SUSPENDED account gets 401, no code, and a refusal row", async () => {
        await prisma.account.update({ where: { id: withKey }, data: { status: "SUSPENDED" } });

        await expect(authorize({ id: withKey, fid: FID }, request(), IP)).rejects.toMatchObject({ statusCode: 401, code: "UNAUTHORIZED" });

        expect(await codeKeys()).toEqual([]);
        const rows = await logsOf(`${PREFIX}-keyed@test.local`);
        expect(rows.length).toBe(1);
        expect(rows[0]?.description).toContain("account_not_active");
    });

    test("an account that does not exist gets 401", async () => {
        await expect(authorize({ id: "missing-account", fid: FID }, request(), IP)).rejects.toMatchObject({ statusCode: 401 });
    });

    test("AC9/AB6/AC11b: no access key gives 403 SSO_ACCESS_DENIED, no code, and one refusal row with the reason", async () => {
        await expect(authorize({ id: withoutKey, fid: FID }, request(), IP)).rejects.toMatchObject({
            statusCode: 403, code: "SSO_ACCESS_DENIED",
        });

        expect(await codeKeys()).toEqual([]);
        const rows = await logsOf(`${PREFIX}-plain@test.local`);
        expect(rows.length).toBe(1);
        expect(rows[0]?.description).toContain(CLIENT);
        expect(rows[0]?.description).toContain("no_access");
    });

    test("the key is read from the database at call time, not from a token", async () => {
        await prisma.role.update({ where: { id: withKeyRole }, data: { permissions: [] } });

        await expect(authorize({ id: withKey, fid: FID }, request(), IP)).rejects.toMatchObject({ statusCode: 403, code: "SSO_ACCESS_DENIED" });
    });

    test("AC20: a SUSPENDED client and a client with SSO off give 403 SSO_CLIENT_INACTIVE", async () => {
        await prisma.integrationClient.update({ where: { code: CLIENT }, data: { status: "SUSPENDED" } });
        await expect(authorize({ id: withKey, fid: FID }, request(), IP)).rejects.toMatchObject({ statusCode: 403, code: "SSO_CLIENT_INACTIVE" });

        await prisma.integrationClient.update({ where: { code: CLIENT }, data: { status: "ACTIVE", sso_enabled: false } });
        await expect(authorize({ id: withKey, fid: FID }, request(), IP)).rejects.toMatchObject({ statusCode: 403, code: "SSO_CLIENT_INACTIVE" });

        expect(await codeKeys()).toEqual([]);
        expect((await logsOf(`${PREFIX}-keyed@test.local`)).length).toBe(2);
    });

    test("a token without fid, or a family that ended, gives 401 (BR17)", async () => {
        await expect(authorize({ id: withKey }, request(), IP)).rejects.toMatchObject({ statusCode: 401 });

        await prisma.refreshToken.updateMany({ where: { account_id: withKey }, data: { revoked_at: new Date() } });
        await expect(authorize({ id: withKey, fid: FID }, request(), IP)).rejects.toMatchObject({ statusCode: 401 });

        await prisma.refreshToken.updateMany({ where: { account_id: withKey }, data: { revoked_at: null, expires_at: new Date(Date.now() - 1000) } });
        await expect(authorize({ id: withKey, fid: FID }, request(), IP)).rejects.toMatchObject({ statusCode: 401 });
        expect(await codeKeys()).toEqual([]);
    });

    test("b6-F2: a live family of ANOTHER account is refused for this account (fid is bound to the account)", async () => {
        const foreignFid = "foreignfam0123456789abcdef01234";
        const ownerRole = await createRoleFixture(PREFIX, "owner", { permissions: [ACCESS_KEY] });
        const ownerId = await createAccountFixture(PREFIX, "owner", ownerRole.roleId);
        await liveFamily(ownerId, foreignFid);
        expect(await prisma.refreshToken.count({ where: { family_id: foreignFid, account_id: ownerId, revoked_at: null } })).toBe(1);

        // The family is live and real, but it belongs to the owner: withKey must not use it.
        await expect(authorize({ id: withKey, fid: foreignFid }, request(), IP)).rejects.toMatchObject({ statusCode: 401 });
        expect(await codeKeys()).toEqual([]);

        // The owner is served with the same family, so the refusal above is about ownership and not about the family.
        await expect(authorize({ id: ownerId, fid: foreignFid }, request(), IP)).resolves.toMatchObject({ redirect_to: expect.any(String) });
    });

    test("Redis down gives 503 SSO_UNAVAILABLE and no activity row for an issued code", async () => {
        const spy = spyOn(redisClient, "set").mockRejectedValueOnce(new Error("redis down"));

        await expect(authorize({ id: withKey, fid: FID }, request(), IP)).rejects.toMatchObject({ statusCode: 503, code: "SSO_UNAVAILABLE" });

        spy.mockRestore();
        expect((await logsOf(`${PREFIX}-keyed@test.local`)).length).toBe(0);
    });
});

describe("listApps (AC16)", () => {
    test("lists only the apps the account may open, with name and launch URL", async () => {
        await prisma.integrationClient.create({
            data: {
                code: "it_ssosvc_other", name: "Other", scopes: [], created_by: "fixture@test.local", sso_enabled: true,
                sso_access_permission: "sso:other:access", sso_redirect_uris: ["https://o.example.test/cb"], sso_launch_url: "https://o.example.test/",
            },
        });

        expect(await listApps(withKey)).toEqual([{ code: CLIENT, name: "DRP", sso_launch_url: "https://drp.example.test/" }]);
        expect(await listApps(withoutKey)).toEqual([]);
        const all = await listApps(system);
        expect(all.map((app) => app.code)).toEqual([CLIENT, "it_ssosvc_other"]);
    });

    test("hides a SUSPENDED client, a client with SSO off, and a client without a launch URL", async () => {
        await prisma.integrationClient.update({ where: { code: CLIENT }, data: { status: "SUSPENDED" } });
        expect(await listApps(system)).toEqual([]);

        await prisma.integrationClient.update({ where: { code: CLIENT }, data: { status: "ACTIVE", sso_launch_url: null } });
        expect(await listApps(system)).toEqual([]);

        await prisma.integrationClient.update({ where: { code: CLIENT }, data: { sso_launch_url: "https://drp.example.test/", sso_enabled: false } });
        expect(await listApps(system)).toEqual([]);
    });

    test("b3-F1: lists at most 100 apps, in code order", async () => {
        await prisma.integrationClient.createMany({
            data: Array.from({ length: 105 }, (_, index) => ({
                code: `it_ssosvc_m${String(index).padStart(3, "0")}`, name: `Many ${index}`, scopes: [], created_by: "fixture@test.local",
                // One access key per client: the key is unique (BR6, A-8).
                sso_enabled: true, sso_access_permission: `sso:it_ssosvc_m${String(index).padStart(3, "0")}:access`, sso_redirect_uris: [REDIRECT], sso_launch_url: `https://m${index}.example.test/`,
            })),
        });

        const apps = await listApps(system);

        expect(apps.length).toBe(100);
        expect(apps.map((app) => app.code)).toEqual([...apps.map((app) => app.code)].sort());
        expect(apps[0]?.code).toBe(CLIENT);
    });

    test("an account that is not ACTIVE sees nothing", async () => {
        await prisma.account.update({ where: { id: system }, data: { status: "SUSPENDED" } });

        expect(await listApps(system)).toEqual([]);
    });
});

import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, spyOn, test } from "bun:test";
import { createLocalJWKSet, generateKeyPair, jwtVerify, SignJWT } from "jose";
import app from "../../app.js";
import prisma from "../../config/prisma.js";
import { env } from "../../config/env.js";
import { redisClient } from "../../config/redis.js";
import { authCodeKey } from "../../lib/oidc-code.js";
import { consumeCode, OAuthError } from "../../modules/oidc/token/token.service.js";
import { generateSsoSecret } from "../../lib/integration-key.js";
import { getSsoLogoutQueue } from "../../queues/sso-session.queue.js";
import { flushRedis } from "../setup.js";
import {
    CHALLENGE, FID, OIDC_CLIENT_PREFIX, REDIRECT_URI, VERIFIER, addCatalogKeys, basicAuth, cleanupOidc, createOidcAccount, createOidcClient, issueCode,
    type OidcAccountFixture, type OidcClientFixture,
} from "./oidc.fixture.js";

const PREFIX = `oidctok${Date.now()}`;
const TOKEN = "/api/oidc/token";

let drp: OidcClientFixture;
let other: OidcClientFixture;
let user: OidcAccountFixture;
let admin: OidcAccountFixture;

type Form = Record<string, string>;
const exchange = (code: string, client: OidcClientFixture | null = drp, patch: Form = {}, headers: Record<string, string> = {}) => {
    const form = new URLSearchParams({ grant_type: "authorization_code", code, redirect_uri: REDIRECT_URI, code_verifier: VERIFIER, ...patch });
    return app.request(TOKEN, {
        method: "POST",
        headers: {
            "Content-Type": "application/x-www-form-urlencoded",
            ...(client ? { Authorization: basicAuth(client.code, client.clientSecret) } : {}),
            ...headers,
        },
        body: form.toString(),
    });
};

const body = async (res: Response) => (await res.json()) as Record<string, unknown>;
const jwks = async () => (await (await app.request("/api/oidc/jwks")).json()) as never;
const codeExists = async (code: string) => (await redisClient.exists(authCodeKey(code))) === 1;
// BR7 tests change the Jabatan of a fixture account: read its Role, then restore it in `finally`.
const roleOf = async (accountId: string) => {
    const account = await prisma.account.findUniqueOrThrow({ where: { id: accountId }, select: { role_id: true } });
    return prisma.role.findUniqueOrThrow({ where: { id: account.role_id }, select: { id: true, permissions: true } });
};
const setPermissions = (roleId: string, permissions: string[]) =>
    prisma.role.update({ where: { id: roleId }, data: { permissions } });

beforeAll(async () => {
    user = await createOidcAccount(PREFIX, "user");
    admin = await createOidcAccount(PREFIX, "admin", true);
});
beforeEach(async () => {
    await flushRedis();
    drp = await createOidcClient("drp", {}, ["integration:read", "finished-goods:read", "activity-log:read"]);
    other = await createOidcClient("x");
});
afterEach(async () => {
    await prisma.ssoSession.deleteMany({ where: { client: { code: { startsWith: OIDC_CLIENT_PREFIX } } } });
    await prisma.integrationSsoSecret.deleteMany({ where: { client: { code: { startsWith: OIDC_CLIENT_PREFIX } } } });
    await prisma.integrationSsoPermission.deleteMany({ where: { client: { code: { startsWith: OIDC_CLIENT_PREFIX } } } });
    await prisma.integrationClient.deleteMany({ where: { code: { startsWith: OIDC_CLIENT_PREFIX } } });
    await prisma.loggingActivity.deleteMany({ where: { email: { startsWith: PREFIX } } });
    await prisma.account.updateMany({ where: { email: { startsWith: PREFIX } }, data: { status: "ACTIVE" } });
    await prisma.refreshToken.updateMany({ where: { account: { email: { startsWith: PREFIX } } }, data: { revoked_at: null } });
    env.OIDC_TOKEN_RATE_LIMIT_PER_MIN = 120;
});
afterAll(() => cleanupOidc(PREFIX));

describe("token endpoint: success", () => {
    test("returns an ID token that verifies with the JWKS and claims exactly BR15 plus the protocol claims (AC19)", async () => {
        const code = await issueCode(drp.code, user.id);

        const res = await exchange(code);

        expect(res.status).toBe(200);
        expect(res.headers.get("Cache-Control")).toBe("no-store");
        const data = await body(res);
        expect(data).toMatchObject({ token_type: "Bearer", expires_in: 300 });
        expect(data).not.toHaveProperty("refresh_token");
        const { payload, protectedHeader } = await jwtVerify(String(data["id_token"]), createLocalJWKSet(await jwks()), {
            issuer: env.OIDC_ISSUER, audience: drp.code,
        });
        expect(protectedHeader).toMatchObject({ alg: "ES256" });
        expect(Object.keys(payload).sort()).toEqual(
            ["app_permissions", "aud", "email", "erp_division", "erp_is_system", "erp_position", "exp", "iat", "iss", "name", "nonce", "sid", "sub"],
        );
        expect(payload).toMatchObject({
            sub: user.id, email: user.email, nonce: "nonce-1", erp_is_system: false, app_permissions: [],
            erp_division: `${PREFIX}-user-div`, erp_position: `${PREFIX}-user-pos`,
        });
        expect((payload.exp ?? 0) - (payload.iat ?? 0)).toBe(300);
    });

    test("F6: the opaque access_token is random, not stored, and no route accepts it", async () => {
        const first = await body(await exchange(await issueCode(drp.code, user.id)));
        const second = await body(await exchange(await issueCode(drp.code, user.id)));
        const accessToken = String(first["access_token"]);

        expect(accessToken).toMatch(/^[A-Za-z0-9_-]{43}$/);
        expect(accessToken).not.toBe(String(second["access_token"]));
        expect(accessToken).not.toBe(String(first["id_token"]));
        const bearer = { Authorization: `Bearer ${accessToken}` };
        for (const path of ["/api/app/me", "/api/app/me/sso/apps", "/api/app/integration-clients", "/api/integration/v1/catalog/outlets"]) {
            expect((await app.request(path, { headers: bearer })).status).toBe(401);
        }
        const keys = [...(await redisClient.keys("*")), ...(await prisma.ssoSession.findMany({ select: { sid: true } })).map((row) => row.sid)];
        expect(keys.some((key) => key.includes(accessToken))).toBe(false);
        expect(await prisma.integrationSsoSecret.count({ where: { secret_hash: { contains: accessToken } } })).toBe(0);
    });

    test("inserts the SsoSession bound to the ERP family and stamps the secret use", async () => {
        const res = await exchange(await issueCode(drp.code, user.id));

        const { payload } = await jwtVerify(String((await body(res))["id_token"]), createLocalJWKSet(await jwks()));
        const session = await prisma.ssoSession.findUniqueOrThrow({ where: { sid: String(payload["sid"]) } });
        expect(session).toMatchObject({ subject: user.id, erp_family_id: FID, client_id: drp.clientId, ended_at: null, logout_status: "NONE" });
        const secret = await prisma.integrationSsoSecret.findUniqueOrThrow({ where: { secret_prefix: drp.secretPrefix } });
        expect(secret.last_used_at).not.toBeNull();
    });

    test("writes one activity row for a session created, without the code, secret, or token", async () => {
        const code = await issueCode(drp.code, user.id);

        const res = await exchange(code);

        const rows = await prisma.loggingActivity.findMany({ where: { email: user.email, description: { contains: "SSO" } } });
        expect(rows.length).toBe(1);
        expect(rows[0]?.description).toContain(drp.code);
        const text = JSON.stringify(rows);
        expect(text).not.toContain(code);
        expect(text).not.toContain(drp.clientSecret);
        expect(text).not.toContain(String((await body(res))["id_token"]));
    });

    test("the is_system claim follows the Jabatan (BR7)", async () => {
        const res = await exchange(await issueCode(drp.code, admin.id));

        const { payload } = await jwtVerify(String((await body(res))["id_token"]), createLocalJWKSet(await jwks()));
        expect(payload["erp_is_system"]).toBe(true);
    });

    test("AC7/AB4: a token for another app names that app only, and the verifier of DRP refuses it", async () => {
        // BR7: the account opens only the apps whose access key its Jabatan holds.
        const role = await roleOf(user.id);
        await setPermissions(role.id, [...role.permissions, other.accessKey]);
        try {
            const res = await exchange(await issueCode(other.code, user.id), other);
            const idToken = String((await body(res))["id_token"]);

            await expect(jwtVerify(idToken, createLocalJWKSet(await jwks()), { issuer: env.OIDC_ISSUER, audience: other.code })).resolves.toBeDefined();
            await expect(jwtVerify(idToken, createLocalJWKSet(await jwks()), { issuer: env.OIDC_ISSUER, audience: drp.code })).rejects.toThrow();
        } finally {
            await setPermissions(role.id, role.permissions);
        }
    });

    test("AB8: a token signed by another key does not verify with the JWKS", async () => {
        const { privateKey } = await generateKeyPair("ES256");
        const forged = await new SignJWT({ sub: user.id }).setProtectedHeader({ alg: "ES256", kid: "forged" })
            .setIssuer(env.OIDC_ISSUER).setAudience(drp.code).setIssuedAt().setExpirationTime("5m").sign(privateKey);

        await expect(jwtVerify(forged, createLocalJWKSet(await jwks()), { issuer: env.OIDC_ISSUER, audience: drp.code })).rejects.toThrow();
    });
});

describe("token endpoint: app_permissions (BR18)", () => {
    const claimFor = async (account: OidcAccountFixture, client: OidcClientFixture = drp): Promise<unknown> => {
        const res = await exchange(await issueCode(client.code, account.id), client);
        expect(res.status).toBe(200);
        const { payload } = await jwtVerify(String((await body(res))["id_token"]), createLocalJWKSet(await jwks()));
        return payload["app_permissions"];
    };

    test("AC23: only the active catalog keys of the audience reach the token", async () => {
        const mixed = await createOidcAccount(PREFIX, "mixed", false, [drp.accessKey, drp.key("integration:read"), "qc:incoming:create"]);

        expect(await claimFor(mixed)).toEqual([drp.key("integration:read")]);
    });

    test("AC24: an is_system account without a catalog key gets an empty list and erp_is_system true", async () => {
        const res = await exchange(await issueCode(drp.code, admin.id));

        const { payload } = await jwtVerify(String((await body(res))["id_token"]), createLocalJWKSet(await jwks()));
        expect(payload["erp_is_system"]).toBe(true);
        expect(payload["app_permissions"]).toEqual([]);
    });

    test("AC34: a stored key that is not in the catalog is left out", async () => {
        const stale = await createOidcAccount(PREFIX, "stale", false, [drp.accessKey, drp.key("integration:read"), drp.key("old")]);

        expect(await claimFor(stale)).toEqual([drp.key("integration:read")]);
    });

    test("AC35: an is_system account gets the catalog keys its Jabatan holds", async () => {
        const system = await createOidcAccount(PREFIX, "sysdrp", true, [drp.key("activity-log:read")]);

        const res = await exchange(await issueCode(drp.code, system.id));

        const { payload } = await jwtVerify(String((await body(res))["id_token"]), createLocalJWKSet(await jwks()));
        expect(payload["erp_is_system"]).toBe(true);
        expect(payload["app_permissions"]).toEqual([drp.key("activity-log:read")]);
    });

    test("N2: the catalog belongs to the audience, so another app gets no key of this app", async () => {
        const holder = await createOidcAccount(PREFIX, "holder", false, [drp.accessKey, drp.key("integration:read")]);
        const qcApp = await createOidcClient("qc");
        // BR7: holder may open the qc app, so this test still measures the catalog rule, not the access rule.
        const role = await roleOf(holder.id);
        await setPermissions(role.id, [...role.permissions, qcApp.accessKey]);
        try {
            expect(await claimFor(holder, qcApp)).toEqual([]);
        } finally {
            await setPermissions(role.id, role.permissions);
        }
    });

    test("T21: finished-goods:read reaches the claim next to another key of the app", async () => {
        const reader = await createOidcAccount(PREFIX, "fgreader", false, [drp.accessKey, drp.key("finished-goods:read"), drp.key("integration:read")]);

        expect(((await claimFor(reader)) as string[]).sort()).toEqual([drp.key("finished-goods:read"), drp.key("integration:read")]);
    });

    test("T21: a different audience omits the key of this app", async () => {
        const qcApp = await createOidcClient("qc", {}, ["incoming:read"]);
        const holder = await createOidcAccount(PREFIX, "fgother", false, [drp.accessKey, qcApp.accessKey, drp.key("finished-goods:read")]);

        expect(await claimFor(holder, qcApp)).toEqual([]);
        expect(await claimFor(holder)).toEqual([drp.key("finished-goods:read")]);
    });

    test("AC43: a retired key leaves the claim and the other key stays", async () => {
        const holder = await createOidcAccount(PREFIX, "retire", false, [drp.accessKey, drp.key("integration:read"), drp.key("finished-goods:read")]);
        await prisma.integrationSsoPermission.update({ where: { key: drp.key("finished-goods:read") }, data: { retired_at: new Date() } });

        expect(await claimFor(holder)).toEqual([drp.key("integration:read")]);
    });

    test("AC44: a revived key returns to the claim", async () => {
        const holder = await createOidcAccount(PREFIX, "revive", false, [drp.accessKey, drp.key("integration:read"), drp.key("finished-goods:read")]);
        await prisma.integrationSsoPermission.update({ where: { key: drp.key("finished-goods:read") }, data: { retired_at: new Date() } });
        await prisma.integrationSsoPermission.update({ where: { key: drp.key("finished-goods:read") }, data: { retired_at: null } });

        expect(((await claimFor(holder)) as string[]).sort()).toEqual([drp.key("finished-goods:read"), drp.key("integration:read")]);
    });

    test("AC46: a key added to the catalog gives nothing to a Jabatan that does not hold it; an is_system account without catalog keys gets []", async () => {
        const holder = await createOidcAccount(PREFIX, "newkey", false, [drp.accessKey, drp.key("integration:read")]);
        await addCatalogKeys(drp, ["brand-new:read"]);
        const system = await createOidcAccount(PREFIX, "sysnone", true, []);

        expect(await claimFor(holder)).toEqual([drp.key("integration:read")]);
        expect(await claimFor(system)).toEqual([]);
    });

    test("AC53: an app code with an underscore gets its own claim", async () => {
        const myApp = await createOidcClient("my_app", {}, ["report:read"]);
        const holder = await createOidcAccount(PREFIX, "myapp", false, [myApp.accessKey, myApp.key("report:read"), drp.key("integration:read")]);

        expect(await claimFor(holder, myApp)).toEqual([myApp.key("report:read")]);
    });
});

describe("token endpoint: the code (BR4)", () => {
    test("AC5/AB2: a second use is refused, and the replay ends the session of the first use", async () => {
        const code = await issueCode(drp.code, user.id);
        const first = await exchange(code);
        const { payload } = await jwtVerify(String((await body(first))["id_token"]), createLocalJWKSet(await jwks()));

        const second = await exchange(code);

        expect(second.status).toBe(400);
        expect(await body(second)).toMatchObject({ error: "invalid_grant" });
        const session = await prisma.ssoSession.findUniqueOrThrow({ where: { sid: String(payload["sid"]) } });
        expect(session.ended_at).not.toBeNull();
        expect(session.logout_status).toBe("PENDING");
        const job = await getSsoLogoutQueue().getJob(`sid-${String(payload["sid"])}`);
        expect(job?.data).toEqual({ sid: String(payload["sid"]) });
    });

    test("AC6: an expired or unknown code is refused", async () => {
        const code = await issueCode(drp.code, user.id);
        await redisClient.del(authCodeKey(code));

        const res = await exchange(code);

        expect(res.status).toBe(400);
        expect(await body(res)).toMatchObject({ error: "invalid_grant" });
        expect((await exchange("unknown-code")).status).toBe(400);
    });

    test("parallel exchanges of one code give exactly one token", async () => {
        const code = await issueCode(drp.code, user.id);

        const results = await Promise.all(Array.from({ length: 6 }, () => exchange(code)));

        expect(results.filter((res) => res.status === 200).length).toBe(1);
        expect(results.filter((res) => res.status === 400).length).toBe(5);
        expect(await prisma.ssoSession.count({ where: { client_id: drp.clientId } })).toBeLessThanOrEqual(1);
    });

    test("a code of another client, a changed redirect_uri, and a wrong verifier give invalid_grant and consume the code", async () => {
        const forOther = await issueCode(other.code, user.id);
        const badRedirect = await issueCode(drp.code, user.id);
        const badVerifier = await issueCode(drp.code, user.id);

        const results = [
            await exchange(forOther),
            await exchange(badRedirect, drp, { redirect_uri: `${REDIRECT_URI}/x` }),
            await exchange(badVerifier, drp, { code_verifier: "w".repeat(64) }),
        ];

        for (const res of results) {
            expect(res.status).toBe(400);
            expect(await body(res)).toMatchObject({ error: "invalid_grant" });
        }
        expect(await codeExists(forOther)).toBe(false);
        expect(await codeExists(badRedirect)).toBe(false);
        expect(await codeExists(badVerifier)).toBe(false);
        expect(await prisma.ssoSession.count()).toBe(0);
    });

    test("b5-F2: when the code-use record cannot be stored, no token is issued and no session is created (503)", async () => {
        const code = await issueCode(drp.code, user.id);
        // The code is consumed and its use recorded in one atomic script (the only one with a second key); that script fails, the rate counters do not.
        const original = redisClient.eval.bind(redisClient) as (...args: unknown[]) => Promise<unknown>;
        const evalSpy = spyOn(redisClient, "eval").mockImplementation(((...args: unknown[]) =>
            String(args[0]).includes("KEYS[2]") ? Promise.reject(new Error("redis down")) : original(...args)) as never);

        const res = await exchange(code);

        evalSpy.mockRestore();
        expect(res.status).toBe(503);
        expect(res.headers.get("Cache-Control")).toBe("no-store");
        expect(Number(res.headers.get("Retry-After"))).toBeGreaterThan(0);
        const data = await body(res);
        expect(data).toMatchObject({ error: "temporarily_unavailable" });
        expect(data).not.toHaveProperty("id_token");
        expect(data).not.toHaveProperty("access_token");
        expect(await prisma.ssoSession.count()).toBe(0);
        // Fail closed and nothing lost: the code was not consumed, so the app can try the same code again.
        expect(await codeExists(code)).toBe(true);
        expect((await exchange(code)).status).toBe(200);
    });

    test("r3-F1: when the use marker cannot be written, the code is still there and the answer is 503", async () => {
        const code = await issueCode(drp.code, user.id);
        const marker = `${authCodeKey(code)}:used`;

        // A TTL that Redis refuses makes the SET of the marker fail inside the script, after the code was read.
        // No part of consumeCode is replaced: only the TTL argument is invalid.
        const failure = await consumeCode(code, "sid-x", drp.code, Number.NaN).catch((error: unknown) => error);

        expect(failure).toBeInstanceOf(OAuthError);
        expect(failure).toMatchObject({ error: "temporarily_unavailable", statusCode: 503 });
        expect(await codeExists(code)).toBe(true);
        expect(await redisClient.exists(marker)).toBe(0);
        // The same code still works, and once it works it is single use.
        expect((await exchange(code)).status).toBe(200);
        expect((await exchange(code)).status).toBe(400);
    });

    test("consumeCode returns the payload once, writes the marker with the account, and removes the code", async () => {
        const code = await issueCode(drp.code, user.id);

        const raw = await consumeCode(code, "sid-1", drp.code);

        expect(JSON.parse(raw ?? "{}")).toMatchObject({ account_id: user.id, client_code: drp.code });
        expect(JSON.parse((await redisClient.get(`${authCodeKey(code)}:used`)) ?? "{}")).toEqual({ sid: "sid-1", account_id: user.id });
        expect(await codeExists(code)).toBe(false);
        expect(await consumeCode(code, "sid-2", drp.code)).toBeNull();
        expect(JSON.parse((await redisClient.get(`${authCodeKey(code)}:used`)) ?? "{}").sid).toBe("sid-1");
    });

    test("the code-use record keeps the sid and the account for 600 s so a replay finds the first session", async () => {
        const code = await issueCode(drp.code, user.id);

        const res = await exchange(code);

        const { payload } = await jwtVerify(String((await body(res))["id_token"]), createLocalJWKSet(await jwks()));
        const marker = `${authCodeKey(code)}:used`;
        expect(JSON.parse((await redisClient.get(marker)) ?? "{}")).toEqual({ sid: String(payload["sid"]), account_id: user.id });
        const ttl = await redisClient.ttl(marker);
        expect(ttl).toBeGreaterThan(590);
        expect(ttl).toBeLessThanOrEqual(600);
    });

    test("an account that is not ACTIVE, or whose ERP session ended, gets invalid_grant and no session", async () => {
        await prisma.account.update({ where: { id: user.id }, data: { status: "SUSPENDED" } });
        expect((await exchange(await issueCode(drp.code, user.id))).status).toBe(400);

        await prisma.account.update({ where: { id: user.id }, data: { status: "ACTIVE" } });
        await prisma.refreshToken.updateMany({ where: { account_id: user.id }, data: { revoked_at: new Date() } });
        const res = await exchange(await issueCode(drp.code, user.id));

        expect(res.status).toBe(400);
        expect(await body(res)).toMatchObject({ error: "invalid_grant" });
        expect(await prisma.ssoSession.count()).toBe(0);
    });
});

// BR7, BR8 (docs/plans/2026-11-24-auth-credential-hardening.md): the exchange applies the access rule of its own
// moment, under the account lock and RBAC_GRANT shared. A refusal answers invalid_grant and writes one audit row.
describe("token endpoint: the access check at the exchange (BR7, BR8)", () => {
    test("AC14: a Jabatan without the access key is refused with invalid_grant, no session, and one no_access row", async () => {
        const role = await roleOf(user.id);
        const code = await issueCode(drp.code, user.id);
        await setPermissions(role.id, role.permissions.filter((key) => key !== drp.accessKey));

        try {
            const res = await exchange(code);

            expect(res.status).toBe(400);
            expect(await body(res)).toMatchObject({ error: "invalid_grant" });
            expect(await prisma.ssoSession.count({ where: { subject: user.id } })).toBe(0);
            const refused = await prisma.loggingActivity.findMany({
                where: { email: user.email, description: { contains: `SSO ditolak: ${drp.code}, alasan no_access` } },
            });
            expect(refused).toHaveLength(1);
        } finally {
            await setPermissions(role.id, role.permissions);
        }
    });

    test("AC15: an is_system account opens the app without the access key and gets an ID token", async () => {
        const role = await roleOf(admin.id);
        const code = await issueCode(drp.code, admin.id);
        await setPermissions(role.id, []);

        try {
            const res = await exchange(code);

            expect(res.status).toBe(200);
            const { payload } = await jwtVerify(String((await body(res))["id_token"]), createLocalJWKSet(await jwks()));
            expect(payload["erp_is_system"]).toBe(true);
            expect(await prisma.ssoSession.count({ where: { subject: admin.id } })).toBe(1);
        } finally {
            await setPermissions(role.id, role.permissions);
        }
    });
});

describe("token endpoint: client authentication (BR9, BR16)", () => {
    test("AC12/AB7: a wrong secret gives invalid_client and the code stays unused", async () => {
        const code = await issueCode(drp.code, user.id);
        const wrong = { ...drp, clientSecret: generateSsoSecret().clientSecret };

        const res = await exchange(code, wrong);

        expect(res.status).toBe(401);
        expect(await body(res)).toMatchObject({ error: "invalid_client" });
        expect(res.headers.get("Cache-Control")).toBe("no-store");
        expect(res.headers.get("WWW-Authenticate")).toContain("Basic");
        expect(await codeExists(code)).toBe(true);
        expect((await exchange(code)).status).toBe(200);
    });

    test("no credential, a malformed credential, a secret of another client, and the API key format all fail before the code is read", async () => {
        const code = await issueCode(drp.code, user.id);
        const bad: Array<Response> = [
            await exchange(code, null),
            await exchange(code, null, {}, { Authorization: "Basic !!!" }),
            await exchange(code, null, {}, { Authorization: "Bearer abc" }),
            await exchange(code, { ...drp, clientSecret: other.clientSecret }),
            await exchange(code, { ...drp, clientSecret: "erp_abcdefgh_" + "a".repeat(43) }),
            await exchange(code, null, { client_id: drp.code, client_secret: drp.clientSecret }),
        ];

        for (const res of bad) {
            expect(res.status).toBe(401);
            expect(await body(res)).toMatchObject({ error: "invalid_client" });
        }
        expect(await codeExists(code)).toBe(true);
    });

    test("a revoked secret, SSO off, and a SUSPENDED client give invalid_client", async () => {
        const code = await issueCode(drp.code, user.id);

        await prisma.integrationSsoSecret.update({ where: { secret_prefix: drp.secretPrefix }, data: { revoked_at: new Date() } });
        expect((await exchange(code)).status).toBe(401);
        await prisma.integrationSsoSecret.update({ where: { secret_prefix: drp.secretPrefix }, data: { revoked_at: null } });

        await prisma.integrationClient.update({ where: { code: drp.code }, data: { sso_enabled: false } });
        expect((await exchange(code)).status).toBe(401);
        await prisma.integrationClient.update({ where: { code: drp.code }, data: { sso_enabled: true, status: "SUSPENDED" } });
        expect((await exchange(code)).status).toBe(401);

        expect(await codeExists(code)).toBe(true);
    });
});

describe("token endpoint: request shape", () => {
    test("another grant type gives unsupported_grant_type, after client authentication", async () => {
        const code = await issueCode(drp.code, user.id);

        const res = await exchange(code, drp, { grant_type: "client_credentials" });
        const unauthenticated = await exchange(code, null, { grant_type: "client_credentials" });

        expect(res.status).toBe(400);
        expect(await body(res)).toMatchObject({ error: "unsupported_grant_type" });
        expect(unauthenticated.status).toBe(401);
        expect(await codeExists(code)).toBe(true);
    });

    test("a missing, repeated, or malformed parameter and a wrong content type give invalid_request and leave the code", async () => {
        const code = await issueCode(drp.code, user.id);
        const noVerifier = new URLSearchParams({ grant_type: "authorization_code", code, redirect_uri: REDIRECT_URI });
        const repeated = `grant_type=authorization_code&code=${code}&code=${code}&redirect_uri=${encodeURIComponent(REDIRECT_URI)}&code_verifier=${VERIFIER}`;
        const post = (payload: string, contentType: string) =>
            app.request(TOKEN, { method: "POST", headers: { "Content-Type": contentType, Authorization: basicAuth(drp.code, drp.clientSecret) }, body: payload });

        const results = [
            await post(noVerifier.toString(), "application/x-www-form-urlencoded"),
            await post(repeated, "application/x-www-form-urlencoded"),
            await exchange(code, drp, { code_verifier: "short" }),
            await post(JSON.stringify({ code }), "application/json"),
        ];

        for (const res of results) {
            expect(res.status).toBe(400);
            expect(await body(res)).toMatchObject({ error: "invalid_request" });
            expect(res.headers.get("Cache-Control")).toBe("no-store");
        }
        expect(await codeExists(code)).toBe(true);
    });

    test("the ERP envelope is never used: the error body has error and error_description only", async () => {
        const res = await exchange("unknown-code");

        expect(Object.keys(await body(res)).sort()).toEqual(["error", "error_description"]);
    });
});

describe("token endpoint: rate limits", () => {
    test("429 with Retry-After after the per-client limit", async () => {
        env.OIDC_TOKEN_RATE_LIMIT_PER_MIN = 3;
        for (let i = 0; i < 3; i++) expect((await exchange("unknown-code")).status).toBe(400);

        const limited = await exchange("unknown-code");

        expect(limited.status).toBe(429);
        expect(Number(limited.headers.get("Retry-After"))).toBeGreaterThan(0);
        expect(limited.headers.get("Cache-Control")).toBe("no-store");
        expect(await body(limited)).toMatchObject({ error: "temporarily_unavailable" });
        expect((await exchange("unknown-code", other)).status).toBe(400);
        expect(await redisClient.ttl(`oidc:token-rate:${drp.code}`)).toBeGreaterThan(0);
    });

    test("repeated failed client auth from one IP reaches 429, while a valid client from the same IP is still served", async () => {
        const wrong = { ...drp, clientSecret: generateSsoSecret().clientSecret };
        for (let i = 0; i < 20; i++) expect((await exchange("c", wrong)).status).toBe(401);

        const blocked = await exchange("c", wrong);
        const served = await exchange(await issueCode(drp.code, user.id));

        expect(blocked.status).toBe(429);
        expect(Number(blocked.headers.get("Retry-After"))).toBeGreaterThan(0);
        expect(await body(blocked)).toMatchObject({ error: "temporarily_unavailable" });
        expect(served.status).toBe(200);
        const failKeys = await redisClient.keys("oidc:authfail:*");
        expect(failKeys.length).toBe(1);
        expect(await redisClient.ttl(failKeys[0] ?? "")).toBeGreaterThan(0);
    });
});

describe("token endpoint: no unsafe fallbacks", () => {
    test("the code is never stored in Redis in clear form", async () => {
        const code = await issueCode(drp.code, user.id);

        const keys = await redisClient.keys("oidc:*");

        expect(keys.every((key) => !key.includes(code))).toBe(true);
        expect(CHALLENGE).not.toBe(VERIFIER);
    });
});

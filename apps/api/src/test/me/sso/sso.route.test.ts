import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, spyOn, test } from "bun:test";
import { createHash, randomUUID } from "node:crypto";
import app from "../../../app.js";
import prisma from "../../../config/prisma.js";
import { redisClient } from "../../../config/redis.js";
import { encryptAccess } from "../../../lib/paseto.js";
import { authCodeKey, AuthCodePayloadSchema } from "../../../lib/oidc-code.js";
import { ResponseSsoAppSchema, ResponseSsoAuthorizeSchema } from "@erp/shared/me/sso/sso.schema";
import { cleanupIntegrationClients } from "../../integration/integration.fixture.js";
import { cleanupRbacFixtures, createAccountFixture, createRoleFixture } from "../../fixtures/rbac.js";
import { flushRedis } from "../../setup.js";

const PREFIX = `ssort${Date.now()}`;
const ACCESS_KEY = "sso:drp:access";
const CLIENT = "it_ssort";
const REDIRECT = "https://drp.example.test/callback";
const FID = "fam0123456789abcdef0123456789abd";
const CHALLENGE = createHash("sha256").update("verifier").digest("base64url");
const BASE = "/api/app/me/sso";

let keyedId = "";
let plainId = "";
let keyedToken = "";
let plainToken = "";

const tokenFor = (id: string, email: string, fid: string | null = FID) =>
    encryptAccess({ sub: id, role: "x", perms: [], is_system: false, email, ...(fid ? { fid } : {}) });

const body = (patch: Record<string, unknown> = {}) => ({
    client_id: CLIENT, redirect_uri: REDIRECT, response_type: "code", scope: "openid", state: "s1", nonce: "n1",
    code_challenge: CHALLENGE, code_challenge_method: "S256", ...patch,
});

const authorizeAs = (token: string | null, payload: object = body()) =>
    app.request(`${BASE}/authorize`, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: JSON.stringify(payload),
    });

const json = async (res: Response) => (await res.json()) as { data?: unknown; code?: string; details?: unknown };

beforeAll(async () => {
    const keyed = await createRoleFixture(PREFIX, "keyed", { permissions: [ACCESS_KEY] });
    keyedId = await createAccountFixture(PREFIX, "keyed", keyed.roleId);
    const plain = await createRoleFixture(PREFIX, "plain", { permissions: [] });
    plainId = await createAccountFixture(PREFIX, "plain", plain.roleId);
    keyedToken = await tokenFor(keyedId, `${PREFIX}-keyed@test.local`);
    plainToken = await tokenFor(plainId, `${PREFIX}-plain@test.local`);
});
beforeEach(async () => {
    await flushRedis();
    await prisma.integrationClient.create({
        data: {
            code: CLIENT, name: "DRP", scopes: [], created_by: "fixture@test.local", sso_enabled: true,
            sso_access_permission: ACCESS_KEY, sso_redirect_uris: [REDIRECT], sso_launch_url: "https://drp.example.test/",
        },
    });
    for (const id of [keyedId, plainId]) {
        await prisma.refreshToken.create({ data: { jti: randomUUID(), family_id: FID, account_id: id, expires_at: new Date(Date.now() + 3_600_000) } });
    }
});
afterEach(async () => {
    await prisma.loggingActivity.deleteMany({ where: { email: { startsWith: PREFIX } } });
    await prisma.refreshToken.deleteMany({ where: { account_id: { in: [keyedId, plainId] } } });
    await prisma.integrationClient.deleteMany({ where: { code: { startsWith: CLIENT } } });
});
afterAll(async () => {
    await cleanupIntegrationClients();
    await cleanupRbacFixtures(PREFIX);
});

describe("POST /api/app/me/sso/authorize", () => {
    test("401 without a token and with a garbage token", async () => {
        expect((await authorizeAs(null)).status).toBe(401);
        expect((await authorizeAs("garbage")).status).toBe(401);
    });

    test("200 with redirect_to for an account with the key; the code belongs to the token's account", async () => {
        const res = await authorizeAs(keyedToken, body({ account_id: plainId, subject: plainId }));

        expect(res.status).toBe(200);
        const data = ResponseSsoAuthorizeSchema.parse((await json(res)).data);
        const code = new URL(data.redirect_to).searchParams.get("code") ?? "";
        const payload = AuthCodePayloadSchema.parse(JSON.parse((await redisClient.get(authCodeKey(code))) ?? ""));
        expect(payload).toMatchObject({ account_id: keyedId, fid: FID, client_code: CLIENT });
        expect(new URL(data.redirect_to).searchParams.get("state")).toBe("s1");
    });

    test("AC11: one activity row names the account, the app, and is_system for an issued code; no row holds the code", async () => {
        const res = await authorizeAs(keyedToken);

        const code = new URL(ResponseSsoAuthorizeSchema.parse((await json(res)).data).redirect_to).searchParams.get("code") ?? "";
        const rows = await prisma.loggingActivity.findMany({ where: { email: `${PREFIX}-keyed@test.local`, description: { contains: "SSO" } } });
        expect(rows.length).toBe(1);
        expect(rows[0]?.activity).toBe("LOGIN");
        expect(rows[0]?.description).toContain(CLIENT);
        expect(rows[0]?.description).toContain("is_system false");
        expect(rows[0]?.description).not.toContain(code);
        expect(res.headers.get("Cache-Control")).toBe("no-store");
    });

    test("413 for a body over 8 KiB, before the service runs and without counting a code", async () => {
        const big = body({ padding: "x".repeat(9 * 1024) });

        const res = await authorizeAs(keyedToken, big);

        expect(res.status).toBe(413);
        expect(await redisClient.keys("oidc:code:*")).toEqual([]);
        expect((await authorizeAs(keyedToken)).status).toBe(200);
    });

    test("413 holds for a streamed body that has no Content-Length", async () => {
        const bytes = new TextEncoder().encode(JSON.stringify(body({ padding: "x".repeat(9 * 1024) })));
        const stream = new ReadableStream<Uint8Array>({
            start(controller) {
                controller.enqueue(bytes.slice(0, 4096));
                controller.enqueue(bytes.slice(4096));
                controller.close();
            },
        });

        const res = await app.request(`${BASE}/authorize`, {
            method: "POST",
            headers: { "Content-Type": "application/json", Authorization: `Bearer ${keyedToken}` },
            body: stream,
            duplex: "half",
        } as RequestInit);

        expect(res.status).toBe(413);
    });

    test("422 SSO_INVALID_REQUEST for a refused parameter, an unregistered redirect_uri, and an unknown client", async () => {
        const bad = [
            body({ code_challenge_method: "plain" }),
            body({ response_type: "token" }),
            body({ redirect_uri: `${REDIRECT}/x` }),
            body({ client_id: "it_nobody" }),
            { client_id: CLIENT },
        ];
        for (const payload of bad) {
            const res = await authorizeAs(keyedToken, payload);
            expect(res.status).toBe(422);
            expect((await json(res)).code).toBe("SSO_INVALID_REQUEST");
        }
        expect(await redisClient.keys("oidc:code:*")).toEqual([]);
    });

    test("403 SSO_ACCESS_DENIED without the key and 403 SSO_CLIENT_INACTIVE for a suspended client", async () => {
        const denied = await authorizeAs(plainToken);
        expect(denied.status).toBe(403);
        expect((await json(denied)).code).toBe("SSO_ACCESS_DENIED");

        await prisma.integrationClient.update({ where: { code: CLIENT }, data: { status: "SUSPENDED" } });
        const inactive = await authorizeAs(keyedToken);
        expect(inactive.status).toBe(403);
        expect((await json(inactive)).code).toBe("SSO_CLIENT_INACTIVE");
    });

    test("401 for a token without fid (issued before SSO)", async () => {
        const res = await authorizeAs(await tokenFor(keyedId, `${PREFIX}-keyed@test.local`, null));

        expect(res.status).toBe(401);
    });

    test("503 SSO_UNAVAILABLE when Redis cannot store the code", async () => {
        const spy = spyOn(redisClient, "set").mockRejectedValueOnce(new Error("redis down"));

        const res = await authorizeAs(keyedToken);

        spy.mockRestore();
        expect(res.status).toBe(503);
        expect((await json(res)).code).toBe("SSO_UNAVAILABLE");
    });

    test("429 with Retry-After after 20 requests of one account; another account is still served", async () => {
        // The window starts with a seeded counter of 18, so the test does not depend on how long 20 slow requests take.
        // A window that ends mid-loop, or a Redis flush from earlier async work, would reset the count and give a 200.
        const rateKey = `ratelimit:sso-authorize:${keyedId}`;
        await redisClient.set(rateKey, "18", "EX", 60);
        for (let i = 0; i < 2; i++) expect((await authorizeAs(keyedToken, body({ client_id: "it_nobody" }))).status).toBe(422);

        const limited = await authorizeAs(keyedToken);

        expect(limited.status).toBe(429);
        expect(limited.headers.get("Retry-After")).toBe("60");
        expect((await authorizeAs(plainToken, body({ client_id: "it_nobody" }))).status).toBe(422);
        expect(await redisClient.ttl(rateKey)).toBeGreaterThan(0);
    });
});

describe("GET /api/app/me/sso/apps", () => {
    const appsAs = (token: string | null) =>
        app.request(`${BASE}/apps`, { headers: token ? { Authorization: `Bearer ${token}` } : {} });

    test("401 without a token", async () => {
        expect((await appsAs(null)).status).toBe(401);
    });

    test("lists the apps of the token's account only (AC16)", async () => {
        const keyed = await json(await appsAs(keyedToken));
        const plain = await json(await appsAs(plainToken));

        expect(ResponseSsoAppSchema.array().parse(keyed.data)).toEqual([{ code: CLIENT, name: "DRP", sso_launch_url: "https://drp.example.test/" }]);
        expect(plain.data).toEqual([]);
    });
});

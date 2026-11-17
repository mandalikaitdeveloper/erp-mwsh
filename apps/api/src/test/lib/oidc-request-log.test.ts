import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, spyOn, test } from "bun:test";
import app from "../../app.js";
import prisma from "../../config/prisma.js";
import { logger, serializeLogValue } from "../../lib/logger.js";
import { flushRedis } from "../setup.js";
import { cleanupOidc, createOidcAccount, createOidcClient, signIdTokenHint, type OidcAccountFixture, type OidcClientFixture } from "../oidc/oidc.fixture.js";

// S03, S26 (be security F1): the id_token_hint is a signed token of the user. No log line may carry it, at any log level.
const PREFIX = `oidcreqlog${Date.now()}`;

let drp: OidcClientFixture;
let user: OidcAccountFixture;
let previousLevel: string;

beforeAll(async () => {
    user = await createOidcAccount(PREFIX, "user");
});
beforeEach(async () => {
    await flushRedis();
    drp = await createOidcClient("reqlog");
    previousLevel = logger.level;
    logger.level = "http";
});
afterEach(async () => {
    logger.level = previousLevel;
    await prisma.ssoSession.deleteMany({ where: { client: { code: { startsWith: "it_oidc" } } } });
    await prisma.integrationSsoSecret.deleteMany({ where: { client: { code: { startsWith: "it_oidc" } } } });
    await prisma.integrationClient.deleteMany({ where: { code: { startsWith: "it_oidc" } } });
    await prisma.loggingActivity.deleteMany({ where: { email: { startsWith: PREFIX } } });
    await prisma.refreshToken.updateMany({ where: { account: { email: { startsWith: PREFIX } } }, data: { revoked_at: null } });
});
afterAll(() => cleanupOidc(PREFIX));

// Every call of every level, as the winston format sees it: the message, and the metadata after redaction.
const capture = () => {
    const spies = (["http", "info", "warn", "error"] as const).map((level) => spyOn(logger, level));
    const lines = (): string[] =>
        spies.flatMap((spy) => spy.mock.calls.map((call) => {
            const [message, meta] = call as unknown as [unknown, unknown];
            return `${String(message)} ${JSON.stringify(serializeLogValue(meta ?? {}))}`;
        }));
    return { lines, restore: () => spies.forEach((spy) => spy.mockRestore()) };
};

describe("GET /api/oidc/logout at LOG_LEVEL=http", () => {
    test("a valid hint request leaves no token text in any log line, and the path stays", async () => {
        const sid = "sid-reqlog-valid";
        await prisma.ssoSession.create({ data: { sid, client_id: drp.clientId, subject: user.id, erp_family_id: "oidcfam0123456789abcdef012345678" } });
        const hint = await signIdTokenHint({ sub: user.id, sid, aud: drp.code });
        const log = capture();

        const res = await app.request(`/api/oidc/logout?${new URLSearchParams({ id_token_hint: hint, post_logout_redirect_uri: "https://reqlog.example.test/", state: "s" })}`, { redirect: "manual" });

        const lines = log.lines();
        log.restore();
        expect(res.status).toBe(302);
        expect(lines.some((line) => line.includes("/api/oidc/logout"))).toBe(true);
        expect(lines.join("\n")).not.toContain("eyJ");
        expect(lines.join("\n")).not.toContain(hint);
    });

    test("an invalid hint and a rate-limited request leave no token text either", async () => {
        const hint = await signIdTokenHint({ sub: user.id, sid: "sid-unknown", aud: drp.code });
        const log = capture();

        await app.request(`/api/oidc/logout?id_token_hint=${hint}`, { redirect: "manual" });
        await app.request(`/api/oidc/logout?id_token_hint=${hint}&id_token_hint=${hint}`, { redirect: "manual" });

        const lines = log.lines();
        log.restore();
        expect(lines.length).toBeGreaterThan(0);
        expect(lines.join("\n")).not.toContain("eyJ");
    });
});

describe("POST /api/oidc/logout at LOG_LEVEL=http", () => {
    const form = (params: Record<string, string>, contentType = "application/x-www-form-urlencoded") =>
        ({ method: "POST", redirect: "manual", headers: { "Content-Type": contentType }, body: new URLSearchParams(params).toString() }) as const;

    test("a valid hint in the form body leaves no token text in any log line", async () => {
        const sid = "sid-reqlog-post";
        await prisma.ssoSession.create({ data: { sid, client_id: drp.clientId, subject: user.id, erp_family_id: "oidcfam0123456789abcdef012345678" } });
        const hint = await signIdTokenHint({ sub: user.id, sid, aud: drp.code });
        const log = capture();

        const res = await app.request("/api/oidc/logout", form({ id_token_hint: hint, post_logout_redirect_uri: "https://reqlog.example.test/", state: "s" }));

        const lines = log.lines();
        log.restore();
        expect(res.status).toBe(302);
        expect(lines.some((line) => line.includes("POST /api/oidc/logout"))).toBe(true);
        expect(lines.join("\n")).not.toContain("eyJ");
        expect(lines.join("\n")).not.toContain(hint);
    });

    test("an invalid hint, a repeated hint, and a JSON body leave no token text either", async () => {
        const hint = await signIdTokenHint({ sub: user.id, sid: "sid-unknown", aud: drp.code });
        const log = capture();

        await app.request("/api/oidc/logout", form({ id_token_hint: hint }));
        await app.request("/api/oidc/logout", { method: "POST", redirect: "manual", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: `id_token_hint=${hint}&id_token_hint=${hint}` });
        await app.request("/api/oidc/logout", { method: "POST", redirect: "manual", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id_token_hint: hint }) });

        const lines = log.lines();
        log.restore();
        expect(lines.length).toBeGreaterThan(0);
        expect(lines.join("\n")).not.toContain("eyJ");
    });
});

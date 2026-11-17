import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, spyOn, test } from "bun:test";
import app from "../../app.js";
import prisma from "../../config/prisma.js";
import { env } from "../../config/env.js";
import { logger, serializeLogValue } from "../../lib/logger.js";
import { processEndSsoSessionsJob } from "../../modules/oidc/queue/sso-end.worker.js";
import { getSsoEndQueue, getSsoLogoutQueue } from "../../queues/sso-session.queue.js";
import { flushRedis } from "../setup.js";
import {
    FID, OIDC_CLIENT_PREFIX, cleanupOidc, createOidcAccount, createOidcClient, signHintWithHmac, signHintWithOtherKey, signIdTokenHint, signRawHint,
    unsignedHint, type HintClaims, type OidcAccountFixture, type OidcClientFixture,
} from "./oidc.fixture.js";

const PREFIX = `oidclogout${Date.now()}`;
const LOGOUT = "/api/oidc/logout";
const DRP_URI = "https://drp.example.test/logged-out";
const LOGIN = `${new URL(env.OIDC_AUTHORIZE_URL).origin}/login`;

let drp: OidcClientFixture;
let other: OidcClientFixture;
let user: OidcAccountFixture;
let admin: OidcAccountFixture;
let counter = 0;

const METHODS = ["GET", "POST"] as const;
type Method = (typeof METHODS)[number];
const FORM = "application/x-www-form-urlencoded";

// GET carries the parameters in the query, POST in a form body (RP-Initiated Logout 1.0 §2).
const rawLogoutRequest = (method: Method, encoded: string, headers: Record<string, string> = {}) =>
    method === "GET"
        ? app.request(`${LOGOUT}?${encoded}`, { redirect: "manual", headers })
        : app.request(LOGOUT, { method: "POST", redirect: "manual", headers: { "Content-Type": FORM, ...headers }, body: encoded });

const logoutRequestFor = (method: Method) => (params: Record<string, string | undefined>, headers: Record<string, string> = {}) =>
    rawLogoutRequest(method, new URLSearchParams(Object.entries(params).filter((entry): entry is [string, string] => entry[1] !== undefined)).toString(), headers);

async function newSession(client: OidcClientFixture, account: OidcAccountFixture, endedAt: Date | null = null): Promise<string> {
    counter += 1;
    const sid = `sid-${PREFIX}-${counter}`;
    await prisma.ssoSession.create({
        data: {
            sid, client_id: client.clientId, subject: account.id, erp_family_id: FID,
            ...(endedAt ? { ended_at: endedAt, logout_status: "SENT" as const } : {}),
        },
    });
    return sid;
}

const claimsOf = (client: OidcClientFixture, account: OidcAccountFixture, sid: string): HintClaims => ({ sub: account.id, sid, aud: client.code });
const liveTokens = (account: OidcAccountFixture) => prisma.refreshToken.count({ where: { account_id: account.id, revoked_at: null } });
const activityRows = () => prisma.loggingActivity.findMany({ where: { email: { startsWith: PREFIX } } });
const endJob = () => getSsoEndQueue().getJob(`fid-${FID}`);

beforeAll(async () => {
    user = await createOidcAccount(PREFIX, "user");
    admin = await createOidcAccount(PREFIX, "admin", true);
});
beforeEach(async () => {
    await flushRedis();
    drp = await createOidcClient("drp");
    other = await createOidcClient("x");
});
afterEach(async () => {
    await prisma.ssoSession.deleteMany({ where: { client: { code: { startsWith: OIDC_CLIENT_PREFIX } } } });
    await prisma.integrationSsoSecret.deleteMany({ where: { client: { code: { startsWith: OIDC_CLIENT_PREFIX } } } });
    await prisma.integrationClient.deleteMany({ where: { code: { startsWith: OIDC_CLIENT_PREFIX } } });
    await prisma.loggingActivity.deleteMany({ where: { email: { startsWith: PREFIX } } });
    await prisma.refreshToken.updateMany({ where: { account: { email: { startsWith: PREFIX } } }, data: { revoked_at: null } });
    env.OIDC_LOGOUT_RATE_LIMIT_PER_MIN = 60;
});
afterAll(() => cleanupOidc(PREFIX));

for (const method of METHODS) {
    const logoutRequest = logoutRequestFor(method);

    describe(`${method} /api/oidc/logout: a valid id_token_hint (BR20)`, () => {
        test("AC29: revokes the refresh family, queues the BR13 jobs after the commit, and redirects to the DRP URL with state", async () => {
            const sid = await newSession(drp, user);
            const hint = await signIdTokenHint(claimsOf(drp, user, sid));

            const res = await logoutRequest({ id_token_hint: hint, post_logout_redirect_uri: DRP_URI, state: "abc123" });

            expect(res.status).toBe(302);
            expect(res.headers.get("Location")).toBe(`${DRP_URI}?state=abc123`);
            expect(res.headers.get("Cache-Control")).toBe("no-store");
            expect(await liveTokens(user)).toBe(0);
            expect((await endJob())?.data).toEqual({ kind: "family", fid: FID });
            await processEndSsoSessionsJob({ data: { kind: "family", fid: FID } });
            expect((await prisma.ssoSession.findUniqueOrThrow({ where: { sid } })).ended_at).not.toBeNull();
            expect((await getSsoLogoutQueue().getJob(`sid-${sid}`))?.data).toEqual({ sid });
        });

        test("an exp in the past and an iat 1 h old give the same result (exp is not checked)", async () => {
            const sid = await newSession(drp, user);
            const hint = await signIdTokenHint(claimsOf(drp, user, sid), { ageSec: 3600 });

            const res = await logoutRequest({ id_token_hint: hint, post_logout_redirect_uri: DRP_URI, state: "s" });

            expect(res.headers.get("Location")).toBe(`${DRP_URI}?state=s`);
            expect(await liveTokens(user)).toBe(0);
            expect(await endJob()).toBeDefined();
        });

        test("AC33: writes one LOGOUT activity row that names the account, the client, and the sid", async () => {
            const sid = await newSession(drp, user);

            await logoutRequest({ id_token_hint: await signIdTokenHint(claimsOf(drp, user, sid)), post_logout_redirect_uri: DRP_URI });

            const rows = await activityRows();
            expect(rows.length).toBe(1);
            expect(rows[0]).toMatchObject({ email: user.email, activity: "LOGOUT" });
            expect(rows[0]?.description).toContain(drp.code);
            expect(rows[0]?.description).toContain(sid);
        });

        test("an is_system account follows the same path", async () => {
            const sid = await newSession(drp, admin);

            const res = await logoutRequest({ id_token_hint: await signIdTokenHint(claimsOf(drp, admin, sid)), post_logout_redirect_uri: DRP_URI });

            expect(res.status).toBe(302);
            expect(await liveTokens(admin)).toBe(0);
        });

        test("state is optional, is encoded, and the existing query of the URI stays", async () => {
            const sid = await newSession(drp, user);
            const hint = await signIdTokenHint(claimsOf(drp, user, sid));

            const bare = await logoutRequest({ id_token_hint: hint, post_logout_redirect_uri: DRP_URI });
            const encoded = await logoutRequest({ id_token_hint: hint, post_logout_redirect_uri: `${DRP_URI}?x=1`, state: "a b&c=d" });

            expect(bare.headers.get("Location")).toBe(DRP_URI);
            const target = new URL(encoded.headers.get("Location") ?? "");
            expect(target.searchParams.get("x")).toBe("1");
            expect(target.searchParams.get("state")).toBe("a b&c=d");
        });

        test("S26: a state with CR and LF never reaches the Location header raw", async () => {
            const sid = await newSession(drp, user);

            const res = await logoutRequest({
                id_token_hint: await signIdTokenHint(claimsOf(drp, user, sid)), post_logout_redirect_uri: DRP_URI, state: "a\r\nSet-Cookie: x=1",
            });

            expect(res.status).toBe(302);
            expect(res.headers.get("Location")).not.toMatch(/[\r\n]/);
            expect(res.headers.get("Set-Cookie")).toBeNull();
            expect(new URL(res.headers.get("Location") ?? "").searchParams.get("state")).toBe("a\r\nSet-Cookie: x=1");
        });
    });

    describe(`${method} /api/oidc/logout: an invalid id_token_hint (AC30)`, () => {
        const cases: Array<[string, (sid: string) => Promise<string>]> = [
            ["signed by another key", (sid) => signHintWithOtherKey(claimsOf(drp, user, sid))],
            ["alg HS256", (sid) => signHintWithHmac(claimsOf(drp, user, sid))],
            ["alg none", async (sid) => unsignedHint(claimsOf(drp, user, sid))],
            ["aud names no client", (sid) => signIdTokenHint({ ...claimsOf(drp, user, sid), aud: "it_oidc_unknown" })],
            ["iat 25 h ago", (sid) => signIdTokenHint(claimsOf(drp, user, sid), { ageSec: 25 * 3600 })],
            ["another issuer", (sid) => signIdTokenHint(claimsOf(drp, user, sid), { issuer: "https://other.example.test/api/oidc" })],
            ["a logout_token of ERP (events claim)", (sid) => signRawHint(
                { sub: user.id, sid, nonce: "n", events: { "http://schemas.openid.net/event/backchannel-logout": {} } }, drp.code, "jti-1",
            )],
            ["an ES256 token without nonce", (sid) => signRawHint({ sub: user.id, sid }, drp.code)],
            ["sub of another account", (sid) => signIdTokenHint({ ...claimsOf(drp, user, sid), sub: admin.id })],
            ["sid that names no session", async () => signIdTokenHint(claimsOf(drp, user, "sid-does-not-exist"))],
            ["not a token", async () => "not.a.jwt"],
            ["a long value that is not a token", async () => "a".repeat(1990)],
        ];

        for (const [name, makeHint] of cases) {
            test(`${name}: no revoke, no activity row, no job, 302 to /login, and a warn log`, async () => {
                const sid = await newSession(drp, user);
                const warn = spyOn(logger, "warn");

                const res = await logoutRequest({ id_token_hint: await makeHint(sid), post_logout_redirect_uri: DRP_URI, state: "s" });

                expect(res.status).toBe(302);
                expect(res.headers.get("Location")).toBe(LOGIN);
                expect(await liveTokens(user)).toBe(1);
                expect(await activityRows()).toEqual([]);
                expect(await endJob()).toBeUndefined();
                expect((await prisma.ssoSession.findUniqueOrThrow({ where: { sid } })).ended_at).toBeNull();
                expect(warn).toHaveBeenCalled();
                warn.mockRestore();
            });
        }

        test("a sid of another client with the aud of DRP ends nothing", async () => {
            const sid = await newSession(other, user);

            const res = await logoutRequest({ id_token_hint: await signIdTokenHint(claimsOf(drp, user, sid)), post_logout_redirect_uri: DRP_URI });

            expect(res.headers.get("Location")).toBe(LOGIN);
            expect(await liveTokens(user)).toBe(1);
            expect(await endJob()).toBeUndefined();
        });

        test("no id_token_hint, or a repeated one, ends nothing and redirects to /login", async () => {
            const sid = await newSession(drp, user);
            const hint = await signIdTokenHint(claimsOf(drp, user, sid));

            const none = await logoutRequest({ post_logout_redirect_uri: DRP_URI });
            const repeated = await rawLogoutRequest(method, `id_token_hint=${hint}&id_token_hint=${hint}&post_logout_redirect_uri=${encodeURIComponent(DRP_URI)}`);

            expect(none.headers.get("Location")).toBe(LOGIN);
            expect(repeated.headers.get("Location")).toBe(LOGIN);
            expect(await liveTokens(user)).toBe(1);
        });

        test("the hint is never written to the warn log", async () => {
            const warn = spyOn(logger, "warn");
            const hint = await signIdTokenHint(claimsOf(drp, user, "sid-does-not-exist"));

            await logoutRequest({ id_token_hint: hint });

            expect(JSON.stringify(warn.mock.calls)).not.toContain(hint);
            warn.mockRestore();
        });
    });

    describe(`${method} /api/oidc/logout: the redirect target (AC31)`, () => {
        const targets: Array<[string, string]> = [
            ["another origin", "https://evil.example.test/logged-out"],
            ["another scheme", "http://drp.example.test/logged-out"],
            ["another port", "https://drp.example.test:8443/logged-out"],
            ["a userinfo trick", "https://drp.example.test@evil.example.test/"],
            ["a javascript URI", "javascript:alert(1)"],
            ["a relative path", "/logged-out"],
        ];

        for (const [name, uri] of targets) {
            test(`${name}: the session ends and ERP redirects to /login, not to the URI`, async () => {
                const sid = await newSession(drp, user);

                const res = await logoutRequest({ id_token_hint: await signIdTokenHint(claimsOf(drp, user, sid)), post_logout_redirect_uri: uri, state: "s" });

                expect(res.status).toBe(302);
                expect(res.headers.get("Location")).toBe(LOGIN);
                expect(await liveTokens(user)).toBe(0);
                expect(await endJob()).toBeDefined();
            });
        }

        test("no post_logout_redirect_uri: the session ends and ERP redirects to /login", async () => {
            const sid = await newSession(drp, user);

            const res = await logoutRequest({ id_token_hint: await signIdTokenHint(claimsOf(drp, user, sid)), state: "s" });

            expect(res.headers.get("Location")).toBe(LOGIN);
            expect(await liveTokens(user)).toBe(0);
        });

        test("a client without sso_launch_url has no allowed origin", async () => {
            const bare = await createOidcClient("nolaunch", { sso_launch_url: null });
            const sid = await newSession(bare, user);

            const res = await logoutRequest({ id_token_hint: await signIdTokenHint(claimsOf(bare, user, sid)), post_logout_redirect_uri: DRP_URI });

            expect(res.headers.get("Location")).toBe(LOGIN);
            expect(await liveTokens(user)).toBe(0);
        });
    });

    describe(`${method} /api/oidc/logout: a sid that already ended (AC32)`, () => {
        test("changes nothing, queues no job, writes no activity row, and redirects to the DRP URL", async () => {
            const sid = await newSession(drp, user, new Date());

            const res = await logoutRequest({ id_token_hint: await signIdTokenHint(claimsOf(drp, user, sid)), post_logout_redirect_uri: DRP_URI, state: "s" });

            expect(res.headers.get("Location")).toBe(`${DRP_URI}?state=s`);
            expect(await liveTokens(user)).toBe(1);
            expect(await endJob()).toBeUndefined();
            expect(await getSsoLogoutQueue().getJob(`sid-${sid}`)).toBeUndefined();
            expect(await activityRows()).toEqual([]);
        });

        test("a second call with the same hint after a first logout is a no-op that still redirects", async () => {
            const sid = await newSession(drp, user);
            const hint = await signIdTokenHint(claimsOf(drp, user, sid));
            await logoutRequest({ id_token_hint: hint, post_logout_redirect_uri: DRP_URI });
            await processEndSsoSessionsJob({ data: { kind: "family", fid: FID } });
            await getSsoEndQueue().drain();

            const again = await logoutRequest({ id_token_hint: hint, post_logout_redirect_uri: DRP_URI });

            expect(again.headers.get("Location")).toBe(DRP_URI);
            expect(await endJob()).toBeUndefined();
            expect((await activityRows()).length).toBe(1);
        });
    });

    describe(`${method} /api/oidc/logout: rate limit (S15)`, () => {
        test("429 with Retry-After after the limit per IP, for a valid and an invalid hint alike", async () => {
            env.OIDC_LOGOUT_RATE_LIMIT_PER_MIN = 2;

            const first = await logoutRequest({ id_token_hint: "x" });
            const second = await logoutRequest({ id_token_hint: "x" });
            const third = await logoutRequest({ id_token_hint: "x" });

            expect([first.status, second.status, third.status]).toEqual([302, 302, 429]);
            expect(Number(third.headers.get("Retry-After"))).toBeGreaterThan(0);
            expect(third.headers.get("Cache-Control")).toBe("no-store");
        });
    });

    describe(`${method} /api/oidc/logout: an oversized parameter (Q1)`, () => {
        test("a hint over 2000 characters ends nothing, leaks nothing, and never reaches a session", async () => {
            const sid = await newSession(drp, user);
            const warn = spyOn(logger, "warn");
            const huge = "a".repeat(2001);

            const res = await logoutRequest({ id_token_hint: huge, post_logout_redirect_uri: DRP_URI });

            // GET: the global sanitizer answers 400. POST: the schema rejects the field and the answer is the /login redirect.
            if (method === "GET") expect(res.status).toBe(400);
            else expect(res.headers.get("Location")).toBe(LOGIN);
            expect(await res.text()).not.toContain(huge);
            expect(JSON.stringify(serializeLogValue(warn.mock.calls))).not.toContain(huge);
            expect(await liveTokens(user)).toBe(1);
            expect(await endJob()).toBeUndefined();
            expect((await prisma.ssoSession.findUniqueOrThrow({ where: { sid } })).ended_at).toBeNull();
            warn.mockRestore();
        });

        test("a valid hint with a state over 512 characters ends nothing and redirects to /login", async () => {
            const sid = await newSession(drp, user);

            const res = await logoutRequest({ id_token_hint: await signIdTokenHint(claimsOf(drp, user, sid)), state: "s".repeat(513) });

            expect(res.headers.get("Location")).toBe(LOGIN);
            expect(await liveTokens(user)).toBe(1);
            expect(await endJob()).toBeUndefined();
        });
    });
}

describe("POST /api/oidc/logout: the body (BR20, Q22)", () => {
    const post = (body: string, contentType: string | null) =>
        app.request(LOGOUT, { method: "POST", redirect: "manual", headers: contentType ? { "Content-Type": contentType } : {}, body });

    test("a JSON body ends nothing and redirects to /login", async () => {
        const sid = await newSession(drp, user);
        const hint = await signIdTokenHint(claimsOf(drp, user, sid));

        const res = await post(JSON.stringify({ id_token_hint: hint, post_logout_redirect_uri: DRP_URI }), "application/json");

        expect(res.status).toBe(302);
        expect(res.headers.get("Location")).toBe(LOGIN);
        expect(res.headers.get("Cache-Control")).toBe("no-store");
        expect(await liveTokens(user)).toBe(1);
        expect(await endJob()).toBeUndefined();
        expect(await activityRows()).toEqual([]);
    });

    test("a body without a Content-Type ends nothing and redirects to /login", async () => {
        const sid = await newSession(drp, user);
        const hint = await signIdTokenHint(claimsOf(drp, user, sid));

        const res = await post(new URLSearchParams({ id_token_hint: hint }).toString(), null);

        expect(res.headers.get("Location")).toBe(LOGIN);
        expect(await liveTokens(user)).toBe(1);
    });

    // The global sanitizer lets a type through when it contains an allowed name, so the controller must refuse these itself.
    for (const contentType of ["application/x-www-form-urlencodedx", "text/plain; x=application/x-www-form-urlencoded", "application/json"]) {
        test(`the content type ${contentType} is refused: nothing ends, no activity row, a warn log without the hint`, async () => {
            const sid = await newSession(drp, user);
            const hint = await signIdTokenHint(claimsOf(drp, user, sid));
            const warn = spyOn(logger, "warn");

            const res = await post(new URLSearchParams({ id_token_hint: hint }).toString(), contentType);

            expect(res.status).toBe(302);
            expect(res.headers.get("Location")).toBe(LOGIN);
            expect(await liveTokens(user)).toBe(1);
            expect(await endJob()).toBeUndefined();
            expect(await activityRows()).toEqual([]);
            expect(warn).toHaveBeenCalled();
            expect(JSON.stringify(warn.mock.calls)).not.toContain(hint);
            warn.mockRestore();
        });
    }

    test("the global sanitizer answers 415 to text/plain, and nothing ends", async () => {
        const sid = await newSession(drp, user);
        const hint = await signIdTokenHint(claimsOf(drp, user, sid));

        const res = await post(new URLSearchParams({ id_token_hint: hint }).toString(), "text/plain");

        expect(res.status).toBe(415);
        expect(await liveTokens(user)).toBe(1);
        expect(await endJob()).toBeUndefined();
    });

    test("a media type with a charset parameter is accepted", async () => {
        const sid = await newSession(drp, user);
        const hint = await signIdTokenHint(claimsOf(drp, user, sid));

        const res = await post(new URLSearchParams({ id_token_hint: hint }).toString(), `${FORM}; charset=utf-8`);

        expect(res.status).toBe(302);
        expect(await liveTokens(user)).toBe(0);
    });

    for (const [name, tail] of [["state=%ZZ", "state=%ZZ"], ["a lone % at the end", "state=abc%"], ["a % with one hex digit", "state=%4"]]) {
        test(`a valid hint in a body with malformed percent-encoding (${name}) ends nothing and redirects to /login`, async () => {
            const sid = await newSession(drp, user);
            const hint = await signIdTokenHint(claimsOf(drp, user, sid));
            const warn = spyOn(logger, "warn");

            const res = await post(`id_token_hint=${hint}&${tail}`, FORM);

            expect(res.status).toBe(302);
            expect(res.headers.get("Location")).toBe(LOGIN);
            expect(await liveTokens(user)).toBe(1);
            expect(await endJob()).toBeUndefined();
            expect(await activityRows()).toEqual([]);
            expect(warn).toHaveBeenCalled();
            expect(JSON.stringify(warn.mock.calls)).not.toContain(hint);
            warn.mockRestore();
        });
    }

    test("a hint field with a broken % ends nothing and redirects to /login", async () => {
        const sid = await newSession(drp, user);
        const hint = await signIdTokenHint(claimsOf(drp, user, sid));

        const res = await post(`id_token_hint=${hint}%`, FORM);

        expect(res.headers.get("Location")).toBe(LOGIN);
        expect(await liveTokens(user)).toBe(1);
    });

    test("a form body over 8 KiB ends nothing and redirects to /login, with no JSON error page", async () => {
        const sid = await newSession(drp, user);
        const hint = await signIdTokenHint(claimsOf(drp, user, sid));
        const body = new URLSearchParams({ id_token_hint: hint, post_logout_redirect_uri: DRP_URI, pad: "x".repeat(9 * 1024) }).toString();

        const res = await post(body, FORM);

        expect(res.status).toBe(302);
        expect(res.headers.get("Location")).toBe(LOGIN);
        expect(res.headers.get("Cache-Control")).toBe("no-store");
        expect(await liveTokens(user)).toBe(1);
        expect(await endJob()).toBeUndefined();
        expect(await activityRows()).toEqual([]);
    });

    test("the query of a POST is ignored: a hint in the query ends nothing", async () => {
        const sid = await newSession(drp, user);
        const hint = await signIdTokenHint(claimsOf(drp, user, sid));

        const res = await app.request(`${LOGOUT}?${new URLSearchParams({ id_token_hint: hint })}`, {
            method: "POST", redirect: "manual", headers: { "Content-Type": FORM }, body: "",
        });

        expect(res.headers.get("Location")).toBe(LOGIN);
        expect(await liveTokens(user)).toBe(1);
    });
});

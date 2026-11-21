import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import app from "../../app.js";
import prisma from "../../config/prisma.js";
import { env } from "../../config/env.js";
import { getAllPermissions } from "../../lib/permissions.js";
import { encryptAccess } from "../../lib/paseto.js";
import { hashIntegrationSecret, parseIntegrationKey, parseSsoSecret } from "../../lib/integration-key.js";
import { TEST_STAFF_ID, TEST_SUPERADMIN_ID, flushRedis } from "../setup.js";
import { cleanupIntegrationClients, createIntegrationClientWithKey } from "../integration/integration.fixture.js";
import {
    ResponseIntegrationClientDetailSchema, ResponseIntegrationSsoSecretCreatedSchema,
} from "@erp/shared/integration/client/client.schema";

const ALL_PERMS = getAllPermissions().map((p) => p.key);
const SUPER_EMAIL = "ic-sso-super@test.local";
const BASE = "/api/app/integration-clients";
const CODE = "it_sso";
const OWN_ACCESS_KEY = `sso:${CODE}:access`;
const DRP_ACCESS_KEY = "sso:drp:access";
// Codes that cannot start with "it_": the cleanup removes them by name.
const NAMED_CODES = ["purchase", "sso", "ecommerce"];
let superToken = "";
let readToken = "";
let noneToken = "";
const auth = (token: string) => ({ Authorization: `Bearer ${token}`, "Content-Type": "application/json" });

const send = (method: string, path: string, token: string | null, body?: object) =>
    app.request(`${BASE}${path}`, {
        method,
        headers: token ? auth(token) : { "Content-Type": "application/json" },
        ...(body ? { body: JSON.stringify(body) } : {}),
    });

const dataOf = async (res: Response) => ((await res.json()) as { data: unknown }).data;

const validSettings = {
    sso_enabled: true,
    sso_redirect_uris: ["https://drp.example.test/callback"],
    sso_backchannel_logout_uri: "https://drp.example.test/logout",
    sso_launch_url: "https://drp.example.test/",
};

// Restrict FKs: the SSO secret rows go before the clients (the shared fixture cleanup does not know them).
const cleanup = async () => {
    await prisma.integrationSsoSecret.deleteMany({ where: { client: { code: { startsWith: "it_" } } } });
    await cleanupIntegrationClients();
    await prisma.integrationClient.deleteMany({ where: { code: { in: NAMED_CODES } } });
};

beforeAll(async () => {
    superToken = await encryptAccess({ sub: TEST_SUPERADMIN_ID, role: "superadmin", perms: ALL_PERMS, is_system: true, email: SUPER_EMAIL });
    readToken = await encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms: ["system:integration:read"], is_system: false, email: "ic-sso-read@test.local" });
    noneToken = await encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms: [], is_system: false, email: "ic-sso-none@test.local" });
});
beforeEach(async () => {
    await cleanup();
    await prisma.loggingActivity.deleteMany({ where: { email: SUPER_EMAIL } });
    await flushRedis();
    await send("POST", "", superToken, { code: CODE, name: "DRP", scopes: ["integration:catalog:read"] });
});
afterEach(() => { env.isProduction = false; });
afterAll(cleanup);

describe("PUT /:code/sso", () => {
    test("401 without a token, 403 for read-only and for no permission", async () => {
        expect((await send("PUT", `/${CODE}/sso`, null, validSettings)).status).toBe(401);
        expect((await send("PUT", `/${CODE}/sso`, readToken, validSettings)).status).toBe(403);
        expect((await send("PUT", `/${CODE}/sso`, noneToken, validSettings)).status).toBe(403);
    });

    test("saves the settings and the detail answers with them, additive to the old fields", async () => {
        const res = await send("PUT", `/${CODE}/sso`, superToken, validSettings);

        expect(res.status).toBe(200);
        const { data } = (await res.json()) as { data: unknown };
        const parsed = ResponseIntegrationClientDetailSchema.parse(JSON.parse(JSON.stringify(data)));
        expect(parsed).toMatchObject({ code: CODE, name: "DRP", ...validSettings, sso_access_permission: OWN_ACCESS_KEY, sso_secrets: [] });
        const detail = (await (await send("GET", `/${CODE}`, readToken)).json()) as { data: Record<string, unknown> };
        expect(detail.data).toMatchObject({ scopes: ["integration:catalog:read"], stock_outlets: [], sso_enabled: true });
    });

    test("sets sso:<code>:access once and keeps it when SSO goes off and on again (AC9b, BR6)", async () => {
        await prisma.integrationClient.update({ where: { code: CODE }, data: { sso_access_permission: DRP_ACCESS_KEY } });

        await send("PUT", `/${CODE}/sso`, superToken, { ...validSettings, sso_enabled: false });
        const res = await send("PUT", `/${CODE}/sso`, superToken, validSettings);

        expect(res.status).toBe(200);
        expect(await dataOf(res)).toMatchObject({ sso_enabled: true, sso_access_permission: DRP_ACCESS_KEY });
        expect((await prisma.integrationClient.findUniqueOrThrow({ where: { code: CODE } })).sso_access_permission).toBe(DRP_ACCESS_KEY);
    });

    test("a save with SSO off leaves a client without a key unbound, and a reserved code is not checked (BR6, BR23)", async () => {
        await send("POST", "", superToken, { code: "purchase", name: "Purchase", scopes: ["integration:catalog:read"] });

        const own = await send("PUT", `/${CODE}/sso`, superToken, { ...validSettings, sso_enabled: false });
        const reserved = await send("PUT", "/purchase/sso", superToken, { ...validSettings, sso_enabled: false });

        expect(own.status).toBe(200);
        expect(await dataOf(own)).toMatchObject({ sso_enabled: false, sso_access_permission: null });
        expect((await prisma.integrationClient.findUniqueOrThrow({ where: { code: CODE } })).sso_access_permission).toBeNull();
        expect(reserved.status).toBe(200);
        expect((await prisma.integrationClient.findUniqueOrThrow({ where: { code: "purchase" } })).sso_access_permission).toBeNull();
    });

    test("a request field sso_access_permission is ignored: the server key stays (BR6)", async () => {
        const res = await send("PUT", `/${CODE}/sso`, superToken, { ...validSettings, sso_access_permission: "system:integration:manage" });

        expect(res.status).toBe(200);
        expect(await dataOf(res)).toMatchObject({ sso_access_permission: OWN_ACCESS_KEY });
    });

    test("422 with a field error on sso_enabled: the client code is an ERP key prefix or sso (AC37, BR23)", async () => {
        for (const reserved of ["purchase", "sso"]) {
            await send("POST", "", superToken, { code: reserved, name: reserved, scopes: ["integration:catalog:read"] });

            const res = await send("PUT", `/${reserved}/sso`, superToken, validSettings);

            expect(res.status).toBe(422);
            const body = JSON.stringify(await res.json());
            expect(body).toContain("sso_enabled");
            expect(body).toContain(`Kode client ${reserved} dipakai modul ERP. Buat client dengan kode lain untuk SSO.`);
            expect((await prisma.integrationClient.findUniqueOrThrow({ where: { code: reserved } })).sso_access_permission).toBeNull();
        }
    });

    test("a code that is no ERP key prefix is accepted and gets sso:<code>:access (AC37, AC9b)", async () => {
        await send("POST", "", superToken, { code: "ecommerce", name: "Ecommerce", scopes: ["integration:catalog:read"] });

        const res = await send("PUT", "/ecommerce/sso", superToken, validSettings);

        expect(res.status).toBe(200);
        expect(await dataOf(res)).toMatchObject({ sso_access_permission: "sso:ecommerce:access" });
    });

    test("422: no redirect URI, an http URI outside localhost, a fragment, and more than 5 URIs", async () => {
        const bad = [
            { sso_redirect_uris: [] },
            { sso_redirect_uris: ["http://drp.example.test/callback"] },
            { sso_redirect_uris: ["https://drp.example.test/callback#x"] },
            { sso_redirect_uris: Array.from({ length: 6 }, (_, i) => `https://drp.example.test/cb${i}`) },
        ];
        for (const patch of bad) {
            expect((await send("PUT", `/${CODE}/sso`, superToken, { ...validSettings, ...patch })).status).toBe(422);
        }
    });

    test("http://localhost is accepted outside production and refused in production (N3)", async () => {
        const local = { ...validSettings, sso_redirect_uris: ["http://localhost:4000/callback"] };
        expect((await send("PUT", `/${CODE}/sso`, superToken, local)).status).toBe(200);

        env.isProduction = true;
        const res = await send("PUT", `/${CODE}/sso`, superToken, local);

        expect(res.status).toBe(422);
        expect(JSON.stringify(await res.json())).toContain("sso_redirect_uris");
    });

    test("404 for an unknown client, and the save writes one activity row", async () => {
        expect((await send("PUT", "/it_missing/sso", superToken, validSettings)).status).toBe(404);

        await send("PUT", `/${CODE}/sso`, superToken, validSettings);

        const rows = await prisma.loggingActivity.findMany({ where: { email: SUPER_EMAIL, description: { contains: "SSO" } } });
        expect(rows.length).toBe(1);
        expect(rows[0]?.description).toContain(CODE);
    });
});

describe("POST /:code/sso/secrets", () => {
    test("401, 403 without manage, 404 unknown client, 422 without a label", async () => {
        expect((await send("POST", `/${CODE}/sso/secrets`, null, { label: "prod" })).status).toBe(401);
        expect((await send("POST", `/${CODE}/sso/secrets`, readToken, { label: "prod" })).status).toBe(403);
        expect((await send("POST", "/it_missing/sso/secrets", superToken, { label: "prod" })).status).toBe(404);
        expect((await send("POST", `/${CODE}/sso/secrets`, superToken, { label: "  " })).status).toBe(422);
    });

    test("shows the plain secret once and stores only its hash", async () => {
        const res = await send("POST", `/${CODE}/sso/secrets`, superToken, { label: "prod" });

        expect(res.status).toBe(201);
        expect(res.headers.get("Cache-Control")).toBe("no-store");
        const { data } = (await res.json()) as { data: unknown };
        const created = ResponseIntegrationSsoSecretCreatedSchema.parse(JSON.parse(JSON.stringify(data)));
        const parsed = parseSsoSecret(created.client_secret);
        expect(parsed?.prefix).toBe(created.secret_prefix);
        expect(created.client_id).toBe(CODE);
        // The API key parser must still refuse it (BR10).
        expect(parseIntegrationKey(created.client_secret)).toBeNull();

        const row = await prisma.integrationSsoSecret.findUniqueOrThrow({ where: { secret_prefix: created.secret_prefix } });
        expect(row.secret_hash).toBe(hashIntegrationSecret(parsed!.secret));
        expect(row.secret_hash).not.toContain(parsed!.secret);

        const detailText = await (await send("GET", `/${CODE}`, readToken)).text();
        expect(detailText).not.toContain(created.client_secret);
        expect(detailText).not.toContain(parsed!.secret);
        expect(detailText).not.toContain(row.secret_hash);
        expect(detailText).toContain(created.secret_prefix);

        const logs = await prisma.loggingActivity.findMany({ where: { email: SUPER_EMAIL } });
        expect(JSON.stringify(logs)).not.toContain(parsed!.secret);
        expect(logs.some((log) => log.description.includes(created.secret_prefix))).toBe(true);
    });

    test("409 on a third active secret, and a revoked one frees the slot", async () => {
        const first = (await (await send("POST", `/${CODE}/sso/secrets`, superToken, { label: "a" })).json()) as { data: { secret_prefix: string } };
        expect((await send("POST", `/${CODE}/sso/secrets`, superToken, { label: "b" })).status).toBe(201);

        const third = await send("POST", `/${CODE}/sso/secrets`, superToken, { label: "c" });
        expect(third.status).toBe(409);

        expect((await send("POST", `/${CODE}/sso/secrets/${first.data.secret_prefix}/revoke`, superToken)).status).toBe(200);
        expect((await send("POST", `/${CODE}/sso/secrets`, superToken, { label: "c" })).status).toBe(201);
    });

    test("parallel creates give at most 2 active secrets", async () => {
        const responses = await Promise.all(
            Array.from({ length: 5 }, (_, i) => send("POST", `/${CODE}/sso/secrets`, superToken, { label: `p${i}` })),
        );

        expect(responses.filter((res) => res.status === 201).length).toBe(2);
        expect(responses.filter((res) => res.status === 409).length).toBe(3);
        expect(await prisma.integrationSsoSecret.count({ where: { client: { code: CODE }, revoked_at: null } })).toBe(2);
    });

    test("an SSO secret does not authenticate the Integration API", async () => {
        const created = (await (await send("POST", `/${CODE}/sso/secrets`, superToken, { label: "prod" })).json()) as { data: { client_secret: string } };

        const res = await app.request("/api/integration/v1/catalog/outlets", { headers: { Authorization: `Bearer ${created.data.client_secret}` } });

        expect(res.status).toBe(401);
    });
});

describe("POST /:code/sso/secrets/:prefix/revoke", () => {
    test("401, 403, 404 for an unknown prefix or another client's prefix", async () => {
        const created = (await (await send("POST", `/${CODE}/sso/secrets`, superToken, { label: "a" })).json()) as { data: { secret_prefix: string } };
        await createIntegrationClientWithKey({ code: "other" });

        expect((await send("POST", `/${CODE}/sso/secrets/${created.data.secret_prefix}/revoke`, null)).status).toBe(401);
        expect((await send("POST", `/${CODE}/sso/secrets/${created.data.secret_prefix}/revoke`, readToken)).status).toBe(403);
        expect((await send("POST", `/${CODE}/sso/secrets/zzzzzzzz/revoke`, superToken)).status).toBe(404);
        expect((await send("POST", `/it_other/sso/secrets/${created.data.secret_prefix}/revoke`, superToken)).status).toBe(404);
    });

    test("revokes at once, keeps the row, and a second revoke changes nothing", async () => {
        const created = (await (await send("POST", `/${CODE}/sso/secrets`, superToken, { label: "a" })).json()) as { data: { secret_prefix: string } };
        const path = `/${CODE}/sso/secrets/${created.data.secret_prefix}/revoke`;

        const first = await send("POST", path, superToken);
        const before = await prisma.integrationSsoSecret.findUniqueOrThrow({ where: { secret_prefix: created.data.secret_prefix } });
        const second = await send("POST", path, superToken);
        const after = await prisma.integrationSsoSecret.findUniqueOrThrow({ where: { secret_prefix: created.data.secret_prefix } });

        expect(first.status).toBe(200);
        expect(second.status).toBe(200);
        const body = (await first.json()) as { data: { sso_secrets: Array<{ secret_prefix: string; status: string }> } };
        expect(body.data.sso_secrets).toMatchObject([{ secret_prefix: created.data.secret_prefix, status: "REVOKED" }]);
        expect(before.revoked_at).not.toBeNull();
        expect(after.revoked_at?.getTime()).toBe(before.revoked_at?.getTime());
        expect(after.revoked_by).toBe(SUPER_EMAIL);
    });
});

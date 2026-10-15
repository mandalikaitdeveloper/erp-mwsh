import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import app from "../../app.js";
import prisma from "../../config/prisma.js";
import { getAllPermissions } from "../../lib/permissions.js";
import { encryptAccess } from "../../lib/paseto.js";
import { TEST_STAFF_ID, TEST_SUPERADMIN_ID, flushRedis } from "../setup.js";
import { cleanupIntegrationClients } from "../integration/integration.fixture.js";

const ALL_PERMS = getAllPermissions().map((p) => p.key);
const SUPER_EMAIL = "ic-route-super@test.local";
let superToken = "";
let readToken = "";
let noneToken = "";
const auth = (token: string) => ({ Authorization: `Bearer ${token}`, "Content-Type": "application/json" });
const BASE = "/api/app/integration-clients";

beforeAll(async () => {
    superToken = await encryptAccess({ sub: TEST_SUPERADMIN_ID, role: "superadmin", perms: ALL_PERMS, is_system: true, email: SUPER_EMAIL });
    readToken = await encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms: ["system:integration:read"], is_system: false, email: "ic-read@test.local" });
    noneToken = await encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms: [], is_system: false, email: "ic-none@test.local" });
});
beforeEach(async () => { await cleanupIntegrationClients(); await flushRedis(); });
afterAll(cleanupIntegrationClients);

const post = (path: string, token: string, body?: object) =>
    app.request(`${BASE}${path}`, { method: "POST", headers: auth(token), ...(body ? { body: JSON.stringify(body) } : {}) });

describe("integration-client routes", () => {
    test("read needs system:integration:read; writes need manage", async () => {
        expect((await app.request(BASE, { headers: auth(noneToken) })).status).toBe(403);
        expect((await app.request(BASE, { headers: auth(readToken) })).status).toBe(200);
        expect((await post("", readToken, { code: "it_x", name: "X1", scopes: ["integration:catalog:read"] })).status).toBe(403);
        expect((await app.request(BASE)).status).toBe(401);
    });

    test("full admin round trip; plaintext key only in the create response", async () => {
        const created = await post("", superToken, { code: "it_pos", name: "POS", domain: "pos.example.test", scopes: ["integration:catalog:read"] });
        expect(created.status).toBe(201);

        const keyRes = await post("/it_pos/keys", superToken, { label: "prod" });
        expect(keyRes.status).toBe(201);
        expect(keyRes.headers.get("Cache-Control")).toBe("no-store"); // review M7: satu-satunya respons berisi plaintext key
        const { data: key } = (await keyRes.json()) as { data: { api_key: string; key_prefix: string } };
        const stored = await prisma.integrationApiKey.findUniqueOrThrow({ where: { key_prefix: key.key_prefix } });

        const catalog = await app.request("/api/integration/v1/catalog/outlets", { headers: { Authorization: `Bearer ${key.api_key}` } });
        expect(catalog.status).toBe(200);

        const detailText = await (await app.request(`${BASE}/it_pos`, { headers: auth(readToken) })).text();
        expect(detailText).not.toContain(key.api_key);
        expect(detailText).not.toContain(stored.key_hash);

        const put = await app.request(`${BASE}/it_pos`, { method: "PUT", headers: auth(superToken), body: JSON.stringify({ name: "POS Baru", code: "hijack" }) });
        expect(put.status).toBe(200);
        expect(((await put.json()) as { data: { code: string; name: string } }).data).toMatchObject({ code: "it_pos", name: "POS Baru" });

        const logs = await prisma.loggingActivity.findMany({ where: { email: SUPER_EMAIL } });
        expect(logs.length).toBeGreaterThanOrEqual(3);
        expect(JSON.stringify(logs)).not.toContain(key.api_key);
        expect(JSON.stringify(logs)).not.toContain(stored.key_hash);
    });

    test("revoke, suspend and scope removal cut off a cached key on the next request", async () => {
        await post("", superToken, { code: "it_cut", name: "Cut", scopes: ["integration:catalog:read"] });
        const { data: key } = (await (await post("/it_cut/keys", superToken, { label: "a" })).json()) as { data: { api_key: string; key_prefix: string } };
        const call = () => app.request("/api/integration/v1/catalog/outlets", { headers: { Authorization: `Bearer ${key.api_key}` } });
        expect((await call()).status).toBe(200);

        // Scope dicabut tidak bisa lewat PUT (scopes ≥1); simulasikan client lama tanpa scope via DB + PUT lain untuk invalidasi.
        await prisma.integrationClient.update({ where: { code: "it_cut" }, data: { scopes: [] } });
        expect((await call()).status).toBe(200); // masih ter-cache
        expect((await app.request(`${BASE}/it_cut`, { method: "PUT", headers: auth(superToken), body: JSON.stringify({ name: "Cut 2" }) })).status).toBe(200);
        expect((await call()).status).toBe(403);
        await prisma.integrationClient.update({ where: { code: "it_cut" }, data: { scopes: ["integration:catalog:read"] } });
        expect((await post("/it_cut/activate", superToken)).status).toBe(200);
        expect((await call()).status).toBe(200);

        expect((await post("/it_cut/suspend", superToken)).status).toBe(200);
        expect((await call()).status).toBe(403);
        expect((await post("/it_cut/activate", superToken)).status).toBe(200);
        expect((await call()).status).toBe(200);

        expect((await post(`/it_cut/keys/${key.key_prefix}/revoke`, superToken)).status).toBe(200);
        expect((await call()).status).toBe(401);
    });

    test("validation errors are 422 and unknown client is 404", async () => {
        expect((await post("", superToken, { code: "BAD CODE", name: "X1", scopes: [] })).status).toBe(422);
        expect((await post("/it_none/keys", superToken, { label: "a" })).status).toBe(404);
        expect((await post("/it_none/keys", superToken, { label: "a", expires_at: "2000-01-01T00:00:00Z" })).status).toBe(422);
        expect((await app.request(`${BASE}/it_none`, { headers: auth(readToken) })).status).toBe(404);
    });
});
